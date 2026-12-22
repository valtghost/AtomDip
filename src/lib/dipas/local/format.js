// Modo Local: convierte los RESULTADOS de las herramientas (get_schedule, get_finance_snapshot,
// check_purchase y el resultado de una propuesta) en texto breve. Solo usa cifras que vienen del
// resultado calculado en código: no inventa datos.
import { fromKey } from '../../dates.js'
import { blockOf } from '../../finance.js'

const dayLabel = (k) => fromKey(k).toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' })
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s)

export function formatSchedule(res, meta = {}) {
  const what = meta.label || (res.from === res.to ? `el ${dayLabel(res.from)}` : `del ${dayLabel(res.from)} al ${dayLabel(res.to)}`)
  if (!res.days.length) return `No tienes nada programado ${what}.`
  const lines = [`Esto tienes ${what}:`]
  for (const d of res.days) {
    if (res.from !== res.to) lines.push(`**${cap(dayLabel(d.date))}**`)
    for (const it of d.items) lines.push(`- ${it.name}${it.note ? ` (${it.note})` : ''}${it.kind === 'hábito' ? '' : ` · ${it.kind}`}${it.timer ? ` · ${it.timer}` : ''}${it.done ? ' · hecho' : ''}${it.subtasks ? `: ${it.subtasks.map((x) => `${x.name}${x.done ? ' (hecho)' : ''}`).join(', ')}` : ''}`)
  }
  return lines.join('\n')
}

export function formatSnapshot(s, meta = {}) {
  if (meta.focus === 'block' && meta.block) {
    const b = s.blocks.find((x) => x.id === meta.block)
    if (!b) return 'No encontré ese bloque en Finanzas.'
    const money = (n) => new Intl.NumberFormat('es', { style: 'currency', currency: s.currency, minimumFractionDigits: 2 }).format(n)
    const parts = [`En **${b.label}** te quedan **${b.free_text}** libres este periodo (${s.period.label}).`, `Asignado ${money(b.assigned)} (${b.pct}% del ingreso esperado), gastado ${money(b.spent)}${b.pending_fixed ? `, gastos fijos por cargar ${money(b.pending_fixed)}` : ''}.`]
    if (meta.category) parts.push(`(${meta.category} pertenece a ${b.label}.)`)
    return parts.join(' ')
  }
  if (meta.focus === 'available') {
    const lines = [`Disponible ahora: **${s.available_now_text}** (${s.period.label}).`]
    const proj = s.projected_available_after_pending_fixed
    if (proj !== s.available_now) lines.push(`Tras los gastos fijos que faltan por cargar: ${fmt(s, proj)}.`)
    const next = s.upcoming_fixed_incomes_next_62_days[0]
    if (next) lines.push(`Próximo ingreso fijo: ${next.name}, ${next.amount_text} el ${dayLabel(next.date)}.`)
    return lines.join('\n')
  }
  const lines = [`**Finanzas · ${s.period.label}**`, `- Disponible ahora: ${s.available_now_text}`]
  for (const b of s.blocks) lines.push(`- ${b.label} (${b.pct}%): ${b.free_text} libres`)
  const next = s.upcoming_fixed_incomes_next_62_days[0]
  if (next) lines.push(`- Próximo ingreso fijo: ${next.name}, ${next.amount_text} el ${dayLabel(next.date)}`)
  else if (!s.has_fixed_incomes) lines.push('- No tienes ingresos fijos activos.')
  return lines.join('\n')
}

const fmt = (s, n) => new Intl.NumberFormat('es', { style: 'currency', currency: s.currency, minimumFractionDigits: 2 }).format(n)

export function formatPurchase(r, meta = {}) {
  const target = r.target === 'Disponible' ? 'tu disponible' : r.target
  const lines = []
  if (meta.unknownCategory) lines.push(`No encontré la categoría «${meta.unknownCategory}» en Finanzas: miro el disponible general.`)
  if (meta.assumedBlock) lines.push('Lo calculo con Gustos (dime otro bloque si no es así).')
  if (meta.otherAmounts?.length) lines.push(`Uso los datos reales de Finanzas (no la cifra ${meta.otherAmounts.join(', ')} que mencionaste).`)
  const now = r.now.block_free_text ? `Libre ahora en ${r.target}: ${r.now.block_free_text}.` : `Dinero libre ahora (tras gastos fijos pendientes): ${r.now.cash_free_after_pending_fixed_text}.`
  switch (r.verdict) {
    case 'alcanza_hoy':
      lines.push(`**Sí te alcanza** para ${r.amount_text} en ${target}.`)
      if (r.block_free_after_text) lines.push(`Te quedarían ${r.block_free_after_text} libres en ${r.target}.`)
      else lines.push(now)
      break
    case 'alcanza_mas_adelante_este_periodo':
      lines.push(`**Hoy no**: te faltan ${r.shortfall_text} (${r.shortfall_reason}). ${now}`)
      lines.push(`Podrías comprarlo el **${r.suggestion.date_text}** (${r.suggestion.reason}).`)
      break
    case 'alcanza_proximo_periodo':
      lines.push(`**Este periodo no**: te faltan ${r.shortfall_text} (${r.shortfall_reason}). ${now}`)
      lines.push(`Con el próximo periodo (${r.next_period.label}) podrías comprarlo el **${r.suggestion.date_text}** (${r.suggestion.reason}).`)
      break
    default:
      lines.push(`**No te alcanza**: faltan ${r.shortfall_text} (${r.shortfall_reason}). ${now}`)
      lines.push(`${r.note || ''}${r.next_period?.shortfall_text ? ` En el próximo periodo faltarían ${r.next_period.shortfall_text}.` : ''}`.trim())
  }
  if (r.assumptions?.[0]) lines.push(`Supuesto: ${r.assumptions[r.target === 'Disponible' ? 3 : 0] || r.assumptions[0]}`)
  return lines.filter(Boolean).join('\n')
}

