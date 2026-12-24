import { useMemo } from 'react'
import { toKey } from './dates.js'
import { createGoal, importGoals, removeGoal, reopenGoal, settleGoal, validateGoals } from './goals.js'
import { GOALS_KEY, useSection } from './section.js'

const today = () => toKey(new Date())

// Metas. Cada acción devuelve { ok, error? }. No hay forma de cambiar la fecha límite, los puntos ni el título.
export function useGoals() {
  const [goals, update, status] = useSection(GOALS_KEY, validateGoals)
  const actions = useMemo(() => ({
    create: (goal) => update((s) => createGoal(s, goal, today())),
    complete: (id) => update((s) => settleGoal(s, id, 'done', today())),
    abandon: (id) => update((s) => settleGoal(s, id, 'dropped', today())),
    reopen: (id) => update((s) => reopenGoal(s, id, today())),
    remove: (id) => update((s) => removeGoal(s, id, today())),
    merge: (incoming) => update((s) => importGoals(s, validateGoals(incoming))), // respaldo
  }), [update])
  return { goals, ...actions, storageError: status.error, dismissStorageError: status.dismiss }
}
