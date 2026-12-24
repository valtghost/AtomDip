// Finanzas en el Calendario (lógica pura, solo lectura). Los ítems se calculan siempre desde el
// estado de Finanzas: no se guardan en ningún sitio, así que editar o borrar allí cambia el calendario.
//
//  - Registrado: movimientos que existen (gastos, extras y los generados por reglas), con su fecha y
//    monto reales. Es lo único que muestran los días pasados y hoy.
//  - Programado: próximas fechas de los ingresos y gastos fijos activos (projectedBetween: después de
//    hoy, desde su fecha de inicio, sin las pausadas, día 29–31 -> último día en meses cortos).
//  - Cuotas de deudas sin pagar, desde hoy: programadas; al registrar el abono pasan a ser su gasto.
import { dueBetween } from './debts.js'
import { expenseTitle, inRange } from './finance.js'
import { expenseRule, incomeRule, occurrenceKey, projectedBetween } from './recurrence.js'
import { tr, m, opts } from './i18n.js'

// Ítem: { key, kind: 'income'|'expense', source: 'fixed'|'extra'|'expense'|'debt', name, amount (centavos),
//         date, scheduled, targetId (id del movimiento o, si está programado, de la regla o la deuda) }
// Devuelve Map 'YYYY-MM-DD' -> ítems (ingresos primero; dentro de cada tipo, registrados primero).
export function financeByDay(state, { from, to, today, debts = null }) {
  const items = []
  const registered = new Set()

  const addMovements = (list, kind, sourceOf, fallback) => {
    for (const x of list) {
      if (x.ruleId && x.occurrence) registered.add(occurrenceKey(x.ruleId, x.occurrence))
      if (!inRange(x.date, from, to)) continue
      items.push({ key: `m:${x.id}`, kind, source: sourceOf(x), name: x.description || fallback(x), amount: x.amount, date: x.date, scheduled: false, targetId: x.id })
    }
  }
  // Sin descripción: el mismo título que en las listas de Finanzas (MovementList).
  addMovements(state.incomes, 'income', () => 'fixed', () => tr('Ingreso fijo'))
  addMovements(state.extras, 'income', () => 'extra', () => tr('Ingreso extra'))
  addMovements(state.expenses, 'expense', (x) => (x.ruleId ? 'fixed' : 'expense'), expenseTitle)

  const addRules = (rules, toRule) => {
    for (const r of rules) {
      const rule = toRule(r)
      for (const o of projectedBetween(rule, from, to, today)) {
        const key = occurrenceKey(r.id, o.date)
        if (registered.has(key)) continue
        items.push({ key: `r:${key}`, kind: rule.kind, source: 'fixed', name: r.name, amount: o.amount, date: o.date, scheduled: true, targetId: r.id })
      }
    }
  }
  addRules(state.fixedIncomes, incomeRule)
  addRules(state.fixedExpenses, expenseRule)

  for (const x of debts ? dueBetween(debts, state, from > today ? from : today, to, today) : []) items.push({ key: `d:${x.id}:${x.number}`, kind: 'expense', source: 'debt', name: x.name, amount: x.base, date: x.date, scheduled: true, targetId: x.id })

  const rank = (x) => (x.kind === 'income' ? 0 : 2) + (x.scheduled ? 1 : 0)
  items.sort((a, b) => rank(a) - rank(b)) // estable: conserva el orden de Finanzas
  const days = new Map()
  for (const x of items) {
    if (!days.has(x.date)) days.set(x.date, [])
    days.get(x.date).push(x)
  }
  return days
}

// Balance del día en centavos: ingresos − gastos.
export const dayBalance = (items) => items.reduce((acc, x) => acc + (x.kind === 'income' ? x.amount : -x.amount), 0)

// Orden para las celdas, donde solo caben los primeros: un ingreso y un gasto antes que el resto, para
// que se vea que hay de los dos tipos.
export function compactOrder(items) {
  const firstExpense = items.findIndex((x) => x.kind === 'expense')
  if (firstExpense < 2) return items
  return [items[0], items[firstExpense], ...items.filter((_, i) => i !== 0 && i !== firstExpense)]
}

// ---------- Filtro Todo / Hábitos / Finanzas ----------

export const CALENDAR_FILTERS = opts([['all', m('Todo')], ['habits', m('Hábitos')], ['finance', m('Finanzas')]])
export const normalizeFilter = (f) => (CALENDAR_FILTERS.some(([id]) => id === f) ? f : 'all')
export const showsHabits = (filter) => filter !== 'finance'
export const showsFinance = (filter) => filter !== 'habits'
