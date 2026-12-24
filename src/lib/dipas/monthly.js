// Estadísticas mensuales para Dipas (lógica pura): el resumen que va en cada petición a la IA, lo que
// devuelve get_month_stats y las tarjetas de cerrar un mes o cambiar el día de cierre. Las cifras salen
// de lib/stats.js; el modelo solo las cita.
// ctx: { habits, completions, archive, slips, goals (resueltas), purged, finance, today, stats }
import { uid } from '../habits.js'
import { advice, financeAdvice, fold, planFor } from '../advice.js'
import { formatMoney } from '../finance.js'
import { debtVerdict } from '../debts.js'
import { splitText } from '../budgetSplit.js'
import { blockLabel, closeFinanceMonth, cycleStats, financeStats, weakBlocks } from '../financeStats.js'
import { improvementPlan, isQuitTopic, planForHabit } from '../plans.js'
import { habitKindOf } from '../quit.js'
import { closeMonth, closingDayText, monthName, monthStats, pctOf, periodAt, periodOf, periodStats, rangeOf, setClosingDay } from '../stats.js'
import { goalsPenalty } from '../goals.js'
import { activeGoals, goalAlerts, profile } from '../goalLinks.js'
import { cleanText } from './schemas.js'
import { tr } from '../i18n.js'

export class StatsError extends Error {}
const attempt = (fn) => { try { return fn() } catch (e) { throw new StatsError(e.message) } }

const metricsOf = (ctx) => monthStats(ctx.habits, ctx.completions, ctx.stats, ctx.today, ctx.archive, ctx.slips, ctx)
const moneyOf = (ctx) => (ctx.finance ? financeStats(ctx.finance, ctx.stats, ctx.today, ctx.goals) : null)
// Hábito a dejar o moderar: lo anotado, el límite del ciclo y cuánto resta.
const quitRow = (q, max = 60) => ({
  nombre: cleanText(q.name, max), tipo: q.kind === 'quit_strict' ? 'dejar del todo' : 'moderar', registros_en_el_ciclo: q.used, ...(q.kind === 'quit_limit' ? { limite_del_ciclo: q.limit } : {}),
  puntos_que_resta: q.penalty, ...(q.streak != null ? { racha_dias_sin_registro: q.streak } : {}), ...(q.gone ? { eliminado: true } : {}),
})
const row = (i, max = 60) => ({ nombre: cleanText(i.name, max), porcentaje: pctOf(i.done, i.total), cumplidos: i.done, programados: i.total, ...(i.partial ? { dias_a_medias: i.partial } : {}), ...(i.gone ? { eliminado: true } : {}) })
const span = (p) => ({ mes: p.month, desde: p.start, hasta: p.end })

// Metas para la IA: las que vencen antes y el marcador. {} si nunca hubo ninguna.
const goalsFor = (ctx, pct) => {
  if (!ctx.goals?.items.length) return {}
  const p = profile(ctx, pct)
  return { metas_activas: activeGoals(ctx, cleanText), puntos_por_metas: p.points, puntaje_de_constancia: p.constancy?.score ?? null }
}
const goalRow = (g) => ({ titulo: cleanText(g.title, 60), estado: { met: 'cumplida a tiempo', late: 'cumplida tarde', overdue: 'vencida sin cumplir', dropped: 'abandonada' }[g.state], puntos: g.points })

