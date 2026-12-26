// Notas y mini diario (lógica pura). Clave propia de localStorage; con sesión, se copian en la cuenta.
//
// NO ESTÁN CIFRADAS: cualquiera con acceso a este navegador las lee y, con sesión, también quien administra la base de
// datos. Por eso la app no las llama «bóveda segura» y lo dice donde se escriben (PRIVACY). Cifrarlas exigiría otra
// contraseña que, olvidada, las perdería para siempre.
//
// QUÉ VE LA IA. Las NOTAS, nunca. El DIARIO, sí: las últimas entradas acotadas (recentDiary) van en el contexto de Dipas
// cuando se usa un proveedor de IA; no en el modo Local, ni en las búsquedas web, ni con voz o fotos. Nada en lib/dipas
// importa este archivo: App le pasa solo lo que devuelve recentDiary (tests/notes.test.js).
//
// DIARIO DE CIERRE. Dos líneas por día («¿Qué hice bien hoy?», «¿Qué ajusto mañana?»), opcionales. Solo se escribe la de
// hoy; las pasadas son de solo lectura, como todo lo que ya pasó.
//
// TAMAÑO. Con todo lleno (800 KB) quedan más de 2 MB para el resto de la fila de la nube (3 MB, ver cloud/document.js),
// también si se unen dos dispositivos llenos.
import { addDays, fromKey, isValidKey, toKey } from './dates.js'
import { bytesOf } from './digest.js'
import { uid } from './habits.js'
import { mergeById, stampsOf } from './merge.js'
import { cleanTag, tagKey } from './tags.js'
import { redactKeys } from './dipas/providers/config.js'
import { m, tr, locale } from './i18n.js'

export const PRIVACY = m('Tus notas y tu diario no están cifradas: se guardan en este navegador y, si inicias sesión, también en tu cuenta, donde quien administra AtomDip podría leerlos. No escribas aquí contraseñas, PIN ni números de tarjeta.')
export const NOTES_AI = m('Tus notas nunca se envían a Dipas ni a ningún proveedor de IA.')
export const DIARY_AI = m('Si usas Dipas con IA, tus últimas entradas del diario (hasta 5, de los últimos 7 días) se envían a ese proveedor con cada mensaje para que sus consejos se ajusten a tu semana. En modo Local no sale nada.')
export const MAX_NOTE_TITLE = 120
export const MAX_NOTE = 10_000 // caracteres
export const MAX_NOTES = 300
export const MAX_LINE = 280 // cada línea del diario
export const MAX_NOTE_TAGS = 5
export const MAX_NOTE_TAG = 24
export const QUESTIONS = { get good() { return tr('¿Qué hice bien hoy?') }, get adjust() { return tr('¿Qué ajusto mañana?') } }
export const NOTES_BYTES = 300_000
export const JOURNAL_BYTES = 500_000
const HARD = 3 // al unir versiones, un texto puede pasar de su límite: se admite hasta el triple, sin recortar
const NOTE_ID = /^[\w-]{1,80}(?:~[a-z0-9]{1,12})?$/
const JOIN = ' / '

export const defaultNotes = () => ({ notes: [], journal: {} })

const time = (n) => (Number.isSafeInteger(n) && n > 0 ? n : 0)
const text = (s, max) => (typeof s === 'string' ? s.slice(0, max) : '')

