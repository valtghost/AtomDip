// Suscripciones (lógica pura). Una suscripción es un gasto fijo con `sub`: { cycle: 'monthly' } o
// { cycle: 'yearly', month: 1-12 }. No hay otra lista: se cobra, se pausa, se edita, se ve en el Calendario, cuenta en
// su bloque y se sincroniza como cualquier gasto fijo (recurrence.js), y Dipas ya sabe eliminarla.
import { expenseRule, isDay, monthlyAmount, nextOccurrence } from './recurrence.js'

export const isSub = (r) => !!r.sub
export const cycleLabel = (r) => (r.sub?.cycle === 'yearly' ? 'Anual' : 'Mensual')

// Motivo por el que { cycle, month, day } no vale, o ''.
export function subError({ cycle, month, day }) {
  if (cycle !== 'monthly' && cycle !== 'yearly') return 'Elige si se cobra cada mes o cada año.'
  if (!isDay(day)) return 'El día de cobro va del 1 al 31.'
  return cycle === 'yearly' && !(Number.isInteger(month) && month >= 1 && month <= 12) ? 'Elige el mes en que se cobra.' : ''
}

// -> { list: [{ rule, next: { date, amount } | null, monthly }] (las activas primero, por fecha), monthly, yearly, active }
// Totales de las activas, en centavos de la moneda base: lo anual cuenta 1/12 al mes.
export function subscriptions(finance, today) {
  const list = finance.fixedExpenses.filter(isSub).map((rule) => ({ rule, next: nextOccurrence(expenseRule(rule), today), monthly: monthlyAmount(rule) }))
    .sort((a, b) => b.rule.active - a.rule.active || ((a.next?.date || '9') < (b.next?.date || '9') ? -1 : 1))
  const on = list.filter((x) => x.rule.active)
  return { list, active: on.length, monthly: on.reduce((a, x) => a + x.monthly, 0), yearly: on.reduce((a, { rule }) => a + (rule.sub.cycle === 'yearly' ? rule.amount : rule.amount * 12), 0) }
}
