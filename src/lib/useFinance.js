import { useCallback, useEffect, useRef, useState } from 'react'
import { uid } from './habits.js'
import { defaultFinance, validateFinance } from './finance.js'
import { isValidSplit, normalizeSplit } from './budgetSplit.js'
import { editRule, processRecurring } from './recurrence.js'
import { toKey } from './dates.js'
import { useToday } from './useToday.js'
import { markSuspect } from './cloud/suspect.js'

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
      markSuspect()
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
  const todayKey = toKey(useToday())
  const todayRef = useRef(todayKey)
  todayRef.current = todayKey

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
        const incoming = validateFinance(JSON.parse(e.newValue))
        const next = processRecurring(incoming, todayRef.current)
        // Solo se omite la escritura si no hubo que registrar nada nuevo.
        skipWrite.current = next === incoming
        setState(next)
      } catch {}
    }
    const onReload = () => {
      const incoming = readStorage().state
      const next = processRecurring(incoming, todayRef.current)
      skipWrite.current = next === incoming
      setState(next)
    }
    window.addEventListener('storage', onStorage)
    window.addEventListener('atomdip:reload', onReload)
    return () => {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('atomdip:reload', onReload)
    }
  }, [])

  // Movimientos recurrentes: al abrir, al volver a la pestaña, al pasar la medianoche (useToday)
  // y cada vez que cambian las reglas. processRecurring es idempotente y devuelve el mismo
  // objeto si no hay nada pendiente, así que no provoca renders ni escrituras de más.
  useEffect(() => {
    setState((s) => processRecurring(s, todayKey))
  }, [todayKey, state.fixedIncomes, state.fixedExpenses])

  const update = useCallback((patch) => setState((s) => ({ ...s, ...patch })), [])

  const setPeriodType = useCallback((period) => update({ period }), [update])

  const setCurrency = useCallback((currency) => update({ currency }), [update])

  // Porcentajes del método: solo se guardan si son enteros que suman 100.
  const setBudgetSplit = useCallback((split) => { if (isValidSplit(split)) update({ budgetSplit: normalizeSplit(split) }) }, [update])

  // Reglas recurrentes ('fixedIncomes' | 'fixedExpenses'): crear/editar y activar/pausar.
  // Editar solo afecta a los próximos movimientos (editRule).
  const saveRule = useCallback((list, rule) => {
    const today = toKey(new Date())
    setState((s) => {
      const prev = rule.id && s[list].find((r) => r.id === rule.id)
      if (prev) return { ...s, [list]: s[list].map((r) => (r.id === rule.id ? editRule(r, rule, today) : r)) }
      return { ...s, [list]: [...s[list], { active: true, ...rule, id: uid(), lastProcessed: '', createdAt: Date.now() }] }
    })
  }, [])
  const setRuleActive = useCallback((list, id, active) => {
    const today = toKey(new Date())
    setState((s) => ({ ...s, [list]: s[list].map((r) => (r.id === id ? editRule(r, { active }, today) : r)) }))
  }, [])

  const saveFixedIncome = useCallback((rule) => saveRule('fixedIncomes', rule), [saveRule])
  const setFixedIncomeActive = useCallback((id, active) => setRuleActive('fixedIncomes', id, active), [setRuleActive])
  const saveFixedExpense = useCallback((rule) => saveRule('fixedExpenses', rule), [saveRule])
  const setFixedExpenseActive = useCallback((id, active) => setRuleActive('fixedExpenses', id, active), [setRuleActive])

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
  const saveIncomeMovement = useCallback((x) => saveIn('incomes', x), [saveIn])
  const deleteIncomeMovement = useCallback((id) => removeIn('incomes', id), [removeIn])
  // Eliminar una regla conserva los movimientos que ya generó.
  const deleteFixedExpense = useCallback((id) => removeIn('fixedExpenses', id), [removeIn])
  const deleteFixedIncome = useCallback((id) => removeIn('fixedIncomes', id), [removeIn])
  const saveCategory = useCallback((c) => saveIn('categories', c), [saveIn])

  // Elimina una categoría. Si tiene gastos o gastos fijos, se mueven a `reassignTo` (obligatorio
  // en ese caso). Nunca deja gastos huérfanos ni elimina la última categoría.
  const deleteCategory = useCallback((id, reassignTo) => {
    setState((s) => {
      if (s.categories.length <= 1) return s
      const used = s.expenses.some((e) => e.categoryId === id) || s.fixedExpenses.some((r) => r.categoryId === id)
      const target = s.categories.find((c) => c.id === reassignTo && c.id !== id)
      if (used && !target) return s
      const move = (x) => (x.categoryId === id ? { ...x, categoryId: target.id } : x)
      return {
        ...s,
        categories: s.categories.filter((c) => c.id !== id),
        expenses: used ? s.expenses.map(move) : s.expenses,
        fixedExpenses: used ? s.fixedExpenses.map(move) : s.fixedExpenses,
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
    today: todayKey,
    setCurrency,
    setBudgetSplit,
    saveFixedIncome,
    setFixedIncomeActive,
    deleteFixedIncome,
    setPeriodType,
    saveFixedExpense,
    setFixedExpenseActive,
    deleteFixedExpense,
    saveIncomeMovement,
    deleteIncomeMovement,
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
