import { useMemo } from 'react'
import { toKey } from './dates.js'
import { createGoal, editGoal, importGoals, removeGoal, reopenGoal, settleGoal, validateGoals } from './goals.js'
import { GOALS_KEY, useSection } from './section.js'

const today = () => toKey(new Date())

// Metas. Cada acción devuelve { ok, error? }. Título, monto y fecha límite solo se corrigen el día en que se creó (edit).
// `goals` es lo guardado; las de ahorro ya resueltas con Finanzas están en useStats().goals (lo que se debe pintar).
export function useGoals() {
  const [goals, update, status] = useSection(GOALS_KEY, validateGoals)
  const actions = useMemo(() => ({
    // draft: ver goalError. -> { ok, id?, error? }
    create: (draft, habits = []) => {
      let id
      const r = update((s) => { const next = createGoal(s, draft, { habits, today: today() }); id = next.items.find((g) => !s.items.some((x) => x.id === g.id))?.id; return next })
      return r.ok ? { ...r, id } : r
    },
    edit: (id, next, finance) => update((s) => editGoal(s, id, next, { finance, today: today() })),
    complete: (id) => update((s) => settleGoal(s, id, 'done', today())),
    abandon: (id) => update((s) => settleGoal(s, id, 'dropped', today())),
    reopen: (id) => update((s) => reopenGoal(s, id, today())),
    remove: (id) => update((s) => removeGoal(s, id, today())),
    merge: (incoming) => update((s) => importGoals(s, validateGoals(incoming))), // respaldo
  }), [update])
  return { goals, ...actions, storageError: status.error, dismissStorageError: status.dismiss }
}
