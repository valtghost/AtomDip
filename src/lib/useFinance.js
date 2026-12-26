import { useCallback, useEffect, useRef, useState } from 'react'
import { uid } from './habits.js'
import { dateError, defaultFinance, isValidCurrency, validateFinance } from './finance.js'
import { currencyChange, fxError, isRate, needsBaseCurrency, settleMoney } from './fx.js'
import { isValidSplit, normalizeSplit } from './budgetSplit.js'
import { editRule, processRecurring } from './recurrence.js'
import { toKey } from './dates.js'
import { useToday } from './useToday.js'
import { linkError } from './investments.js'
import { paymentError } from './debts.js'
import { FINANCE_KEY, LEGACY_KEY, loadFinance, saveFinance } from './financeStorage.js'
import { saveTagged } from './tags.js'
import { savingLink, validatePyramid } from './marks.js'
import { markSuspect } from './cloud/suspect.js'
import { tr } from './i18n.js'

// Clave independiente de la de hábitos ('atomdip:v1'): un problema aquí no afecta a los hábitos.
function readStorage() {
  try {
    localStorage.getItem(FINANCE_KEY)
  } catch {
    return { state: defaultFinance(), error: tr('No se puede acceder al almacenamiento del navegador. Los cambios de finanzas no se guardarán.') }
  }
  try {
    return { state: loadFinance() || defaultFinance(), error: null }
  } catch {
    markSuspect()
    // Si lo dañado es la clave antigua, no hace falta copiarla: no se sobrescribe.
    const raw = localStorage.getItem(FINANCE_KEY)
    try { if (raw) localStorage.setItem(`${FINANCE_KEY}:corrupt-${Date.now()}`, raw) } catch {}
    return { state: defaultFinance(), error: tr('Los datos de finanzas estaban dañados; se guardó una copia y se empezó de cero.') }
  }
}

const NO_CURRENCY = { ok: false, need: 'currency', get error() { return tr('Primero elige tu moneda principal.') } }
const lockedError = (year) => tr('El detalle de {year} está archivado y es de solo lectura. Para cambiarlo, reábrelo en Estadísticas › Año.', { year })

// Al cambiar de bloque, de subtipo o pasar a ser un abono, el vínculo que ya no corresponde se quita (marks.js).
const tidy = ({ subtype: _s, goalId: _g, fund: _f, investmentId: _i, ...x }, raw) => ({ ...x, ...savingLink(raw) })

