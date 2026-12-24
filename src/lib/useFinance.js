import { useCallback, useEffect, useRef, useState } from 'react'
import { uid } from './habits.js'
import { dateError, defaultFinance, isValidCurrency, validateFinance } from './finance.js'
import { currencyChange, fxError, settleMoney } from './fx.js'
import { isValidSplit, normalizeSplit } from './budgetSplit.js'
import { editRule, processRecurring } from './recurrence.js'
import { toKey } from './dates.js'
import { useToday } from './useToday.js'
import { FINANCE_KEY, LEGACY_KEY, loadFinance, saveFinance } from './financeStorage.js'
import { saveTagged } from './tags.js'
import { markSuspect } from './cloud/suspect.js'

// Clave independiente de la de hábitos ('atomdip:v1'): un problema aquí no afecta a los hábitos.
function readStorage() {
  try {
    localStorage.getItem(FINANCE_KEY)
  } catch {
    return { state: defaultFinance(), error: 'No se puede acceder al almacenamiento del navegador. Los cambios de finanzas no se guardarán.' }
  }
  try {
    return { state: loadFinance() || defaultFinance(), error: null }
  } catch {
    markSuspect()
    // Si lo dañado es la clave antigua, no hace falta copiarla: no se sobrescribe.
    const raw = localStorage.getItem(FINANCE_KEY)
    try { if (raw) localStorage.setItem(`${FINANCE_KEY}:corrupt-${Date.now()}`, raw) } catch {}
    return { state: defaultFinance(), error: 'Los datos de finanzas estaban dañados; se guardó una copia y se empezó de cero.' }
  }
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
      saveFinance(state)
    } catch (e) {
      const full = e && (e.name === 'QuotaExceededError' || e.code === 22)
      setStorageError(full ? 'El almacenamiento del navegador está lleno; los últimos cambios de finanzas no se guardaron.' : 'No se pudieron guardar los cambios de finanzas en este navegador.')
    }
  }, [state])

  // Sincroniza entre pestañas abiertas de la app.
  useEffect(() => {
    const onStorage = (e) => {
      if (e.key === LEGACY_KEY && e.newValue) return onReload() // una pestaña con la versión anterior registró algo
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

  const live = useRef(state)
  live.current = state

  // Moneda principal. Nunca convierte (ver currencyChange en fx.js). relabel: el usuario confirmó que sus montos ya
  // estaban en esa moneda. -> { ok, error?, need?: 'relabel' }
  const setCurrency = useCallback((currency, { relabel = false } = {}) => {
    if (!isValidCurrency(currency)) return { ok: false, error: 'Elige una moneda válida.' }
    const kind = currencyChange(live.current, currency)
    if (kind === 'blocked') return { ok: false, error: 'No se puede cambiar: hay operaciones con tipo de cambio, o un año archivado, en tu moneda actual.' }
    if (kind === 'relabel' && !relabel) return { ok: false, need: 'relabel', error: `Ya tienes montos en ${live.current.currency}. Cambiarla no convierte nada: solo sirve si en realidad ya estaban en ${currency}.` }
    update({ currency })
    return { ok: true }
  }, [update])

  // Porcentajes del método: solo se guardan si son enteros que suman 100.
  const setBudgetSplit = useCallback((split) => { if (isValidSplit(split)) update({ budgetSplit: normalizeSplit(split) }) }, [update])

  // Reglas recurrentes ('fixedIncomes' | 'fixedExpenses'): crear/editar y activar/pausar.
  // Editar solo afecta a los próximos movimientos (editRule). En otra moneda: `fx: { amount, currency, rate }` en vez de
  // `amount` (fx: null la devuelve a la principal). -> { ok, error? }
  const saveRule = useCallback((list, rule) => {
    const today = toKey(new Date())
    const id = uid()
    const error = rule.fx && fxError(rule.fx, live.current.currency)
    if (error) return { ok: false, error }
    setState((s) => {
      const prev = rule.id && s[list].find((r) => r.id === rule.id)
      const next = settleMoney(rule, prev)
      const apply = (st, item) => (prev
        ? { ...st, [list]: st[list].map((r) => (r.id === item.id ? editRule(r, item, today) : r)) }
        : { ...st, [list]: [...st[list], { active: true, ...item, id, lastProcessed: '', createdAt: Date.now() }] })
      return list === 'fixedExpenses' ? saveTagged(s, next, prev, apply) : apply(s, next)
    })
    return { ok: true }
  }, [])
  const setRuleActive = useCallback((list, id, active) => {
    const today = toKey(new Date())
    setState((s) => ({ ...s, [list]: s[list].map((r) => (r.id === id ? editRule(r, { active }, today) : r)) }))
  }, [])

  const saveFixedIncome = useCallback((rule) => saveRule('fixedIncomes', rule), [saveRule])
  const setFixedIncomeActive = useCallback((id, active) => setRuleActive('fixedIncomes', id, active), [setRuleActive])
  const saveFixedExpense = useCallback((rule) => saveRule('fixedExpenses', rule), [saveRule])
  const setFixedExpenseActive = useCallback((id, active) => setRuleActive('fixedExpenses', id, active), [setRuleActive])

  // Guarda (crea o edita) un elemento de una lista: 'expenses' | 'extras' | 'incomes'. `fx`, como en saveRule. -> { ok, error? }
  const saveIn = useCallback((list, item) => {
    const id = uid()
    const error = (item.fx && fxError(item.fx, live.current.currency)) || (item.date && dateError(live.current, item.date))
    if (error) return { ok: false, error }
    setState((s) => {
      const prev = item.id && s[list].find((x) => x.id === item.id)
      const next = settleMoney(item, prev)
      const apply = (st, it) => (prev
        ? { ...st, [list]: st[list].map((x) => (x.id === it.id ? { ...x, ...it } : x)) }
        : { ...st, [list]: [...st[list], { ...it, id, createdAt: Date.now() }] })
      return list === 'expenses' ? saveTagged(s, next, prev, apply) : apply(s, next)
    })
    return { ok: true }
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
    replaceFinance,
    storageError,
    dismissStorageError,
  }
}
