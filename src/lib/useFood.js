import { useMemo } from 'react'
import { toKey } from './dates.js'
import { addItems, mergeFood, removeItem, saveItem, setBase, validateFood } from './food.js'
import { FOOD_KEY, useSection } from './section.js'

const today = () => toKey(new Date())

// Alimentación. Cada acción devuelve { ok, error? }. Solo se escribe en el día de hoy (food.js).
export function useFood() {
  const [food, update, status] = useSection(FOOD_KEY, validateFood)
  const actions = useMemo(() => ({
    setBase: (draft) => update((s) => setBase(s, draft, today())),
    saveItem: (key, draft) => update((s) => saveItem(s, key, draft, today())),
    addItems: (key, drafts) => update((s) => addItems(s, key, drafts, today())),
    removeItem: (key, id) => update((s) => removeItem(s, key, id, today())),
    merge: (incoming) => update((s) => mergeFood(s, validateFood(incoming))), // respaldo
  }), [update])
  return { food, ...actions, storageError: status.error, dismissStorageError: status.dismiss }
}
