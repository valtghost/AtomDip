// Bloc de notas flotante (components/notes/NotePad.jsx): qué se ve y los borradores sin guardar.
//
// Solo en este navegador, y sobrevive a una recarga: abierto sigue abierto hasta que se cierra a mano. Cada pulsación se guarda aquí en el acto, así
// que ni cambiar de pestaña ni recargar pierden texto. Un borrador no es una nota: no se sincroniza ni va en respaldos hasta pulsar Guardar.
//
//   { open, min, view, drafts, epoch? }
//   view: '' (lista) o la clave de lo que se edita · drafts: { [clave]: { title, body, at } }
//   clave: el id de una nota, 'new:' (nota nueva) o 'new:AAAA-MM-DD' (nueva, de ese día) · at: el `at` de la nota al empezar a editarla (0, nueva)
import { useSyncExternalStore } from 'react'
import { isValidKey } from './dates.js'
import { MAX_NOTE, MAX_NOTE_TITLE } from './notes.js'
import { createPref } from './pref.js'

export const PAD_KEY = 'atomdip:notepad:v1'
export const newKey = (day = '') => `new:${day}`
export const isNew = (key) => key.startsWith('new:')
export const dayOf = (key) => (isNew(key) ? key.slice(4) : '')
const validKey = (k) => (isNew(k) ? !dayOf(k) || isValidKey(dayOf(k)) : /^[\w~-]{1,95}$/.test(k))
const text = (s, max) => (typeof s === 'string' ? s.slice(0, max) : '')

export function cleanPad(x) {
  const drafts = {}
  for (const [k, d] of Object.entries(x?.drafts && typeof x.drafts === 'object' ? x.drafts : {})) {
    const [title, body] = [text(d?.title, MAX_NOTE_TITLE), text(d?.body, MAX_NOTE * 3)]
    if (validKey(k) && d && (!isNew(k) || title || body)) drafts[k] = { title, body, at: Number.isSafeInteger(d.at) && d.at > 0 ? d.at : 0 }
  }
  return {
    open: x?.open === true, min: x?.min === true, view: typeof x?.view === 'string' && validKey(x.view) ? x.view : '', drafts,
    ...(Number.isSafeInteger(x?.epoch) && x.epoch > 0 ? { epoch: x.epoch } : {}),
  }
}

export const padStore = createPref(PAD_KEY, cleanPad)
// App solo mira si está abierto: escribir en el bloc no vuelve a dibujar la app entera.
export const usePadOpen = () => useSyncExternalStore(padStore.subscribe, () => padStore.get().open, () => false)
export const usePadDrafts = () => useSyncExternalStore(padStore.subscribe, () => Object.keys(padStore.get().drafts).length > 0, () => false)

let asked = false // se abrió con un gesto (no al recargar): el foco entra en él
export const wasAsked = () => { const a = asked; asked = false; return a }
export function openPad(view) {
  asked = true
  return padStore.set({ open: true, min: false, ...(view === undefined ? {} : { view }) })
}

// ---------- Borradores (puro) ----------
const without = (drafts, key) => { const { [key]: _gone, ...rest } = drafts; return rest }

// Lo que muestra el editor: el borrador, la nota guardada o nada.
export const valueOf = (pad, notes, key) => pad.drafts[key] || (({ title = '', body = '', at = 0 }) => ({ title, body, at }))(notes.find((n) => n.id === key) || {})

// Al escribir. Volver a lo que ya estaba guardado deja de ser un borrador.
export function edit(pad, notes, key, patch) {
  const next = { ...valueOf(pad, notes, key), ...patch }
  const note = notes.find((n) => n.id === key)
  const same = note ? note.at === next.at && note.title === next.title && note.body === next.body : isNew(key) && !next.title && !next.body
  return { ...pad, drafts: same ? without(pad.drafts, key) : { ...pad.drafts, [key]: next } }
}
export const discard = (pad, key) => ({ ...pad, drafts: without(pad.drafts, key) })

// ¿La nota cambió o desapareció en otro sitio desde que se empezó el borrador? '' | 'changed' | 'gone'
export function clash(pad, notes, key) {
  const d = pad.drafts[key]
  if (!d || isNew(key)) return ''
  const note = notes.find((n) => n.id === key)
  return !note ? 'gone' : note.at === d.at ? '' : 'changed'
}

// Lo que se pasa a saveNote. Con choque se guarda como nota aparte: no se pierde ninguna de las dos versiones. El día solo si aún no cerró.
export function toSave(pad, notes, key, today) {
  const { title, body } = valueOf(pad, notes, key)
  const note = notes.find((n) => n.id === key)
  if (note && !clash(pad, notes, key)) return { id: key, title, body }
  const day = dayOf(key) || note?.day || ''
  return { title, body, ...(note?.tags ? { tags: note.tags } : {}), ...(day && day >= today ? { day } : {}) }
}

// Una nota borrada aquí se lleva su borrador: si no, volvería a salir.
export function dropDraft(id) {
  const pad = padStore.get()
  if (pad.drafts[id] || pad.view === id) padStore.set({ ...discard(pad, id), view: pad.view === id ? '' : pad.view })
}

// Tras «Empezar de 0» (local.js): si se borraron las notas, también los borradores. epoch: el último corte que ya se tuvo en cuenta.
export function resetPad(store, reset) {
  if (!reset?.n) return
  let pad
  try { pad = cleanPad(JSON.parse(store.getItem(PAD_KEY))) } catch { pad = cleanPad() }
  const erased = (reset.notes || 0) > (pad.epoch ?? reset.n - 1)
  store.setItem(PAD_KEY, JSON.stringify({ ...pad, ...(erased ? { view: '', drafts: {} } : {}), epoch: reset.n }))
}
