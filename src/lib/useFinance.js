import { useCallback, useEffect, useRef, useState } from 'react'
import { uid } from './habits.js'
import { defaultFinance, validateFinance } from './finance.js'

// Clave independiente de la de hábitos ('atomdip:v1'): un problema aquí no afecta a los hábitos.
export const FINANCE_KEY = 'atomdip:finance:v1'

function readStorage() {
  let raw = null
  try {
    raw = localStorage.getItem(FINANCE_KEY)
  } catch {
    return { state: defaultFinance(), error: 'No se puede acceder al almacenamiento del navegador. Los cambios de finanzas no se guardarán.' }
  }
  if (raw) {
    try {
      return { state: validateFinance(JSON.parse(raw)), error: null }
    } catch {
      try { localStorage.setItem(`${FINANCE_KEY}:corrupt-${Date.now()}`, raw) } catch {}
      return { state: defaultFinance(), error: 'Los datos de finanzas estaban dañados; se guardó una copia y se empezó de cero.' }
    }
  }
  return { state: defaultFinance(), error: null }
}

export function useFinance() {
  const initial = useRef(null)
  if (!initial.current) initial.current = readStorage()
  const [state, setState] = useState(initial.current.state)
  const [storageError, setStorageError] = useState(initial.current.error)
  const skipWrite = useRef(false)

  useEffect(() => {
    if (skipWrite.current) { skipWrite.current = false; return }
    try {
      localStorage.setItem(FINANCE_KEY, JSON.stringify(state))
    } catch (e) {
      const full = e && (e.name === 'QuotaExceededError' || e.code === 22)
      setStorageError(full ? 'El almacenamiento del navegador está lleno; los últimos cambios de finanzas no se guardaron.' : 'No se pudieron guardar los cambios de finanzas en este navegador.')
    }
  }, [state])

  // Sincroniza entre pestañas abiertas de la app.
  useEffect(() => {
    const onStorage = (e) => {
      if (e.key !== FINANCE_KEY || !e.newValue) return
      try {
        const next = validateFinance(JSON.parse(e.newValue))
        skipWrite.current = true
        setState(next)
      } catch {}
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  const update = useCallback((patch) => setState((s) => ({ ...s, ...patch })), [])

  const setIncome = useCallback((incomeMonthly) => update({ incomeMonthly }), [update])
  const setCurrency = useCallback((currency) => update({ currency }), [update])
  const setPeriodType = useCallback((period) => update({ period }), [update])

  // Guarda (crea o edita) un elemento de una lista: 'expenses' | 'extras' | 'categories'.
  const saveIn = useCallback((list, item) => {
    setState((s) => {
      if (item.id && s[list].some((x) => x.id === item.id)) {
        return { ...s, [list]: s[list].map((x) => (x.id === item.id ? { ...x, ...item } : x)) }
      }
      return { ...s, [list]: [...s[list], { ...item, id: uid(), createdAt: Date.now() }] }
    })
  }, [])
  const removeIn = useCallback((list, id) => setState((s) => ({ ...s, [list]: s[list].filter((x) => x.id !== id) })), [])

  const saveExpense = useCallback((x) => saveIn('expenses', x), [saveIn])
  const deleteExpense = useCallback((id) => removeIn('expenses', id), [removeIn])
  const saveExtra = useCallback((x) => saveIn('extras', x), [saveIn])
  const deleteExtra = useCallback((id) => removeIn('extras', id), [removeIn])
  const saveCategory = useCallback((c) => saveIn('categories', c), [saveIn])

  // Elimina una categoría. Si tiene gastos, se mueven a `reassignTo` (obligatorio en ese caso).
  // Nunca deja gastos huérfanos ni elimina la última categoría.
  const deleteCategory = useCallback((id, reassignTo) => {
    setState((s) => {
      if (s.categories.length <= 1) return s
      const hasExpenses = s.expenses.some((e) => e.categoryId === id)
      const target = s.categories.find((c) => c.id === reassignTo && c.id !== id)
      if (hasExpenses && !target) return s
      return {
        ...s,
        categories: s.categories.filter((c) => c.id !== id),
        expenses: hasExpenses ? s.expenses.map((e) => (e.categoryId === id ? { ...e, categoryId: target.id } : e)) : s.expenses,
      }
    })
  }, [])

  const replaceFinance = useCallback((data) => {
    setStorageError(null)
    setState(validateFinance(data))
  }, [])

  const dismissStorageError = useCallback(() => setStorageError(null), [])

  return {
    finance: state,
    setIncome,
    setCurrency,
    setPeriodType,
    saveExpense,
    deleteExpense,
    saveExtra,
    deleteExtra,
    saveCategory,
    deleteCategory,
    replaceFinance,
    storageError,
    dismissStorageError,
  }
}