export function formatProposalResult(c) {
  if (c?.estado === 'cancelado') return c.tipo === 'delete' || c.tipo === 'delete_fixed' ? 'De acuerdo, no borré nada.' : c.tipo === 'rename' || c.tipo === 'move' ? 'De acuerdo, no cambié nada.' : 'De acuerdo, no guardé nada.'
  if (c?.deleted) {
    const parts = []
    if (c.deleted.length) parts.push(c.deleted.length === 1 ? `Listo: eliminé «${c.deleted[0].name}».` : `Listo: eliminé ${c.deleted.length} elementos.`)
    if (c.missing?.length) parts.push(`Ya no existía: ${c.missing.map((n) => `«${n}»`).join(', ')}.`)
    return parts.join(' ') || 'No había nada que eliminar.'
  }
  if (c?.gasto) return `Listo: registré ${c.gasto.amount_text} en ${c.gasto.category} (${c.gasto.block}) por «${c.gasto.description}». Ya se refleja en Finanzas.`
  if (c?.fijos_eliminados) {
    const q = (list) => list.map((n) => `«${n}»`).join(', ')
    return [
      c.fijos_eliminados.length && `Listo: eliminé ${c.fijos_eliminados.length === 1 ? 'el gasto fijo' : 'los gastos fijos'} ${q(c.fijos_eliminados)}. Los cargos ya registrados siguen en el historial.`,
      c.ya_no_existian.length && `No borré ${q(c.ya_no_existian)}: ya no existía.`,
      c.cambiaron.length && `No borré lo que cambió desde la propuesta; ahora es ${q(c.cambiaron)}. Pídemelo de nuevo si aún quieres eliminarlo.`,
    ].filter(Boolean).join(' ')
  }
  if (c?.carpetas_creadas) {
    const bits = [c.carpetas_creadas.length && `${c.carpetas_creadas.length} carpeta(s) creada(s)`, c.carpetas_ampliadas.length && `${c.carpetas_ampliadas.length} ampliada(s)`].filter(Boolean)
    return `Listo: ${bits.join(' y ')}. Verás sus subtareas en Hoy y en Calendario los días que les tocan.`
  }
  if (c?.temporizador) return c.temporizador.en_marcha ? `En marcha: ${c.temporizador.duracion} para «${c.temporizador.actividad}». Está en Hoy; suena al terminar si AtomDip sigue abierta.` : `Listo: «${c.temporizador.actividad}» tiene un temporizador de ${c.temporizador.duracion}. Inícialo en Hoy cuando le toque.`
  if (c?.renombrado) return `Listo: «${c.renombrado.antes}» ahora se llama «${c.renombrado.ahora}».`
  if (c?.movido) return `Listo: ${c.movido.map((m) => `«${m.nombre}» queda para ${m.ahora}`).join('; ')}.`
  if (c?.aplicado) return `Listo: ${c.aplicado.join('; ')}.`
  if (c?.registrado) return `Listo: registré ${c.registrado.amount_text} como ingreso adicional (${c.registrado.description}). Ya se refleja en Finanzas.`
  if (c?.scheduled) return `Listo: ${c.scheduled.length === 1 ? 'quedó agendado 1 evento' : `quedaron agendados ${c.scheduled.length} eventos`}. Lo verás en Hoy y en Calendario ese día.`
  if (c?.created) {
    const bits = []
    if (c.created.length) bits.push(`${c.created.length} hábito(s) creado(s)`)
    if (c.updated?.length) bits.push(`${c.updated.length} actualizado(s)`)
    return `Listo: ${bits.join(' y ') || 'sin cambios'}. Los verás en Hábitos y en los días que les tocan.`
  }
  return 'Listo.'
}

export function blockLabel(id) { return blockOf(id).label }
