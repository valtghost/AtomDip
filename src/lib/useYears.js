import { useMemo } from 'react'
import { toKey } from './dates.js'
import { useToday } from './useToday.js'
import { YEARS_KEY, useSection } from './section.js'
import { createArchive } from './yearArchive.js'
import { markSeen, mergeYears, setYearOpen, validateYears, yearPrompt } from './years.js'

// Año archivado, avisos del cambio de año y resúmenes de los años borrados.
//  archive: createArchive (qué fechas se ocultan) · prompt: yearPrompt (abrir el resumen, avisos) o null
//  Cada acción devuelve { ok, error? }.
export function useYears({ habits, completions, slips, finance, stats }) {
  const today = toKey(useToday())
  const [years, update, status] = useSection(YEARS_KEY, validateYears)
  const archive = useMemo(() => createArchive({ stats, years, today }), [stats, years, today])
  const prompt = useMemo(() => yearPrompt({ habits: { habits, completions, slips }, finance, stats, years }, today), [habits, completions, slips, finance, stats, years, today])
  const actions = useMemo(() => ({
    seen: (year, what) => update((y) => markSeen(y, year, what, toKey(new Date()))), // 'summary' | 'saved' | 'archived'
    setOpen: (year, on) => update((y) => setYearOpen(y, year, on, toKey(new Date()))),
    merge: (incoming) => update((y) => mergeYears(y, validateYears(incoming))), // respaldo
  }), [update])
  return { years, archive, prompt, ...actions, storageError: status.error, dismissStorageError: status.dismiss }
}