// Compacto y acotado: va en cada petición. De Finanzas, solo el porcentaje y los bloques desviados: sin montos.
export function statsSnapshot(ctx) {
  const m = metricsOf(ctx)
  const f = moneyOf(ctx)
  const money = f && (f.pct != null || f.due || f.last)
  return {
    periodo_en_curso: span(m.period), porcentaje: m.pct, cumplidos: m.done, programados: m.total,
    racha_actual: m.streak, racha_maxima: m.best, dia_de_cierre: closingDayText(m.closingDay),
    habitos_mas_bajos: m.items.filter((i) => i.pct < 100 && !i.gone).slice(0, 4).map((i) => row(i, 40)),
    falta_cerrar: m.due?.month || null,
    ultimo_cierre: m.last ? { mes: m.last.month, porcentaje: m.last.pct, racha: m.last.streak } : null,
    ...(m.quits.length ? { puntos_restados: m.penalty, dejar_o_moderar: m.quits.filter((q) => !q.gone).slice(0, 3).map((q) => quitRow(q, 40)) } : {}),
    ...(m.goalPenalty ? { puntos_restados_por_metas: m.goalPenalty } : {}), ...goalsFor(ctx, m.pct),
    ...(money ? { finanzas: { porcentaje: f.pct, racha_ciclos: f.streak, bloques_desviados: weakBlocks(f).map((b) => b.label), falta_cerrar: f.due?.month || null, ultimo_cierre: f.last ? { mes: f.last.month, porcentaje: f.last.pct } : null } } : {}),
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
  const s = c ? { pct: c.pct, done: c.done, total: c.total, events: c.events, items: c.items.map((i) => ({ ...i, pct: pctOf(i.done, i.total) })), quits: c.quits || [] } : periodStats(ctx.habits, ctx.completions, p, ctx.today, ctx.archive, ctx.slips, ctx)
  const goalPoints = c ? goalsPenalty(c.goals || []) : s.goalPenalty
  return {
    ...span(p), estado: c ? 'cerrado' : target === m.period.month ? 'en curso' : 'terminado, sin cerrar',
    porcentaje: s.pct, rango: rangeOf(s.pct)?.phrase || 'Sin nota: no hubo nada programado.', cumplidos: s.done, programados: s.total,
    habitos: s.items.slice(0, 30).map((i) => row(i)), eventos_de_un_dia: { cumplidos: s.events.done, programados: s.events.total },
    ...(s.quits.length ? { puntos_restados: s.quits.reduce((a, q) => a + q.penalty, 0), dejar_o_moderar: s.quits.slice(0, 10).map((q) => quitRow(q)) } : {}),
    ...(goalPoints ? { puntos_restados_por_metas: goalPoints } : {}), ...((c || s).goals?.length ? { metas_del_mes: (c || s).goals.slice(0, 10).map(goalRow) } : {}),
    ...(target === m.period.month && ctx.goals?.items.length ? { ...goalsFor(ctx, m.pct), metas_en_juego: goalAlerts(ctx).slice(0, 3).map((a) => cleanText(a.text, 400)) } : {}),
    ...(c?.advice?.length ? { consejos_al_cerrar: c.advice.map((a) => ({ area: cleanText(a.name, 60), pasos: a.steps })) } : {}),
    ...(c ? { racha_al_cerrar: c.streak, ...(c.recalculatedAt ? { recalculado: true, nota_original: c.was } : {}) } : {}),
    plan_sugerido: planFor(s), ...(s.pct == null ? {} : { otras_ideas: advice(s).slice(2, 5) }),
    ...shared,
    notas: 'Solo cuentan los días transcurridos; hoy solo suma lo ya hecho. Una carpeta cuenta si se completa entera. Sin nada programado no hay nota (no es 0).',
  }
}

// Lo mismo para Finanzas: cumplimiento del presupuesto en un ciclo.
export function financeReport(ctx, month) {
  const f = moneyOf(ctx)
  const target = month || f.period.month
  if (target > f.period.month) return { error: `Ese ciclo aún no empieza: el que está en curso es ${monthName(f.period.month)}.` }
  const closed = f.closings[target]
  const c = closed || cycleStats(ctx.finance, periodOf(target, { closingDay: ctx.stats.closingDay, closings: f.closings }), ctx.today, ctx.goals)
  const text = (n) => formatMoney(n, c.currency)
  return {
    alcance: 'finanzas', ...span(c), estado: closed ? 'cerrado' : target === f.period.month ? 'en curso' : 'terminado, sin cerrar', porcentaje: c.pct,
    rango: rangeOf(c.pct)?.phrase || 'Sin nota: faltan ingresos o gastos registrados.', ingresos: text(c.income), plan: splitText(c.split),
    bloques: c.blocks.map((b) => ({ bloque: blockLabel(b.id), asignado: text(b.assigned), gastado: text(b.spent) })), desviados: weakBlocks(c, !!closed || c.finished).map((b) => ({ bloque: b.label, monto: text(b.amount), motivo: b.over ? 'exceso' : 'faltó' })),
    ...(c.debt > 0 ? { abonos_a_deudas_de_consumo: `${text(c.debt)} (ya incluidos en Gustos)`, veredicto_deudas: debtVerdict(c.debt, c.currency) } : {}),
    ...(c.goals?.length ? { metas_del_mes: c.goals.slice(0, 10).map(goalRow), puntos_restados_por_metas: goalsPenalty(c.goals) } : {}),
    ...(closed?.advice?.length ? { consejos_al_cerrar: closed.advice.map((a) => ({ area: a.name, pasos: a.steps })) } : {}),
    racha_ciclos: f.streak, falta_cerrar: f.due?.month || null, dia_de_cierre: closingDayText(ctx.stats.closingDay), plan_sugerido: financeAdvice(c).slice(0, 2),
    notas: 'La nota es (ingresos − desvío) ÷ ingresos. En el ciclo en curso, lo que falta en Ahorro aún no resta.',
  }
}

// Plan de mejora: áreas más flojas de un mes (sin month: el que falta cerrar o el último cierre; si no, el actual), o
// un hábito concreto. Solo lee.
export function planReport(ctx, { scope = 'habits', month = '', habit = '' }) {
  const out = (plan, extra = {}) => ({
    alcance: scope === 'finance' ? 'finanzas' : 'habitos', ...extra,
    areas: plan.areas.map((a) => ({ nombre: cleanText(a.name, 60), tipo: a.kind, ...(a.reason ? { situacion: a.reason } : {}), principio: a.principle, pasos: a.steps, ...(a.health ? { apoyo: a.health } : {}) })),
    temas: plan.areas.map((a) => a.topic), nota: plan.note,
  })
  if (habit && scope !== 'finance') {
    const q = fold(cleanText(habit, 60))
    const m = metricsOf(ctx)
    const h = ctx.habits.find((x) => fold(x.name) === q) || ctx.habits.find((x) => x.freq.type !== 'once' && (fold(x.name).includes(q) || q.includes(fold(x.name))))
    if (!h && !isQuitTopic(habit)) return { error: 'No hay ningún hábito con ese nombre. Pregunta cuál, o pide el plan del mes sin "habit".' }
    const row = h && (m.quits.find((x) => x.id === h.id) || m.items.find((x) => x.id === h.id))
    return out(planForHabit(h?.name || cap(cleanText(habit, 40)), h ? habitKindOf(h) : 'quit_strict', row || {}))
  }
  const money = scope === 'finance'
  const f = moneyOf(ctx)
  const m = money ? f : metricsOf(ctx)
  if (!m) return { error: 'No hay datos de Finanzas.' }
  const closings = money ? f.closings : ctx.stats.closings
  const target = month || m.due?.month || m.last?.month || m.period.month
  if (target > m.period.month) return { error: `Ese mes aún no empieza: el periodo en curso es ${monthName(m.period.month)}.` }
  const p = periodOf(target, { closingDay: ctx.stats.closingDay, closings })
  const s = closings[target] || (money ? cycleStats(ctx.finance, p, ctx.today, ctx.goals) : periodStats(ctx.habits, ctx.completions, p, ctx.today, ctx.archive, ctx.slips, ctx))
  return out(improvementPlan(scope, s), { mes: target, porcentaje: s.pct })
}
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1)

