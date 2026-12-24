import { useMemo } from 'react'
import { toKey } from './dates.js'
import { createGoal, importGoals, removeGoal, reopenGoal, settleGoal, validateGoals } from './goals.js'
import { GOALS_KEY, useSection } from './section.js'

const today = () => toKey(new Date())

// Metas. Cada acción devuelve { ok, error? }. No hay forma de cambiar la fecha límite, el título ni los vínculos.
// `goals` es lo guardado; las de ahorro ya resueltas con Finanzas están en useStats().goals (lo que se debe pintar).
export function useGoals() {
  const [goals, update, status] = useSection(GOALS_KEY, validateGoals)
  const actions = useMemo(() => ({
    create: (draft, habits) => update((s) => createGoal(s, draft, { habits, today: today() })), // draft: ver goalError
    complete: (id) => update((s) => settleGoal(s, id, 'done', today())),
    abandon: (id) => update((s) => settleGoal(s, id, 'dropped', today())),
    reopen: (id) => update((s) => reopenGoal(s, id, today())),
    remove: (id) => update((s) => removeGoal(s, id, today())),
    merge: (incoming) => update((s) => importGoals(s, validateGoals(incoming))), // respaldo
  }), [update])
  return { goals, ...actions, storageError: status.error, dismissStorageError: status.dismiss }
}
