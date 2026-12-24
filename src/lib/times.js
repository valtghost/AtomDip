// Hora opcional (lógica pura). `time`: 'HH:MM' de 24 h en un hábito, evento, carpeta o subtarea. Es cuándo
// empieza; el temporizador (`timer`) es cuánto dura, y no se mezclan.
//
// Antes no había campo y la hora iba al principio de la nota («15:00 · con Ana», «18:00–20:00»). Esas notas no
// se reescriben: `liftTime` las lee como hora + resto, así que ordenan igual, y al editar ese hábito la hora
// pasa a su campo. Las que mezclan días («Lun 18:00 · Mié 7:00») no son una sola hora: se quedan como nota.
import { isFolder } from './folders.js'
import { tr } from './i18n.js'

export const isTime = (t) => typeof t === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t)
// '9:05' -> '09:05'; '' si no es una hora real.
export const padTime = (t) => {
  const s = typeof t === 'string' ? t.trim().replace(/^(\d):/, '0$1:') : ''
  return isTime(s) ? s : ''
}
export const minutesOf = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3))

const CLOCK = '(\\d{1,2})(?::(\\d{2}))?(?:\\s*([ap])\\.?\\s?m\\.?)?'
const LEAD = new RegExp(`^(?:a las? )?${CLOCK}(?:\\s*[–-]\\s*${CLOCK})?(?:\\s*[·,]\\s*|$)`, 'i')
// Pide minutos o «am/pm»: un número suelto no es una hora.
function clock(h, m, ap) {
  if (h == null || (m == null && !ap) || (ap && (h < 1 || h > 12))) return ''
  const hh = ap ? (h % 12) + (/p/i.test(ap) ? 12 : 0) : Number(h)
  return padTime(`${hh}:${m ?? '00'}`)
}
// Lo que se sabe del final se conserva escrito en la nota: no hay un campo para él.
export const untilText = (end) => /^0?1:/.test(end) ? tr('hasta la {end}', { end }) : tr('hasta las {end}', { end })

// { time, note }: la hora con que empieza una nota y lo demás.
export function splitNote(text) {
  const s = typeof text === 'string' ? text : ''
  const m = LEAD.exec(s)
  const time = m && clock(m[1], m[2], m[3])
  const end = m?.[4] != null ? clock(m[4], m[5], m[6]) : ''
  if (!time || (m[4] != null && !end)) return { time: '', note: s }
  return { time, note: [end && untilText(end.replace(/^0/, '')), s.slice(m[0].length).trim()].filter(Boolean).join(' · ') }
}

// «Cálculo 8:00–10:00», «8:00 Cálculo» -> { name, time }: una subtarea no tiene nota, así que el final queda en el nombre.
const ITEM = new RegExp(`^(?:a las? )?${CLOCK}(?:\\s*[–-]\\s*${CLOCK})?[\\s·:,–-]+(\\D.*)$|^(.*?\\S)[\\s·,(–-]+(a las? )?${CLOCK}(?:\\s*[–-]\\s*${CLOCK})?\\)?$`, 'i')
export function splitItem(text) {
  const m = ITEM.exec(text)
  if (!m) return { name: text, time: '' }
  const at = m[7] != null ? 1 : 10
  const time = clock(m[at], m[at + 1], m[at + 2])
  const end = m[at + 3] != null ? clock(m[at + 3], m[at + 4], m[at + 5]) : ''
  // «Plancha 1:30» es una duración, no la madrugada.
  if (!time || (minutesOf(time) < 300 && !m[at + 2] && !m[9] && !/^0/.test(m[at]))) return { name: text, time: '' }
  return { name: `${(m[7] ?? m[8]).trim()}${end ? ` (${untilText(end.replace(/^0/, ''))})` : ''}`, time }
}

// El mismo hábito con la hora en su campo, venga de donde venga. No toca lo que ya la tiene.
export function liftTime(h) {
  if (!h || isTime(h.time) || h.habitKind) return h
  const { time, note } = splitNote(h.goal)
  return time ? { ...h, time, goal: note.slice(0, 60) } : h
}
export const timeOf = (h) => liftTime(h)?.time || ''
export const noteOf = (h) => liftTime(h)?.goal || ''

// Hora por la que se ordena: la propia; una carpeta sin hora, la de su primera subtarea con hora.
export const sortTime = (h) => timeOf(h) || (isFolder(h) ? h.items.map((i) => i.time || '').filter(Boolean).sort()[0] || '' : '')

// EL orden de las listas de la app: con hora, de más temprano a más tarde; al final, sin hora. Lo que empata
// (misma hora, o sin hora) conserva el orden en que estaba.
export const sortByTime = (list, get = sortTime) => list.map((x) => [get(x), x]).sort(([a], [b]) => (a === b ? 0 : !a ? 1 : !b ? -1 : a < b ? -1 : 1)).map(([, x]) => x)
export const sortItems = (items) => sortByTime(items, (i) => i.time || '')

// ---------- Cómo se escribe: 24 h (por defecto) o 12 h ----------
export const TIME_FORMAT_KEY = 'atomdip:time-format' // preferencia de este navegador, como el tema
export const readFormat = () => { try { return localStorage.getItem(TIME_FORMAT_KEY) === '12' ? '12' : '24' } catch { return '24' } }

export function fmtTime(time, format = '24') {
  if (!isTime(time)) return ''
  const [h, m] = time.split(':').map(Number)
  return format === '12' ? `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? tr('a. m.') : tr('p. m.')}` : `${h}:${String(m).padStart(2, '0')}`
}

// ---------- Línea de tiempo de hoy ----------
// 95 -> «1 h 35 min»
export const fmtSpan = (min) => [Math.floor(min / 60) && `${Math.floor(min / 60)} h`, min % 60 && tr('{min} min', { min: min % 60 })].filter(Boolean).join(' ') || tr('0 min')

// Compromisos con hora de una lista del día, en orden: lo que tiene hora propia y las subtareas con hora.
// done(id): ¿está marcado? -> [{ id, name, folder?, color, time, done, past, left }] (left: minutos que faltan)
export function timeline(habits, done, now) {
  const at = now.getHours() * 60 + now.getMinutes()
  const out = []
  for (const h of habits) {
    const time = timeOf(h)
    if (time) out.push({ id: h.id, name: h.name, color: h.color, time, done: done(h.id) })
    if (isFolder(h)) for (const i of h.items) if (i.time) out.push({ id: i.id, name: i.name, folder: h.name, color: h.color, time: i.time, done: done(i.id) })
  }
  return sortByTime(out, (x) => x.time).map((x) => ({ ...x, left: minutesOf(x.time) - at, past: minutesOf(x.time) < at }))
}
// El siguiente: el primero que no ha pasado y no está hecho.
export const nextUp = (rows) => rows.find((r) => !r.past && !r.done) || null
