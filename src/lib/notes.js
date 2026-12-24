// Notas y mini diario (lógica pura). Clave propia de localStorage; con sesión, se copian en la cuenta.
//
// NO ESTÁN CIFRADAS: cualquiera con acceso a este navegador las lee y, con sesión, también quien administra la base de
// datos. Por eso la app no las llama «bóveda segura» y lo dice donde se escriben (PRIVACY). Cifrarlas exigiría otra
// contraseña que, olvidada, las perdería para siempre.
// Nunca van a Dipas ni a ningún proveedor de IA: nada en lib/dipas importa este archivo (tests/notes.test.js).
//
// DIARIO. Una entrada por día y solo se escribe la de hoy; las pasadas son de solo lectura, como todo lo que ya pasó.
//
// TAMAÑO. Con todo lleno (800 KB) quedan más de 2 MB para el resto de la fila de la nube (3 MB, ver cloud/document.js),
// también si se unen dos dispositivos llenos.
import { isValidKey } from './dates.js'
import { bytesOf } from './digest.js'
import { uid } from './habits.js'
import { mergeById, stampsOf } from './merge.js'

export const PRIVACY = 'No están cifradas: se guardan en este navegador y, si inicias sesión, también en tu cuenta, donde quien administra AtomDip podría leerlas. No escribas aquí contraseñas, PIN ni números de tarjeta. Dipas y los proveedores de IA no las reciben.'
export const MAX_NOTE_TITLE = 120
export const MAX_NOTE = 10_000 // caracteres
export const MAX_NOTES = 300
export const MAX_ENTRY = 4_000
export const NOTES_BYTES = 300_000
export const JOURNAL_BYTES = 500_000
const HARD = 3 // al unir versiones, un texto puede pasar de su límite: se admite hasta el triple, sin recortar
const NOTE_ID = /^[\w-]{1,80}(?:~[a-z0-9]{1,12})?$/
const JOIN = '\n\n— Desde otro dispositivo —\n\n'

export const defaultNotes = () => ({ notes: [], journal: {} })

const time = (n) => (Number.isSafeInteger(n) && n > 0 ? n : 0)
const text = (s, max) => (typeof s === 'string' ? s.slice(0, max) : '')

function validateNote(n) {
  if (!n || typeof n !== 'object' || typeof n.id !== 'string' || !NOTE_ID.test(n.id)) return null
  const title = text(n.title, MAX_NOTE_TITLE).trim()
  const body = text(n.body, MAX_NOTE * HARD)
  return title || body.trim() ? { id: n.id, title, body, ...(n.pinned === true ? { pinned: true } : {}), createdAt: time(n.createdAt), at: time(n.at) } : null
}
const mood = (m) => (Number.isInteger(m) && m >= 1 && m <= 5 ? { mood: m } : {})

// { notes: [{ id, title, body, pinned?, createdAt, at }], journal: { 'YYYY-MM-DD': { text, mood? (1-5), at } } }
export function validateNotes(raw) {
  if (raw === undefined || raw === null) return defaultNotes()
  const obj = (x) => x == null || (typeof x === 'object' && !Array.isArray(x))
  if (typeof raw !== 'object' || Array.isArray(raw) || (raw.notes != null && !Array.isArray(raw.notes)) || !obj(raw.journal)) throw new Error('Las notas no tienen un formato válido.')
  const by = new Map()
  for (const x of raw.notes || []) { const n = validateNote(x); if (n && !by.has(n.id)) by.set(n.id, n) }
  const days = Object.keys(raw.journal || {}).sort().map((k) => {
    const e = raw.journal[k]
    const t = text(e?.text, MAX_ENTRY * HARD)
    return isValidKey(k) && t.trim() ? [k, { text: t, ...mood(e.mood), at: time(e.at) }] : null
  }).filter(Boolean)
  return { notes: [...by.values()].sort((a, b) => (a.id < b.id ? -1 : 1)), journal: Object.fromEntries(days) }
}

// Fijadas primero y luego las editadas más recientemente.
export const sortedNotes = (state) => [...state.notes].sort((a, b) => !!b.pinned - !!a.pinned || b.at - a.at)
// 0 a 1: cuánto del espacio está usado.
export const usage = (state) => ({ notes: bytesOf(state.notes) / NOTES_BYTES, journal: bytesOf(state.journal) / JOURNAL_BYTES })