function validateNote(n) {
  if (!n || typeof n !== 'object' || typeof n.id !== 'string' || !NOTE_ID.test(n.id)) return null
  const title = text(n.title, MAX_NOTE_TITLE).trim()
  const body = text(n.body, MAX_NOTE * HARD)
  const tags = cleanTags(n.tags)
  return title || body.trim() ? { id: n.id, title, body, ...(tags.length ? { tags } : {}), ...(isValidKey(n.day) ? { day: n.day } : {}), ...(n.pinned === true ? { pinned: true } : {}), createdAt: time(n.createdAt), at: time(n.at) } : null
}
// Etiquetas simples: sin «#», sin repetir («Casa» y «casa» son la misma), hasta 5.
export function cleanTags(list) {
  const by = new Map()
  for (const x of Array.isArray(list) ? list : []) {
    const tag = cleanTag(typeof x === 'string' ? x.replace(/^[\s#]+/, '') : '').slice(0, MAX_NOTE_TAG).trim()
    if (tag && !by.has(tagKey(tag))) by.set(tagKey(tag), tag)
  }
  return [...by.values()].slice(0, MAX_NOTE_TAGS)
}
const line = (s) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim() : '')

// { notes: [{ id, title, body, tags?, day?: 'YYYY-MM-DD', pinned?, createdAt, at }], journal: { 'YYYY-MM-DD': { good, adjust, at } } }
export function validateNotes(raw) {
  if (raw === undefined || raw === null) return defaultNotes()
  const obj = (x) => x == null || (typeof x === 'object' && !Array.isArray(x))
  if (typeof raw !== 'object' || Array.isArray(raw) || (raw.notes != null && !Array.isArray(raw.notes)) || !obj(raw.journal)) throw new Error(tr('Las notas no tienen un formato válido.'))
  const by = new Map()
  for (const x of raw.notes || []) { const n = validateNote(x); if (n && !by.has(n.id)) by.set(n.id, n) }
  const days = Object.keys(raw.journal || {}).sort().map((k) => {
    const e = raw.journal[k]
    const [good, adjust] = [line(e?.good ?? e?.text).slice(0, MAX_LINE * HARD), line(e?.adjust).slice(0, MAX_LINE * HARD)]
    return isValidKey(k) && (good || adjust) ? [k, { good, adjust, at: time(e.at) }] : null
  }).filter(Boolean)
  return { notes: [...by.values()].sort((a, b) => (a.id < b.id ? -1 : 1)), journal: Object.fromEntries(days) }
}

// Fijadas primero y luego las editadas más recientemente.
export const sortedNotes = (state) => [...state.notes].sort((a, b) => !!b.pinned - !!a.pinned || b.at - a.at)
// Las de un día del Calendario, la más antigua primero.
export const notesOn = (state, day) => state.notes.filter((n) => n.day === day).sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1))
// Etiquetas en uso, de la más a la menos usada: [{ name, count }]
export function noteTags(state) {
  const by = new Map()
  for (const n of state.notes) for (const t of n.tags || []) by.set(tagKey(t), { name: by.get(tagKey(t))?.name || t, count: (by.get(tagKey(t))?.count || 0) + 1 })
  return [...by.values()].sort((a, b) => b.count - a.count || (a.name < b.name ? -1 : 1))
}
// Todas las palabras de `query` en el título, el texto o las etiquetas (sin tildes ni mayúsculas). tag: solo las que la llevan.
export function searchNotes(state, { query = '', tag = '' } = {}) {
  const words = tagKey(query).split(' ').filter(Boolean)
  return sortedNotes(state).filter((n) => {
    const tags = (n.tags || []).map(tagKey)
    if (tag && !tags.includes(tagKey(tag))) return false
    const all = tagKey(`${n.title} ${n.body} ${tags.join(' ')}`)
    return words.every((w) => all.includes(w))
  })
}

// Lo único del diario que sale hacia un proveedor de IA: [{ fecha, hice_bien?, ajusto? }], la más reciente primero.
const DIARY = { days: 7, entries: 5, line: 200 }
export function recentDiary(state, today) {
  const from = toKey(addDays(fromKey(today), 1 - DIARY.days))
  return Object.keys(state.journal).filter((k) => k >= from && k <= today).sort().reverse().slice(0, DIARY.entries).map((k) => {
    const [good, adjust] = [state.journal[k].good, state.journal[k].adjust].map(redactKeys) // antes de recortar
    return { fecha: k, ...(good ? { hice_bien: good.slice(0, DIARY.line) } : {}), ...(adjust ? { ajusto: adjust.slice(0, DIARY.line) } : {}) }
  })
}

// 0 a 1: cuánto del espacio está usado.
export const usage = (state) => ({ notes: bytesOf(state.notes) / NOTES_BYTES, journal: bytesOf(state.journal) / JOURNAL_BYTES })

// ---------- Cambios (lanzan Error legible) ----------

