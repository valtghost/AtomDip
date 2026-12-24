import { useMemo } from 'react'
import { toKey } from './dates.js'
import { deleteNote, importNotes, saveEntry, saveNote, validateNotes } from './notes.js'
import { NOTES_KEY, useSection } from './section.js'

const today = () => toKey(new Date())

// Notas y diario. Cada acción devuelve { ok, error? }. A useDipas solo se le pasa recentDiary(notes, hoy), nunca `notes`.
export function useNotes() {
  const [notes, update, status] = useSection(NOTES_KEY, validateNotes)
  const actions = useMemo(() => ({
    saveNote: (note) => update((s) => saveNote(s, note)),
    deleteNote: (id) => update((s) => deleteNote(s, id)),
    saveEntry: (key, entry) => update((s) => saveEntry(s, key, entry, today())),
    merge: (incoming) => update((s) => importNotes(s, validateNotes(incoming), today())), // respaldo
  }), [update])
  return { notes, ...actions, storageError: status.error, dismissStorageError: status.dismiss }
}
