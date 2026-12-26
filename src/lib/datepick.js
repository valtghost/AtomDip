// Lógica del selector de fecha propio (components/DatePicker.jsx): meses, teclado, accesos rápidos y colocación. Sin DOM.
// Fechas: siempre claves 'YYYY-MM-DD' del día local; '' = sin elegir.
import { addDays, fromKey, isValidKey, startOfWeek, toKey, weekdayIndex } from './dates.js'
import { m } from './i18n.js'

const FIRST = '1900-01-01'
const LAST = '2199-12-31'
const EDGE = 8
const GAP = 4

export const clampKey = (k, min = '', max = '') => { const [a, b] = [min || FIRST, max || LAST]; return k > b ? (b < a ? a : b) : k < a ? a : k }
export const allowed = (k, min = '', max = '') => k >= (min || FIRST) && k <= (max || LAST)

// Mismo día n meses después; si ese mes es más corto, su último día.
export function addMonths(k, n) {
  const d = fromKey(k)
  const last = new Date(d.getFullYear(), d.getMonth() + n + 1, 0)
  return toKey(new Date(last.getFullYear(), last.getMonth(), Math.min(d.getDate(), last.getDate())))
}

// Seis semanas completas del mes de k, siempre 42 días: el panel no cambia de alto al pasar de mes.
export function monthCells(k) {
  const d = fromKey(k)
  const start = startOfWeek(new Date(d.getFullYear(), d.getMonth(), 1))
  return Array.from({ length: 42 }, (_, i) => toKey(addDays(start, i)))
}

// Día al que lleva una tecla, sin salir de los límites; null si esa tecla no mueve.
export function moveDay(k, key, { shift = false, min, max } = {}) {
  const d = fromKey(k)
  const by = (n) => toKey(addDays(d, n))
  const to = key === 'ArrowLeft' ? by(-1) : key === 'ArrowRight' ? by(1) : key === 'ArrowUp' ? by(-7) : key === 'ArrowDown' ? by(7)
    : key === 'Home' ? by(-weekdayIndex(d)) : key === 'End' ? by(6 - weekdayIndex(d))
      : key === 'PageUp' ? addMonths(k, shift ? -12 : -1) : key === 'PageDown' ? addMonths(k, shift ? 12 : 1) : null
  return to && clampKey(to, min, max)
}

// Accesos rápidos. Solo se ofrecen los que caben en los límites del campo.
const QUICK = {
  today: [m('Hoy'), (t) => t],
  tomorrow: [m('Mañana'), (t) => toKey(addDays(fromKey(t), 1))],
  yesterday: [m('Ayer'), (t) => toKey(addDays(fromKey(t), -1))],
  days30: [m('30 días'), (t) => toKey(addDays(fromKey(t), 30))],
  months3: [m('3 meses'), (t) => addMonths(t, 3)],
  yearEnd: [m('Fin de año'), (t, min) => { const y = Number(t.slice(0, 4)); const end = `${y}-12-31`; return end < min ? `${y + 1}-12-31` : end }], // el 31 de diciembre, el del año que viene
}
export const GOAL_DATES = ['days30', 'months3', 'yearEnd']
export const PAST_DATES = ['today', 'yesterday']
// -> [{ id, label (clave de idioma), date }]
export const quickDates = (ids, today, min = '', max = '') => ids.map((id) => ({ id, label: QUICK[id][0], date: QUICK[id][1](today, min) })).filter((q) => allowed(q.date, min, max))

// Día con el que se abre: el elegido, u hoy, dentro de los límites.
export const startDay = (value, today, min, max) => clampKey(isValidKey(value) ? value : today, min, max)

// Dónde va el panel: debajo del campo si cabe, si no encima y, si tampoco, donde se vea entero aunque tape el campo.
// field: { left, top, bottom } · size: { width, height } a su tamaño natural · view: { width, height }
export function placePanel(field, size, view) {
  const width = Math.min(size.width, view.width - 2 * EDGE)
  const height = Math.min(size.height, view.height - 2 * EDGE)
  const left = Math.max(EDGE, Math.min(field.left, view.width - EDGE - width))
  const [below, above] = [field.bottom + GAP, field.top - GAP - height]
  const top = below + height <= view.height - EDGE ? below : above >= EDGE ? above : Math.max(EDGE, view.height - EDGE - height)
  return { left, top, width, maxHeight: height }
}
