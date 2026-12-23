// Corregir una tarjeta PENDIENTE escribiendo («pásalo para mañana mejor», «que se llame 'X'»), con
// cualquier motor y sin llamar a la red. Solo cambia lo que muestra la tarjeta: sigue pendiente y
// nada se guarda hasta pulsar Confirmar.
//
// amendProposal(msg, text, { today, habits }) -> null            no es una corrección de la tarjeta
//   | { text }                                                   hay que precisar (la tarjeta no cambia)
//   | { items, text }                                            tarjeta corregida
import { DAY_NAMES, fromKey, weekdayIndex } from '../../dates.js'
import { freqLabel } from '../../habits.js'
import { checkOpenDate } from '../schemas.js'
import { eventWarning } from '../tools.js'
import { quoteList, whenLabel } from './edit.js'
import { findMatches } from './match.js'
import { hasWhen, parseMove } from './move.js'
import { parseRename } from './rename.js'
import { padTime } from '../../times.js'

const PENDING = 'Sigue pendiente de confirmar.'
const nameOf = (kind, i) => (kind === 'events' ? i.title : i.name)

// A qué filas se refiere: por nombre, la única marcada, o todas («pásalos»).
function targets(msg, query, plural) {
  const on = msg.items.filter((i) => i.include)
  const pool = on.length ? on : msg.items
  if (query) {
    const r = findMatches(pool.map((i) => ({ id: i.key, name: nameOf(msg.kind, i), freq: { type: 'daily' } })), query)
    return r.candidates.length ? pool.filter((i) => r.candidates.some((h) => h.id === i.key)) : []
  }
  return plural || pool.length === 1 ? pool : null
}

export function amendProposal(msg, text, { today, habits = [] }) {
  if (!['events', 'habits', 'rename', 'move'].includes(msg.kind)) return null
  const names = msg.items.filter((i) => i.include).map((i) => nameOf(msg.kind, i))
  const which = (example) => ({ text: `La tarjeta tiene varios: ${quoteList(names)}. Dime cuál, p. ej. «${example(names[0] || nameOf(msg.kind, msg.items[0]))}».` })
  const apply = (rows, fn) => msg.items.map((i) => (rows.includes(i) ? fn(i) : i))

  const ren = parseRename(text)
  if (ren) {
    if (msg.kind === 'move') return null
    const cand = ren.candidates.find((c) => targets(msg, c.query)?.length === 1)
    const newName = cand?.newName || (ren.candidates.length ? '' : ren.pronoun)
    if (!newName) return null
    const rows = cand ? targets(msg, cand.query) : targets(msg, '')
    if (!rows) return which((n) => `cambia el nombre de ${n} a …`)
    const items = apply(rows, (i) => {
      if (msg.kind === 'rename') return { ...i, newName }
      if (msg.kind === 'events') return withWarning({ ...i, title: newName }, eventWarning({ title: newName, date: i.date }, habits))
      return { ...i, name: newName }
    })
    return { items, text: `Cambié el nombre a «${newName}» en la tarjeta. ${PENDING}` }
  }

  const mv = parseMove(text, fromKey(today))
  if (!mv || msg.kind === 'rename') return null
  const rows = targets(msg, mv.query, mv.plural)
  if (rows && !rows.length) return null // habla de otra cosa: la tarjeta no la incluye
  if (!rows || (mv.query && rows.length > 1)) return which((n) => `pasa ${n} ${mv.op.date ? `para ${whenLabel(mv.op.date, today)}` : 'para el viernes'}`)
  const { op } = mv
  if (op.error) return { text: `${op.error} ¿Qué fecha quieres?` }
  if (!hasWhen(op)) return { text: '¿Para qué día? Escríbelo completo, p. ej. «pásalo para el viernes».' }
  if (op.stated != null) return { text: `Esa fecha cae en ${DAY_NAMES[weekdayIndex(fromKey(op.date))].toLowerCase()}, no en ${DAY_NAMES[op.stated].toLowerCase()}. ¿Qué fecha quieres?` }
  const dateErr = op.date && checkOpenDate(op.date, today)
  if (dateErr) return { text: dateErr }
  const time = [op.time, op.part].filter(Boolean).join(' · ')

  const recurring = rows.find((i) => (msg.kind === 'habits' ? true : msg.kind === 'move' ? i.newFreq.type !== 'once' : false))
  if (recurring && (op.date || op.days.length)) {
    const freq = msg.kind === 'move' ? recurring.newFreq : recurring.freq
    const single = freq.type === 'weekly' && freq.days.length === 1
    if (!op.days.length || (op.days.length === 1 && !single && !op.only)) return { text: `«${recurring.name}» se repite (${freqLabel(freq)}). Dime los días completos, p. ej. «cámbialo a lunes y viernes» o «cámbialo a solo ${DAY_NAMES[op.days[0] ?? weekdayIndex(fromKey(op.date))].toLowerCase()}».` }
  }
  const days = op.days.length === 7 ? { type: 'daily' } : { type: 'weekly', days: op.days }
  // Hora nueva: a su campo. Solo un momento («por la tarde»): a la nota, y la hora que hubiera deja de valer.
  const clock = padTime(op.time)
  const retime = ({ time: old, assumed, ...i }) => ({ ...i, ...(op.time ? { time: clock, ...(op.assumed ? { assumed: true } : {}) } : op.part || !old ? {} : { time: old, ...(assumed ? { assumed } : {}) }) })
  const items = apply(rows, (i) => {
    if (msg.kind === 'events') {
      const next = { ...retime(i), date: op.date || i.date, note: op.part || i.note, include: true }
      return withWarning(next, eventWarning(next, habits))
    }
    if (msg.kind === 'habits') {
      const { existing, warning: _w, action: _a, ...rest } = retime(i)
      const freq = op.days.length ? days : i.freq
      return { ...rest, freq, goal: op.part || i.goal, include: true, action: existing ? 'update' : 'create', ...(existing ? { existing, warning: `Ya existe «${existing.name}» (${existing.freq}): se actualizarán sus días.` } : {}) }
    }
    const newFreq = i.newFreq.type === 'once' ? { type: 'once', date: op.date || i.newFreq.date } : op.days.length ? days : i.newFreq
    const { assumed, ...kept } = i
    return withWarning({ ...kept, newFreq, newGoal: op.part || i.newGoal, newTime: op.time ? clock : op.part ? '' : i.newTime, ...((op.time ? op.assumed : assumed) ? { assumed: true } : {}), include: true }, '')
  })
  const when = msg.kind === 'events' || !recurring ? (op.date ? `para ${whenLabel(op.date, today)}` : `con hora nueva (${time})`) : op.days.length ? `a ${freqLabel(days)}` : `con hora nueva (${time})`
  return { items, text: `Listo, en la tarjeta ${rows.length === 1 ? `«${nameOf(msg.kind, rows[0])}» pasa` : `los ${rows.length} pasan`} ${when}${op.date && time ? `, ${time}` : ''}. ${PENDING}` }
}

function withWarning(item, warning) {
  const { warning: _w, ...rest } = item
  return warning ? { ...rest, warning } : rest
}