// ---------- Tarjetas: kind 'stats', un elemento con type 'close' | 'day' ----------

const card = (item) => ({ kind: 'stats', items: [{ key: `s${uid().slice(0, 12)}`, include: true, ...item }] })

export function buildClosingProposal(ctx, month, recalc, scope = 'habits') {
  const money = scope === 'finance'
  const m = money ? moneyOf(ctx) : metricsOf(ctx)
  const closings = money ? m.closings : ctx.stats.closings
  const target = month || (recalc ? m.last?.month : m.due?.month) || ''
  if (!target) throw new StatsError(recalc ? tr('Todavía no hay ningún mes cerrado que recalcular.') : `No hay ningún mes por cerrar. El periodo en curso (${monthName(m.period.month)}) termina el ${m.period.end}; se puede cerrar desde el día siguiente.`)
  const old = closings[target]
  if (old && !recalc) throw new StatsError(`${monthName(target)} ya está cerrado con ${old.pct} %. Se consulta con get_month_stats; solo se recalcula si el usuario lo pide expresamente.`)
  const next = attempt(() => closed(ctx, target, recalc, money))
  return card({ type: 'close', ...(money ? { scope } : {}), month: target, recalc: !!old, pct: next.pct })
}

const closed = (ctx, month, force, money) => (money ? closeFinanceMonth(ctx.stats, ctx, month, { force }).financeClosings[month] : closeMonth(ctx.stats, ctx, month, { force }).closings[month])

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
    const money = item.scope === 'finance'
    return { closing: closed(ctx, item.month, item.recalc, money), old: (money ? ctx.stats.financeClosings || {} : ctx.stats.closings)[item.month] || null }
  } catch (e) {
    return { error: e.message }
  }
}
