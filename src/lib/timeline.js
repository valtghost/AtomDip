// Integridad temporal (lógica pura): solo se marca HOY, y lo que ya pasó no se reescribe.
//
// `archive` guarda, junto a los hábitos, cómo era cada uno antes de editarlo o eliminarlo: el hábito tal
// cual, con `to` (último día en que fue así). La versión vigente lleva `since` (primer día en que es así).
// Se archiva como mucho una versión por hábito y día. Un día pasado se lee con la versión de entonces; hoy
// y el futuro, siempre con los hábitos actuales. Lo hecho está en `completions`, que no cambia en el pasado.
import { addDays, fromKey, toKey, weekdayIndex } from './dates.js'
import { fallsOn, isScheduled } from './habits.js'
import { habitKindOf, isQuit } from './quit.js'
import { noteOf, sortByTime, timeOf } from './times.js'
import { tr, m } from './i18n.js'

export const LOCK_TEXT = { get past() { return tr('Día cerrado · solo lectura') }, get future() { return tr('Aún no llega · se marca ese mismo día') } }
export const PAST_LINE = m('El día cerrado no se reescribe; la nota y la racha se construyen hoy.')
export const FUTURE_LINE = m('Ese día aún no llega: se marca cuando toque, no antes.')

export const startOf = (h) => h.since || h.createdAt
export const yesterdayOf = (today) => toKey(addDays(fromKey(today), -1))

// Lo programado un día, como estaba ese día (sin los hábitos a dejar o moderar: ver quitsOn en quit.js). Sin repetidos y ordenado por hora (times.js); sin hora o a la misma, en el orden actual, y lo eliminado, al final.
export function scheduledOn(habits, archive, date, today) {
  const k = toKey(date)
  if (k >= today) return sortByTime(habits.filter((h) => isScheduled(h, date)))
  const wd = weekdayIndex(date)
  const order = new Map(habits.map((h, i) => [h.id, i]))
  const seen = new Set()
  return sortByTime([...habits, ...archive]
    .filter((v) => !isQuit(v) && (v.freq.type === 'once' || k >= startOf(v)) && (!v.to || k <= v.to) && fallsOn(v.freq, k, wd) && !seen.has(v.id) && seen.add(v.id))
    .map((v) => (v.to && order.has(v.id) ? { ...v, color: habits[order.get(v.id)].color } : v))
    .sort((a, b) => (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity) || 0))
}

// ¿Cambia lo que se ve o se cuenta? El color y el temporizador no, ni que la hora pase de la nota a su campo.
const shape = (h) => JSON.stringify([h.name, noteOf(h), timeOf(h), h.freq.type, h.freq.date || h.freq.days || '', h.items?.map((i) => [i.id, i.name, i.time || '']) || null, habitKindOf(h), h.monthlyLimit, h.maxMonthlyLimit])
export const changesHistory = (a, b) => shape(a) !== shape(b)

// Versión que hay que archivar al cambiar o eliminar `h` hoy; null si no tiene ningún día pasado.
export function pastVersion(h, today) {
  const hasPast = h.freq.type === 'once' ? h.freq.date < today : startOf(h) < today
  return hasPast ? { ...h, to: yesterdayOf(today) } : null
}

// Motivo por el que no se puede guardar, o ''. prev: el hábito actual (undefined si es nuevo). Un evento de
// un día cerrado no se crea ni se edita; se puede llevar a hoy o al futuro (el día pasado conserva el suyo).
export function closedError(prev, next, today) {
  if (next.freq?.type !== 'once' || next.freq.date >= today || (prev && !changesHistory(prev, next))) return ''
  return tr('«{name}» quedaría en un día que ya cerró, y lo pasado no se reescribe. Elige hoy o una fecha futura.', { name: next.name })
}