// ---------- Cambios (lanzan Error legible) ----------

// { id?, title, body, pinned } · sin id, crea.
export function saveNote(state, { id, title, body, pinned }, now = Date.now()) {
  const prev = id ? state.notes.find((n) => n.id === id) : null
  if (id && !prev) throw new Error('Esa nota ya no existe.')
  const clean = { title: String(title ?? prev?.title ?? '').replace(/\s+/g, ' ').trim(), body: String(body ?? prev?.body ?? '') }
  if (!clean.title && !clean.body.trim()) throw new Error('La nota está vacía.')
  if (clean.title.length > MAX_NOTE_TITLE) throw new Error(`El título no puede pasar de ${MAX_NOTE_TITLE} caracteres.`)
  if (clean.body.length > Math.max(MAX_NOTE, prev?.body.length || 0)) throw new Error(`Una nota no puede pasar de ${MAX_NOTE.toLocaleString('es')} caracteres.`)
  if (!prev && state.notes.length >= MAX_NOTES) throw new Error(`Llegaste a ${MAX_NOTES} notas. Elimina alguna para crear otra.`)
  const next = validateNote({ id: prev?.id || uid().replace(/[^\w-]/g, ''), ...clean, pinned: pinned ?? prev?.pinned, createdAt: prev?.createdAt ?? now, at: Math.max(now, (prev?.at || 0) + 1) })
  const notes = prev ? state.notes.map((n) => (n.id === id ? next : n)) : [...state.notes, next]
  if (bytesOf(notes) > Math.max(NOTES_BYTES, bytesOf(state.notes))) throw new Error('No queda espacio para más notas. Acorta o elimina alguna.')
  return { ...state, notes }
}
export const deleteNote = (state, id) => ({ ...state, notes: state.notes.filter((n) => n.id !== id) })

// Escribe la entrada de `key`, SOLO si es hoy. Vacía: la quita.
export function saveEntry(state, key, { text: raw = '', mood: m }, today, now = Date.now()) {
  if (key !== today) throw new Error('El diario solo se escribe hoy: las entradas pasadas son de solo lectura.')
  const prev = state.journal[key]
  const t = String(raw)
  if (t.length > Math.max(MAX_ENTRY, prev?.text.length || 0)) throw new Error(`La entrada no puede pasar de ${MAX_ENTRY.toLocaleString('es')} caracteres.`)
  const { [key]: _old, ...rest } = state.journal
  if (!t.trim()) return { ...state, journal: rest }
  const journal = { ...rest, [key]: { text: t, ...mood(m), at: Math.max(now, (prev?.at || 0) + 1) } }
  if (bytesOf(journal) > Math.max(JOURNAL_BYTES, bytesOf(state.journal))) throw new Error('No queda espacio en el diario. Descarga un respaldo; las entradas pasadas no se borran.')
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
  if (old.title === last.title && old.body === last.body) return [[id, last]]
  const copy = `${id.split('~')[0]}~${old.at.toString(36)}`
  return [[id, last], [copy, { ...old, id: copy, title: `${old.title.slice(0, MAX_NOTE_TITLE - 14)} (otra versión)`.trim() }]]
}
function bothEntries(x, y, key) {
  const [old, last] = older(x, y) ? [x, y] : [y, x]
  const joined = last.text.includes(old.text) ? last.text : old.text.includes(last.text) ? old.text : `${old.text}${JOIN}${last.text}`
  return [[key, { ...last, text: joined, at: last.at + 1 }]]
}
export const mergeNotes = (a, b, base = {}) => validateNotes({ notes: Object.values(mergeById(byId(a), byId(b), base.notes, at, bothNotes)), journal: mergeById(a.journal, b.journal, base.journal, at, bothEntries) })

// Al importar un respaldo se une con lo que hay: nunca borra. Notas: la versión más reciente. Diario: lo de aquí manda y
// solo se añaden los días que faltan (ninguno futuro).
export function importNotes(current, incoming, today) {
  const journal = Object.fromEntries(Object.entries(incoming.journal).filter(([k]) => k <= today))
  return validateNotes({ notes: Object.values(mergeById(byId(current), byId(incoming), {}, at, (x, y, id) => [[id, older(x, y) ? y : x]])), journal: { ...journal, ...current.journal } })
}
