import { useMemo, useRef } from 'react'
import { toKey } from './dates.js'
import { convert, fxError, needsBaseCurrency } from './fx.js'
import { uid } from './habits.js'
import { closeError, closeInvestment, costOf, createInvestment, editInvestment, importInvestments, purchaseId, removeInvestment, reopenInvestment, setDisplay, setManualPrice, settlementId, validateInvestments } from './investments.js'
import { INVESTMENTS_KEY, readSection, useSection } from './section.js'
import { tr } from './i18n.js'

const saved = () => readSection(INVESTMENTS_KEY, validateInvestments).value
const failed = (error) => ({ ok: false, error })

// Acciones que tocan Finanzas e Inversiones a la vez, sin React. fin(): { finance, saveLinked, removeLinked } de useFinance ·
// read(): lo guardado · update(fn) -> { ok, error? }. Primero Finanzas, que es quien puede rechazar una fecha; si después
// Inversiones no se guarda, se deshace. Los ids fijos hacen que repetir una acción a medias no duplique dinero.
export function createInvestmentActions({ fin, read, update, today = () => toKey(new Date()), newId = uid }) {
  const env = () => ({ finance: fin().finance, today: today() })
  const get = (id) => read().items.find((x) => x.id === id)
  const attempt = (fn) => { try { return fn() } catch (e) { return failed(e.message) } }

  // La compra como gasto de Ahorro / Inversión, en la moneda en la que se hizo.
  const purchase = (inv, tag = '') => ({
    id: purchaseId(inv.id), date: inv.buyDate, description: tr('Compra: {name}', { name: inv.name }), block: 'savings', tag: tag.trim() || tr('Inversión'), subtype: 'investment', investmentId: inv.id, amount: costOf(inv),
    fx: inv.buyCurrency === inv.baseCurrency ? null : { amount: inv.costBasis, currency: inv.buyCurrency, rate: inv.fxRateAtBuy },
  })
  const expenseOf = (id) => fin().finance.expenses.find((x) => x.id === purchaseId(id))
  const saleOf = (id) => fin().finance.extras.find((x) => x.id === settlementId(id))
  const restore = (list, id, before) => { if (before) fin().saveLinked(list, { fx: null, ...before }); else fin().removeLinked(list, id) }

  return {
    // draft: ver investmentError. expense: registrar también la compra como gasto, con tag (o «Inversión»). id: el del formulario que la
    // crea; repetir la llamada con el mismo no crea ni descuenta otra vez. -> { ok, id?, error?, need? }
    create: (draft, { expense = false, id = newId(), tag } = {}) => attempt(() => {
      if (needsBaseCurrency(fin().finance)) return { ok: false, need: 'currency', error: tr('Primero elige tu moneda principal.') }
      if (get(id)) return { ok: true, id }
      const next = createInvestment(read(), draft, { ...env(), id })
      if (expense) { const r = fin().saveLinked('expenses', purchase(next.items.find((x) => x.id === id), tag)); if (!r.ok) return r }
      const r = update((s) => createInvestment(s, draft, { ...env(), id }))
      if (!r.ok && expense) fin().removeLinked('expenses', purchaseId(id))
      return r.ok ? { ok: true, id } : failed(r.error)
    }),
    // Si la compra se registró como gasto, el gasto se corrige con ella.
    edit: (id, patch) => attempt(() => {
      const next = editInvestment(read(), id, patch, env()).items.find((x) => x.id === id)
      const before = expenseOf(id)
      const now = before && purchase(next)
      const changed = before && (before.date !== now.date || before.amount !== now.amount || (before.fx?.rate || 0) !== (now.fx?.rate || 0) || (before.fx?.currency || '') !== (now.fx?.currency || ''))
      if (changed) { const r = fin().saveLinked('expenses', { id: now.id, date: now.date, amount: now.amount, fx: now.fx }); if (!r.ok) return r }
      const r = update((s) => editInvestment(s, id, patch, env()))
      if (!r.ok && changed) restore('expenses', now.id, before)
      return r.ok ? { ok: true } : failed(r.error)
    }),
    display: (id, currency) => update((s) => setDisplay(s, id, currency)), // id null: todas
    setPrice: (id, manual) => update((s) => setManualPrice(s, id, manual)),
    // Terminar. sale: lo cobrado { amount } en moneda principal o { fx: { amount, currency, rate } } (amount 0: nada).
    // record: registrarlo como ingreso extra. -> { ok, final?, error? }
    close: (id, { date = today(), sale = { amount: 0 }, record = true } = {}) => attempt(() => {
      const inv = get(id)
      if (!inv) return failed(tr('Esa inversión ya no existe.'))
      const wrong = sale.fx && fxError(sale.fx, fin().finance.currency)
      if (wrong) return failed(wrong)
      const proceeds = sale.fx ? convert(sale.fx.amount, sale.fx.rate) : sale.amount
      const error = closeError(inv, fin().finance, { date, proceeds }, today())
      if (error) return failed(error)
      const before = saleOf(id)
      const recorded = record && proceeds > 0
      if (recorded) {
        const r = fin().saveLinked('extras', { id: settlementId(id), investmentId: id, date, description: tr('Venta: {name}', { name: inv.name }), amount: proceeds, fx: sale.fx || null })
        if (!r.ok) return r
      } else if (before) { const r = fin().removeLinked('extras', settlementId(id)); if (!r.ok) return r }
      const r = update((s) => closeInvestment(s, id, { date, proceeds, recorded }, env()))
      if (!r.ok) { if (recorded || before) restore('extras', settlementId(id), before); return failed(r.error) }
      return { ok: true, final: r.value.items.find((x) => x.id === id).finalSettlement }
    }),
    // Vuelve a estar activa y se quita el ingreso de la venta, si se registró. Con ese año borrado o archivado no se puede.
    reopen: (id) => attempt(() => {
      const inv = get(id)
      if (!inv) return failed(tr('Esa inversión ya no existe.'))
      if (inv.status !== 'closed') return failed(tr('Esa inversión sigue activa.'))
      const purged = fin().finance.purged
      if (inv.finalSettlement.recorded && purged && inv.closedAt <= purged.to) return failed(tr('El detalle de ese año se borró: ya no se puede reabrir.'))
      const before = saleOf(id)
      if (before) { const r = fin().removeLinked('extras', settlementId(id)); if (!r.ok) return r }
      const r = update((s) => reopenInvestment(s, id))
      if (!r.ok && before) restore('extras', settlementId(id), before)
      return r.ok ? { ok: true } : failed(r.error)
    }),
    remove: (id) => update((s) => removeInvestment(s, id)), // sus ingresos y el gasto de compra se quedan en Finanzas
    merge: (incoming) => update((s) => importInvestments(s, validateInvestments(incoming))), // respaldo
  }
}

// Inversiones. fin: useFinance(). Lo que se pinta sale de position() y portfolio() (investments.js) con fin.finance completa.
export function useInvestments(fin) {
  const [investments, update, status] = useSection(INVESTMENTS_KEY, validateInvestments)
  const live = useRef(fin)
  live.current = fin
  const actions = useMemo(() => createInvestmentActions({ fin: () => live.current, read: saved, update }), [update])
  return { investments, ...actions, storageError: status.error, dismissStorageError: status.dismiss }
}
