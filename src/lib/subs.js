// Suscripciones (lógica pura). Una suscripción es un gasto fijo con `sub`: { cycle: 'monthly' } o
// { cycle: 'yearly', month: 1-12 }. No hay otra lista: se cobra, se pausa, se edita, se ve en el Calendario, cuenta en
// su bloque y se sincroniza como cualquier gasto fijo (recurrence.js), y Dipas ya sabe eliminarla.
// Lo comprometido al mes y los avisos de cobro cuentan los dos: suscripciones y pagos fijos (fixedPayments).
import { moneyOf } from './fx.js'
import { fromKey } from './dates.js'
import { expenseRule, isDay, monthlyAmount, nextOccurrence } from './recurrence.js'
import { tr, m, opts } from './i18n.js'

export const isSub = (r) => !!r.sub
// Tipo de un pago recurrente: lo decide `sub`. Lo guardado antes ya lo trae, así que no hay nada que migrar; se cambia al editarlo.
export const PAYMENT_TYPES = opts([['all', m('Todos')], ['fixed', m('Fijos')], ['sub', m('Suscripciones')]])
export const cycleLabel = (r) => (r.sub?.cycle === 'yearly' ? tr('Anual') : tr('Mensual'))

// Motivo por el que { cycle, month, day } no vale, o ''.
export function subError({ cycle, month, day }) {
  if (cycle !== 'monthly' && cycle !== 'yearly') return tr('Elige si se cobra cada mes o cada año.')
  if (!isDay(day)) return tr('El día de cobro va del 1 al 31.')
  return cycle === 'yearly' && !(Number.isInteger(month) && month >= 1 && month <= 12) ? tr('Elige el mes en que se cobra.') : ''
}

// -> { list: [{ rule, next: { date, amount } | null, monthly }] (las activas primero, por fecha), monthly, yearly, active }
// Totales de las activas, en centavos de la moneda base: lo anual cuenta 1/12 al mes.
export function subscriptions(finance, today) {
  const list = finance.fixedExpenses.filter(isSub).map((rule) => ({ rule, next: nextOccurrence(expenseRule(rule), today), monthly: monthlyAmount(rule) }))
    .sort((a, b) => b.rule.active - a.rule.active || ((a.next?.date || '9') < (b.next?.date || '9') ? -1 : 1))
  const on = list.filter((x) => x.rule.active)
  return { list, active: on.length, monthly: on.reduce((a, x) => a + x.monthly, 0), yearly: on.reduce((a, { rule }) => a + (rule.sub.cycle === 'yearly' ? rule.amount : rule.amount * 12), 0) }
}

// ---------- Pagos recurrentes ----------

// La lista única, filtrada: las activas primero, por próximo cobro.
export function recurringList(finance, today, filter = 'all') {
  return finance.fixedExpenses.filter((r) => filter === 'all' || isSub(r) === (filter === 'sub')).map((rule) => ({ rule, date: nextOccurrence(expenseRule(rule), today)?.date || '9' }))
    .sort((a, b) => b.rule.active - a.rule.active || (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)).map((x) => x.rule)
}

export const ALERT_DAYS = 3 // se avisa desde 3 días antes del cobro, y también el mismo día
const daysTo = (a, b) => Math.round((fromKey(b) - fromKey(a)) / 864e5)
const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)

// Cobros de los próximos `within` días, el más cercano primero:
// [{ id, name, date, days (0 = hoy), block, amount (base), currency, original (centavos en `currency`), sub }]
// Lo que se cobra hoy ya está cargado (processRecurring), pero se sigue avisando ese día.
export function upcomingCharges(finance, today, within = ALERT_DAYS) {
  return finance.fixedExpenses.filter((r) => r.active).map((r) => {
    const charged = finance.expenses.find((e) => e.ruleId === r.id && e.occurrence === today)
    const next = charged ? { date: today, amount: charged.amount } : nextOccurrence(expenseRule(r), today)
    if (!next) return null
    const m = moneyOf(charged || r, finance.currency)
    return { id: r.id, name: r.name, date: next.date, days: daysTo(today, next.date), block: r.block, amount: next.amount, currency: m.currency, original: m.amount, sub: isSub(r) }
  }).filter((x) => x && x.days <= within).sort(byDate)
}

// Todo lo comprometido: suscripciones y demás gastos fijos.
// -> { monthly (base; lo anual cuenta 1/12) = fixed + subs, subsYearly (lo que suman en un año), byBlock: { needs, wants, savings }, by: [{ currency, monthly, base }], active, upcoming }
export function fixedPayments(finance, today) {
  const on = finance.fixedExpenses.filter((r) => r.active)
  const byBlock = { needs: 0, wants: 0, savings: 0 }
  const map = new Map()
  for (const r of on) {
    const base = monthlyAmount(r)
    const m = moneyOf(r, finance.currency)
    const g = map.get(m.currency) || { currency: m.currency, monthly: 0, base: 0 }
    byBlock[r.block] += base
    map.set(m.currency, { ...g, monthly: g.monthly + monthlyAmount({ ...r, amount: m.amount }), base: g.base + base })
  }
  const subs = subscriptions(finance, today)
  const monthly = on.reduce((a, r) => a + monthlyAmount(r), 0)
  return { monthly, fixed: monthly - subs.monthly, subs: subs.monthly, subsYearly: subs.yearly, byBlock, by: [...map.values()].sort((a, b) => b.base - a.base), active: on.length, upcoming: upcomingCharges(finance, today) }
}