// lockedYear: ref con (fecha) -> año archivado al que pertenece, o 0 (yearArchive.js). Lo archivado no se añade, no se
// edita y no se borra hasta reabrir el año; los cargos automáticos atrasados sí entran.
// investments: ref con las inversiones, para no falsear una terminada ni vincular un ingreso a una que no existe.
// debts: ref con las deudas, para que un abono nunca pase de lo que falta.
export function useFinance({ lockedYear, investments, debts } = {}) {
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
      setStorageError(full ? tr('El almacenamiento del navegador está lleno; los últimos cambios de finanzas no se guardaron.') : tr('No se pudieron guardar los cambios de finanzas en este navegador.'))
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
    if (!isValidCurrency(currency)) return { ok: false, error: tr('Elige una moneda válida.') }
    const kind = currencyChange(live.current, currency)
    if (kind !== 'same' && investments?.current?.items.length) return { ok: false, error: tr('No se puede cambiar: tus inversiones están registradas en tu moneda actual.') }
    if (kind !== 'same' && debts?.current?.items.length) return { ok: false, error: tr('No se puede cambiar: tus deudas están registradas con tu moneda actual.') }
    if (kind === 'same') { if (!live.current.currencySet) update({ currencySet: true }); return { ok: true } }
    if (kind === 'blocked') return { ok: false, error: tr('No se puede cambiar: hay operaciones con tipo de cambio, o un año borrado, en tu moneda actual.') }
    if (kind === 'relabel' && !relabel) return { ok: false, need: 'relabel', error: tr('Ya tienes montos en {currency}. Cambiarla no convierte nada: solo sirve si en realidad ya estaban en {currency2}.', { currency: live.current.currency, currency2: currency }) }
    update({ currency, currencySet: true, rates: undefined }) // los tipos de referencia eran hacia la anterior
    return { ok: true }
  }, [update, investments, debts])

  // Tipo de cambio de referencia: unidades de la moneda principal por 1 de `currency` (entero, ver parseRate). null: lo quita.
  // Solo rellena operaciones nuevas; las guardadas conservan el suyo. -> { ok, error? }
  const setReferenceRate = useCallback((currency, rate) => {
    if (!isValidCurrency(currency) || currency === live.current.currency) return { ok: false, error: tr('Elige otra moneda, distinta de la principal.') }
    if (rate !== null && !isRate(rate)) return { ok: false, error: tr('No se entiende ese tipo de cambio. Usa un solo separador decimal (ej. 3.75).') }
    setState((s) => {
      const { [currency]: _old, ...rates } = s.rates || {}
      if (rate !== null) rates[currency] = { rate, at: Date.now() }
      return { ...s, rates: Object.keys(rates).length ? rates : undefined }
    })
    return { ok: true }
  }, [])

  // Porcentajes del método: solo se guardan si son enteros que suman 100.
  const setBudgetSplit = useCallback((split) => { if (isValidSplit(split)) update({ budgetSplit: normalizeSplit(split) }) }, [update])

  // Ajustes de la pirámide (pyramid.js): { months } | { opening: { amount, date } } | { goalId } ('' la quita).
  const setPyramid = useCallback((patch) => setState((s) => ({ ...s, pyramid: validatePyramid({ ...s.pyramid, ...patch }) })), [])

  // Reglas recurrentes ('fixedIncomes' | 'fixedExpenses'): crear/editar y activar/pausar.
  // Editar solo afecta a los próximos movimientos (editRule). En otra moneda: `fx: { amount, currency, rate }` en vez de
  // `amount` (fx: null la devuelve a la principal). -> { ok, error? }
  const saveRule = useCallback((list, rule) => {
    const today = toKey(new Date())
    const id = uid()
    if (needsBaseCurrency(live.current)) return NO_CURRENCY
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

  // Guarda (crea o edita) un elemento de una lista: 'expenses' | 'extras' | 'incomes'. `fx`, como en saveRule. -> { ok, id?, error? }
  // Un ingreso extra puede llevar `investmentId` (retorno de esa inversión) y un gasto, `debtId` (abono a esa deuda); null lo desvincula.
  // Un gasto de Ahorro / Inversión, además, `subtype` y `goalId`, `fund` o `investmentId` (savingLink en marks.js); null los quita.
  // fixed: el id lo pone quien llama (compra o venta de una inversión): si ya existe se sustituye, nunca se duplica.
  const saveIn = useCallback((list, item, { fixed = false } = {}) => {
    const id = fixed ? item.id : uid()
    if (needsBaseCurrency(live.current)) return NO_CURRENCY
    const before = item.id && live.current[list].find((x) => x.id === item.id)
    const locked = [item.date, before?.date].map((d) => (d ? lockedYear?.current?.(d) || 0 : 0)).find(Boolean)
    const error = (item.fx && fxError(item.fx, live.current.currency)) || (item.date && dateError(live.current, item.date)) || (locked && lockedError(locked))
    if (error) return { ok: false, error }
    if (list === 'extras' && !fixed && investments?.current) {
      const link = linkError(before || null, { ...before, ...settleMoney(item, before) }, investments.current, toKey(new Date()))
      if (link) return { ok: false, error: link }
    }
    if (list === 'expenses' && !fixed && debts?.current) {
      const wrong = paymentError(before || null, { ...before, ...settleMoney(item, before) }, debts.current, live.current, toKey(new Date()))
      if (wrong) return { ok: false, error: wrong }
    }
    setState((s) => {
      const prev = item.id && s[list].find((x) => x.id === item.id)
      const next = settleMoney({ ...item, ...(item.investmentId === null ? { investmentId: undefined } : {}), ...(item.debtId === null ? { debtId: undefined } : {}) }, prev)
      const settled = (x) => (list === 'expenses' ? tidy(x, x) : x)
      const apply = (st, it) => (prev
        ? { ...st, [list]: st[list].map((x) => (x.id === it.id ? settled({ ...x, ...it }) : x)) }
        : { ...st, [list]: [...st[list], settled({ ...it, id, createdAt: Date.now() })] })
      return list === 'expenses' ? saveTagged(s, next, prev, apply) : apply(s, next)
    })
    return { ok: true, id: before ? before.id : id }
  }, [lockedYear, investments, debts])
  const removeIn = useCallback((list, id, { fixed = false } = {}) => {
    const x = live.current[list].find((i) => i.id === id)
    const locked = x?.date ? lockedYear?.current?.(x.date) || 0 : 0 // las reglas fijas no tienen fecha: siempre se pueden borrar
    const link = list === 'extras' && x && !fixed && investments?.current ? linkError(x, null, investments.current, '') : ''
    if (locked || link) return { ok: false, error: locked ? lockedError(locked) : link }
    setState((s) => ({ ...s, [list]: s[list].filter((i) => i.id !== id) }))
    return { ok: true }
  }, [lockedYear, investments])

  const saveExpense = useCallback((x) => saveIn('expenses', x), [saveIn])
  const deleteExpense = useCallback((id) => removeIn('expenses', id), [removeIn])
  const saveExtra = useCallback((x) => saveIn('extras', x), [saveIn])
  const deleteExtra = useCallback((id) => removeIn('extras', id), [removeIn])
  const saveIncomeMovement = useCallback((x) => saveIn('incomes', x), [saveIn])
  const deleteIncomeMovement = useCallback((id) => removeIn('incomes', id), [removeIn])
  // Compra ('expenses') o venta ('extras') de una inversión, con su id fijo. Solo para useInvestments.
  const saveLinked = useCallback((list, x) => saveIn(list, x, { fixed: true }), [saveIn])
  const removeLinked = useCallback((list, id) => removeIn(list, id, { fixed: true }), [removeIn])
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
    setReferenceRate,
    setBudgetSplit,
    setPyramid,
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
    saveLinked,
    removeLinked,
    replaceFinance,
    storageError,
    dismissStorageError,
  }
}
