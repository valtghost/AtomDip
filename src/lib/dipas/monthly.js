// Estadísticas mensuales para Dipas (lógica pura): el resumen que va en cada petición a la IA, lo que
// devuelve get_month_stats y las tarjetas de cerrar un mes o cambiar el día de cierre. Las cifras salen
// de lib/stats.js; el modelo solo las cita.
// ctx: { habits, completions, archive, today, stats }
import { uid } from '../habits.js'
import { advice, planFor } from '../advice.js'
import { closeMonth, closingDayText, monthName, monthStats, pctOf, periodAt, periodOf, periodStats, rangeOf, setClosingDay } from '../stats.js'
import { cleanText } from './schemas.js'

export class StatsError extends Error {}
const attempt = (fn) => { try { return fn() } catch (e) { throw new StatsError(e.message) } }

const metricsOf = ({ habits, completions, archive, stats, today }) => monthStats(habits, completions, stats, today, archive)
const row = (i, max = 60) => ({ nombre: cleanText(i.name, max), porcentaje: pctOf(i.done, i.total), cumplidos: i.done, programados: i.total, ...(i.partial ? { dias_a_medias: i.partial } : {}), ...(i.gone ? { eliminado: true } : {}) })
const span = (p) => ({ mes: p.month, desde: p.start, hasta: p.end })

// Compacto y acotado: va en cada petición.
export function statsSnapshot(ctx) {
  const m = metricsOf(ctx)
  return {
    periodo_en_curso: span(m.period), porcentaje: m.pct, cumplidos: m.done, programados: m.total,
    racha_actual: m.streak, racha_maxima: m.best, dia_de_cierre: closingDayText(m.closingDay),
    habitos_mas_bajos: m.items.filter((i) => i.pct < 100 && !i.gone).slice(0, 4).map((i) => row(i, 40)),
    falta_cerrar: m.due?.month || null,
    ultimo_cierre: m.last ? { mes: m.last.month, porcentaje: m.last.pct, racha: m.last.streak } : null,
  }
}

export function monthReport(ctx, month) {
  const m = metricsOf(ctx)
  const closed = Object.values(ctx.stats.closings)
  const shared = {
    racha_actual: m.streak, racha_maxima: m.best, dia_de_cierre: closingDayText(m.closingDay), falta_cerrar: m.due?.month || null,
    meses_cerrados: closed.slice(-12).map((c) => ({ mes: c.month, porcentaje: c.pct })),
  }
  const target = month || m.period.month
  if (target > m.period.month) return { error: `Ese mes aún no empieza: el periodo en curso es ${monthName(m.period.month)}.` }
  const c = ctx.stats.closings[target]
  const p = c || periodOf(target, ctx.stats)
  const s = c ? { pct: c.pct, done: c.done, total: c.total, events: c.events, items: c.items.map((i) => ({ ...i, pct: pctOf(i.done, i.total) })) } : periodStats(ctx.habits, ctx.completions, p, ctx.today, ctx.archive)
  return {
    ...span(p), estado: c ? 'cerrado' : target === m.period.month ? 'en curso' : 'terminado, sin cerrar',
    porcentaje: s.pct, rango: rangeOf(s.pct)?.phrase || 'Sin nota: no hubo nada programado.', cumplidos: s.done, programados: s.total,
    habitos: s.items.slice(0, 30).map((i) => row(i)), eventos_de_un_dia: { cumplidos: s.events.done, programados: s.events.total },
    ...(c ? { racha_al_cerrar: c.streak, ...(c.recalculatedAt ? { recalculado: true, nota_original: c.was } : {}) } : {}),
    plan_sugerido: planFor(s), ...(s.pct == null ? {} : { otras_ideas: advice(s).slice(2, 5) }),
    ...shared,
    notas: 'Solo cuentan los días transcurridos; hoy solo suma lo ya hecho. Una carpeta cuenta si se completa entera. Sin nada programado no hay nota (no es 0).',
  }
}

// ---------- Tarjetas: kind 'stats', un elemento con type 'close' | 'day' ----------

const card = (item) => ({ kind: 'stats', items: [{ key: `s${uid().slice(0, 12)}`, include: true, ...item }] })

export function buildClosingProposal(ctx, month, recalc) {
  const m = metricsOf(ctx)
  const target = month || (recalc ? m.last?.month : m.due?.month) || ''
  if (!target) throw new StatsError(recalc ? 'Todavía no hay ningún mes cerrado que recalcular.' : `No hay ningún mes por cerrar. El periodo en curso (${monthName(m.period.month)}) termina el ${m.period.end}; se puede cerrar desde el día siguiente.`)
  const old = ctx.stats.closings[target]
  if (old && !recalc) throw new StatsError(`${monthName(target)} ya está cerrado con ${old.pct} %. Se consulta con get_month_stats; solo se recalcula si el usuario lo pide expresamente.`)
  const next = attempt(() => closeMonth(ctx.stats, ctx, target, { force: recalc })).closings[target]
  return card({ type: 'close', month: target, recalc: !!old, pct: next.pct })
}

export function buildClosingDayProposal(ctx, day) {
  if (day === ctx.stats.closingDay) throw new StatsError(`El mes ya cierra el ${closingDayText(day)}: no hay nada que cambiar.`)
  return card({ type: 'day', day, prevDay: ctx.stats.closingDay })
}

// Efecto con los datos de ahora: para la tarjeta y para Estadísticas. -> null si no se podría aplicar.
export function statsPreview(ctx, item) {
  try {
    if (item.type === 'day') {
      const next = setClosingDay(ctx.stats, item.day)
      return { period: periodAt(ctx.today, next), due: metricsOf({ ...ctx, stats: next }).due }
    }
    return { closing: closeMonth(ctx.stats, ctx, item.month, { force: item.recalc }).closings[item.month], old: ctx.stats.closings[item.month] || null }
  } catch (e) {
    return { error: e.message }
  }
}
