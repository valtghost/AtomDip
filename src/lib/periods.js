// Periodos de cierre, nota y tramos: lo común a las estadísticas de Hábitos (stats.js) y de Finanzas (financeStats.js).
import { addDays, fromKey, toKey } from './dates.js'
import { tr, locale } from './i18n.js'

export const LAST = 'last' // último día del mes

export const RANGES = [
  { id: 'low', min: 0, max: 59, get phrase() { return tr('Deuda abierta con tu palabra.') } },
  { id: 'mid', min: 60, max: 84, get phrase() { return tr('Buen pulso, pero aún dejas margen al azar.') } },
  { id: 'high', min: 85, max: 100, get phrase() { return tr('Estándar sostenido; ahora toca defenderlo.') } },
]
// Siempre sobre el entero que se muestra: 59,5 % se ve como 60 y está en el rango de 60.
export const rangeOf = (pct) => (pct == null ? null : RANGES.find((r) => pct <= r.max))
// 100 solo si está todo.
export const pctOf = (done, total) => (!total ? null : done === total ? 100 : Math.min(99, Math.round((done / total) * 100)))

// ---------- Periodos ----------

export const isMonth = (m) => typeof m === 'string' && /^\d{4}-(?:0[1-9]|1[0-2])$/.test(m)
export const isClosingDay = (d) => d === LAST || (Number.isInteger(d) && d >= 1 && d <= 28)
export const closingDayText = (d) => (d === LAST ? tr('último día del mes') : tr('día {d}', { d }))
export const monthName = (m) => fromKey(`${m}-01`).toLocaleDateString(locale(), { month: 'long', year: 'numeric' })
export const dayText = (k) => fromKey(k).toLocaleDateString(locale(), { day: 'numeric', month: 'long' })

export const shiftMonth = (m, n) => { const d = fromKey(`${m}-01`); return toKey(new Date(d.getFullYear(), d.getMonth() + n, 1)).slice(0, 7) }
export const shiftDay = (k, n) => toKey(addDays(fromKey(k), n))
const cutOf = (m, day) => (day === LAST ? shiftDay(`${shiftMonth(m, 1)}-01`, -1) : `${m}-${String(day).padStart(2, '0')}`)

function endOf(m, { closingDay, closings }) {
  if (closings[m]) return closings[m].end
  const next = closings[shiftMonth(m, 1)]
  return next ? shiftDay(next.start, -1) : cutOf(m, closingDay)
}
export const periodOf = (m, stats) => ({ month: m, start: stats.closings[m]?.start ?? shiftDay(endOf(shiftMonth(m, -1), stats), 1), end: endOf(m, stats) })
export function periodAt(day, stats) {
  const m = day.slice(0, 7)
  return periodOf(day > endOf(m, stats) ? shiftMonth(m, 1) : m, stats)
}

export const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1)