// { id?, title, body, tags: [texto], pinned, day } · sin id, crea. day: el día del Calendario al que pertenece; se elige al crearla (hoy o futuro) y no cambia.
export function saveNote(state, { id, title, body, tags, pinned, day }, now = Date.now()) {
  const prev = id ? state.notes.find((n) => n.id === id) : null
  if (id && !prev) throw new Error(tr('Esa nota ya no existe.'))
  const clean = { title: String(title ?? prev?.title ?? '').replace(/\s+/g, ' ').trim(), body: String(body ?? prev?.body ?? '') }
  if (!prev && day && (!isValidKey(day) || day < toKey(new Date(now)))) throw new Error(tr('Ese día ya cerró. Elige hoy o una fecha futura.'))
  if (!clean.title && !clean.body.trim()) throw new Error(tr('La nota está vacía.'))
  if (clean.title.length > MAX_NOTE_TITLE) throw new Error(tr('El título no puede pasar de {maxNoteTitle} caracteres.', { maxNoteTitle: MAX_NOTE_TITLE }))
  if (clean.body.length > Math.max(MAX_NOTE, prev?.body.length || 0)) throw new Error(tr('Una nota no puede pasar de {maxNote} caracteres.', { maxNote: MAX_NOTE.toLocaleString(locale()) }))
  if (tags && new Set(tags.map((t) => tagKey(t)).filter(Boolean)).size > MAX_NOTE_TAGS) throw new Error(tr('Una nota admite hasta {maxNoteTags} etiquetas.', { maxNoteTags: MAX_NOTE_TAGS }))
  if (!prev && state.notes.length >= MAX_NOTES) throw new Error(tr('Llegaste a {maxNotes} notas. Elimina alguna para crear otra.', { maxNotes: MAX_NOTES }))
  const next = validateNote({ id: prev?.id || uid().replace(/[^\w-]/g, ''), ...clean, tags: tags ?? prev?.tags, day: prev ? prev.day : day, pinned: pinned ?? prev?.pinned, createdAt: prev?.createdAt ?? now, at: Math.max(now, (prev?.at || 0) + 1) })
  const notes = prev ? state.notes.map((n) => (n.id === id ? next : n)) : [...state.notes, next]
  if (bytesOf(notes) > Math.max(NOTES_BYTES, bytesOf(state.notes))) throw new Error(tr('No queda espacio para más notas. Acorta o elimina alguna.'))
  return { ...state, notes }
}
export const deleteNote = (state, id) => ({ ...state, notes: state.notes.filter((n) => n.id !== id) })

// Escribe la entrada de `key`, SOLO si es hoy: { good, adjust }, una línea cada una. Las dos vacías: la quita.
export function saveEntry(state, key, entry, today, now = Date.now()) {
  if (key !== today) throw new Error(tr('El diario solo se escribe hoy: las entradas pasadas son de solo lectura.'))
  const prev = state.journal[key]
  const [good, adjust] = [line(entry.good), line(entry.adjust)]
  if (good.length > Math.max(MAX_LINE, prev?.good.length || 0) || adjust.length > Math.max(MAX_LINE, prev?.adjust.length || 0)) throw new Error(tr('Cada línea del diario tiene hasta {maxLine} caracteres.', { maxLine: MAX_LINE }))
  const { [key]: _old, ...rest } = state.journal
  if (!good && !adjust) return { ...state, journal: rest }
  const journal = { ...rest, [key]: { good, adjust, at: Math.max(now, (prev?.at || 0) + 1) } }
  if (bytesOf(journal) > Math.max(JOURNAL_BYTES, bytesOf(state.journal))) throw new Error(tr('No queda espacio en el diario. Descarga un respaldo; las entradas pasadas no se borran.'))
  return { ...state, journal }
}

// ---------- Unión ----------

const at = (x) => x.at
const byId = (s) => Object.fromEntries(s.notes.map((n) => [n.id, n]))
export const noteStamps = (s) => ({ notes: stampsOf(byId(s), at), journal: stampsOf(s.journal, at) })
const older = (x, y) => (x.at !== y.at ? x.at < y.at : JSON.stringify(x) < JSON.stringify(y)) // el mismo orden en los dos lados

// Editada en los dos lados: queda la última y la otra se conserva como nota aparte.
function bothNotes(x, y, id) {
  const [old, last] = older(x, y) ? [x, y] : [y, x]
  if (old.title === last.title && old.body === last.body) return [[id, { ...last, tags: cleanTags([...(last.tags || []), ...(old.tags || [])]) }]]
  const copy = `${id.split('~')[0]}~${old.at.toString(36)}`
  return [[id, last], [copy, { ...old, id: copy, title: `${old.title.slice(0, MAX_NOTE_TITLE - 14)} (otra versión)`.trim() }]]
}
function bothEntries(x, y, key) {
  const [old, last] = older(x, y) ? [x, y] : [y, x]
  const join = (a, b) => (b.includes(a) ? b : a.includes(b) ? a : `${a}${JOIN}${b}`)
  return [[key, { good: join(old.good, last.good), adjust: join(old.adjust, last.adjust), at: last.at + 1 }]]
}
export const mergeNotes = (a, b, base = {}) => validateNotes({ notes: Object.values(mergeById(byId(a), byId(b), base.notes, at, bothNotes)), journal: mergeById(a.journal, b.journal, base.journal, at, bothEntries) })

// Al importar un respaldo se une con lo que hay: nunca borra. Notas: la versión más reciente. Diario: lo de aquí manda y
// solo se añaden los días que faltan (ninguno futuro).
export function importNotes(current, incoming, today) {
  const journal = Object.fromEntries(Object.entries(incoming.journal).filter(([k]) => k <= today))
  return validateNotes({ notes: Object.values(mergeById(byId(current), byId(incoming), {}, at, (x, y, id) => [[id, older(x, y) ? y : x]])), journal: { ...journal, ...current.journal } })
}
