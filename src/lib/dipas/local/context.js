// «Lo último mencionado» en el chat, para entender «pásalo para mañana» o «cámbiale el nombre a…».
// Se deduce de los mensajes guardados (tarjetas y textos), así que sobrevive a una recarga y no hay
// nada extra que persistir. Lógica pura.
//
// lastMentioned(messages, habits) -> [ref]   (vacío: sin contexto claro; varios: hay que preguntar)
//   ref: { id, name }                         hábito o evento que existe
//      | { draft: { kind, ...item }, name }   propuesta CANCELADA que nunca se guardó (se vuelve a proponer)
import { isFolder } from '../../folders.js'
import { normName } from '../schemas.js'
import { words } from './match.js'
import { fmtDuration } from '../../timers.js'

export const CONTEXT_MESSAGES = 20 // más atrás ya no es «lo último»

const uniq = (refs) => refs.filter((r, i) => refs.findIndex((x) => (r.id ? x.id === r.id : x.name === r.name && x.draft?.date === r.draft?.date)) === i)

function fromProposal(m, habits) {
  const ref = (h) => h && { id: h.id, name: h.name }
  const items = m.items.filter((i) => i.include !== false)
  const chosen = items.length ? items : m.items
  if (['income', 'expense', 'delete_fixed', 'stats', 'investment', 'debt', 'goal', 'food', 'foodbase', 'invest', 'sub', 'goalset'].includes(m.kind)) return null // no es un hábito ni un evento: se sigue mirando atrás
  if (m.kind === 'finance') { // solo cuenta el recordatorio, si lo hay
    const events = chosen.filter((i) => i.type === 'event')
    return events.length ? fromProposal({ ...m, kind: 'events', items: events }, habits) : null
  }
  if (m.kind === 'folders' || m.kind === 'timer') { // sin borrador: si se canceló, no hay nada que mover
    return chosen.map((i) => ref(habits.find((h) => h.id === i.id) || habits.findLast((h) => normName(h.name) === normName(i.name) && isFolder(h) === (m.kind === 'folders') && JSON.stringify(h.freq) === JSON.stringify(i.freq)))).filter(Boolean)
  }
  if (m.kind === 'events' || m.kind === 'habits') {
    const isEvent = m.kind === 'events'
    return chosen.map((i) => {
      const name = isEvent ? i.title : i.name
      const saved = habits.find((h) => i.existing?.id === h.id)
        || habits.findLast((h) => normName(h.name) === normName(name) && (isEvent ? h.freq.type === 'once' && h.freq.date === i.date : h.freq.type !== 'once'))
      if (saved) return ref(saved)
      return m.status === 'cancelled' ? { name, draft: { kind: isEvent ? 'event' : 'habit', name, date: i.date || '', note: [i.time, i.timer && fmtDuration(i.timer), i.note || i.goal].filter(Boolean).join(' · '), color: i.color, freq: i.freq || null } } : null
    }).filter(Boolean)
  }
  return chosen.map((i) => ref(habits.find((h) => h.id === i.id))).filter(Boolean)
}

// Hábitos o eventos cuyo nombre completo aparece en un texto («Esto tienes hoy: - Dentista»).
function fromText(text, habits) {
  const t = ` ${words(text).join(' ')} `
  const hits = habits.filter((h) => { const n = words(h.name).join(' '); return n.length >= 3 && t.includes(` ${n} `) })
  // «Salir a correr» gana a «Correr» si el texto dice el largo.
  return hits.filter((h) => !hits.some((o) => o !== h && normName(o.name) !== normName(h.name) && ` ${words(o.name).join(' ')} `.includes(` ${words(h.name).join(' ')} `)))
    .map((h) => ({ id: h.id, name: h.name }))
}

export function lastMentioned(messages, habits) {
  const list = (Array.isArray(messages) ? messages : []).slice(-CONTEXT_MESSAGES)
  const store = Array.isArray(habits) ? habits : []
  for (let i = list.length - 1; i >= 0; i--) {
    const m = list[i]
    if (m.role === 'proposal') {
      const refs = fromProposal(m, store)
      if (refs === null) continue
      return uniq(refs) // p. ej. un borrado confirmado: lo último ya no existe -> vacío
    }
    if ((m.role === 'user' || m.role === 'assistant') && !m.web) {
      const refs = fromText(m.text || '', store)
      if (refs.length) return uniq(refs)
    }
  }
  return []
}
