import { useMemo, useRef } from 'react'
import { toKey } from './dates.js'
import { createDebt, editDebt, importDebts, paymentExpense, paymentPreview, removeDebt, reopenDebt, settleDebt, validateDebts } from './debts.js'
import { needsBaseCurrency } from './fx.js'
import { uid } from './habits.js'
import { validateInvestments } from './investments.js'
import { DEBTS_KEY, INVESTMENTS_KEY, readSection, useSection } from './section.js'
import { tr } from './i18n.js'

const saved = () => readSection(DEBTS_KEY, validateDebts).value
const failed = (error) => ({ ok: false, error })

// Acciones de Deudas, sin React. fin(): { finance, saveExpense } de useFinance · read(): lo guardado · update(fn) -> { ok, error? }.
export function createDebtActions({ fin, read, update, investments, today = () => toKey(new Date()), newId = uid }) {
  const env = () => ({ finance: fin().finance, investments: investments(), today: today() })
  return {
    // draft: ver debtError. -> { ok, id?, error?, need? }
    create: (draft) => {
      if (needsBaseCurrency(fin().finance)) return { ok: false, need: 'currency', error: tr('Primero elige tu moneda principal.') }
      const id = newId()
      const r = update((s) => createDebt(s, draft, { ...env(), id }))
      return r.ok ? { ok: true, id } : failed(r.error)
    },
    edit: (id, patch) => update((s) => editDebt(s, id, patch, env())),
    // Registrar un abono = guardar un gasto vinculado. Todo lo demás se deduce de él. { amount (en la moneda de la deuda), date, rate? }
    pay: (id, input) => {
      const d = read().items.find((x) => x.id === id)
      if (!d) return failed(tr('Esa deuda ya no existe.'))
      const { error } = paymentPreview(d, input, read(), fin().finance, today())
      return error ? failed(error) : fin().saveExpense(paymentExpense(d, input, fin().finance))
    },
    settle: (id) => update((s) => settleDebt(s, id, env())),
    reopen: (id) => update((s) => reopenDebt(s, id)),
    remove: (id) => update((s) => removeDebt(s, id)), // sus abonos se quedan en Finanzas
    merge: (incoming) => update((s) => importDebts(s, validateDebts(incoming))), // respaldo
  }
}

// Deudas. fin: useFinance(). Lo que se pinta sale de debtStatus() (debts.js) con fin.finance completa.
export function useDebts(fin) {
  const [debts, update, status] = useSection(DEBTS_KEY, validateDebts)
  const live = useRef(fin)
  live.current = fin
  const actions = useMemo(() => createDebtActions({ fin: () => live.current, read: saved, update, investments: () => readSection(INVESTMENTS_KEY, validateInvestments).value }), [update])
  return { debts, ...actions, storageError: status.error, dismissStorageError: status.dismiss }
}
