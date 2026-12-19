// Programación automática de Finanzas (lógica pura, sin React ni localStorage).
//
// Dos tipos de regla recurrente por día del mes:
//  - Ingreso fijo programado (state.incomeSchedule): el monto MENSUAL (state.incomeMonthly) se
//    reparte entre 1 o 2 días de pago; genera movimientos en state.incomes.
//  - Gastos fijos (state.fixedExpenses): un monto en un día del mes; genera gastos en state.expenses.
//
// Reglas comunes:
//  - Si el día no existe en el mes (29/30/31 en meses cortos), se usa el último día de ese mes.
//  - Cada regla guarda `lastProcessed` (última fecha revisada, inclusive). Al procesar se generan las
//    ocurrencias entre max(startDate, lastProcessed + 1) y hoy, y lastProcessed pasa a ser hoy.
//  - Cada movimiento generado lleva `ruleId` + `occurrence` (fecha de la ocurrencia). Ese par es una
//    clave única: aunque lastProcessed se pierda (respaldo antiguo, dos pestañas) no se duplica.
//  - Una regla nunca genera ocurrencias antes de su `startDate`.
import { addDays, fromKey, toKey } from './dates.js'
import { uid } from './habits.js'

export const isDay = (d) => Number.isInteger(d) && d >= 1 && d <= 31
export const lastDayOfMonth = (y, m) => new Date(y, m + 1, 0).getDate()
// Día real en que se ejecuta un día programado en el mes (y, m) — m de 0 a 11.
export const effectiveDay = (day, y, m) => Math.min(day, lastDayOfMonth(y, m))
export const nextKey = (k) => toKey(addDays(fromKey(k), 1))
export const prevKey = (k) => toKey(addDays(fromKey(k), -1))
const maxKey = (...keys) => keys.filter(Boolean).reduce((a, b) => (a > b ? a : b), '')

export const occurrenceKey = (ruleId, date) => `${ruleId}@${date}`

// Reparte un total (centavos) en n partes sin perder centavos: el último pago absorbe el resto.
export function splitAmount(total, n) {
  if (n <= 0) return []
  const base = Math.floor(total / n)
  return Array.from({ length: n }, (_, i) => (i === n - 1 ? total - base * (n - 1) : base))
}

// Ocurrencias de un mes: [{ date, amount }]. Si dos días caen en la misma fecha
// (p. ej. 30 y 31 en febrero) se unen en un solo movimiento con la suma.
export function monthOccurrences(days, amounts, y, m) {
  const map = new Map()
  days.forEach((d, i) => {
    const date = toKey(new Date(y, m, effectiveDay(d, y, m)))
    map.set(date, (map.get(date) || 0) + amounts[i])
  })
  return [...map.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([date, amount]) => ({ date, amount }))
}

// Ocurrencias en el rango [from, to] (inclusive, claves 'YYYY-MM-DD').
export function occurrencesBetween(days, amounts, from, to) {
  if (!from || !to || from > to || !days.length) return []
  const s = fromKey(from)
  const e = fromKey(to)
  const out = []
  let y = s.getFullYear()
  let m = s.getMonth()
  while (y < e.getFullYear() || (y === e.getFullYear() && m <= e.getMonth())) {
    for (const o of monthOccurrences(days, amounts, y, m)) if (o.date >= from && o.date <= to) out.push(o)
    if (++m > 11) { m = 0; y++ }
  }
  return out
}

// ---------- Reglas normalizadas ----------
// Convierte el estado a una lista de reglas genéricas { id, kind, days, amounts, active, startDate, lastProcessed, src }.

export function incomeRule(state) {
  const s = state.incomeSchedule
  if (!s) return null
  return { id: s.id, kind: 'income', days: s.days, amounts: splitAmount(state.incomeMonthly || 0, s.days.length), active: s.active, startDate: s.startDate, lastProcessed: s.lastProcessed, src: s }
}

export function expenseRule(r) {
  return { id: r.id, kind: 'expense', days: [r.day], amounts: [r.amount], active: r.active, startDate: r.startDate, lastProcessed: r.lastProcessed, src: r }
}

export function allRules(state) {
  const income = incomeRule(state)
  return [...(income ? [income] : []), ...(state.fixedExpenses || []).map(expenseRule)]
}

// Rango pendiente de procesar de una regla, o null si no hay nada que hacer.
export function dueRange(rule, today) {
  if (!rule.active) return null
  const from = maxKey(rule.startDate, rule.lastProcessed && nextKey(rule.lastProcessed))
  return from <= today ? { from, to: today } : null
}

// Ocurrencias FUTURAS (posteriores a hoy y a lo ya procesado) de una regla activa dentro de [from, to].
export function projectedBetween(rule, from, to, today) {
  if (!rule || !rule.active) return []
  const start = maxKey(from, rule.startDate, nextKey(today), rule.lastProcessed && nextKey(rule.lastProcessed))
  return occurrencesBetween(rule.days, rule.amounts, start, to).filter((o) => o.amount > 0)
}

// Próxima ocurrencia de una regla activa a partir de hoy (inclusive si aún no se procesó), o null.
export function nextOccurrence(rule, today) {
  if (!rule || !rule.active) return null
  const from = maxKey(today, rule.startDate, rule.lastProcessed && nextKey(rule.lastProcessed))
  const f = fromKey(from)
  const to = toKey(new Date(f.getFullYear(), f.getMonth() + 2, 0))
  return occurrencesBetween(rule.days, rule.amounts, from, to)[0] || null
}

// ---------- Procesamiento ----------

// Registra todas las ocurrencias pendientes hasta `today` (inclusive). Idempotente: si no hay nada
// nuevo devuelve el MISMO objeto `state` (útil para evitar renders y escrituras innecesarias).
export function processRecurring(state, today, { now = Date.now(), makeId = uid } = {}) {
  const existing = new Set()
  for (const x of [...state.incomes, ...state.expenses]) if (x.ruleId && x.occurrence) existing.add(occurrenceKey(x.ruleId, x.occurrence))

  const newIncomes = []
  const newExpenses = []
  let schedule = state.incomeSchedule
  let fixedChanged = false

  const run = (rule) => {
    const range = dueRange(rule, today)
    if (!range) return false
    for (const o of occurrencesBetween(rule.days, rule.amounts, range.from, range.to)) {
      const key = occurrenceKey(rule.id, o.date)
      if (o.amount <= 0 || existing.has(key)) continue
      existing.add(key)
      const base = { id: makeId(), amount: o.amount, date: o.date, ruleId: rule.id, occurrence: o.date, createdAt: now }
      if (rule.kind === 'income') newIncomes.push({ ...base, description: 'Ingreso fijo' })
      else newExpenses.push({ ...base, description: rule.src.name, categoryId: rule.src.categoryId })
    }
    return rule.lastProcessed !== today
  }

  const inc = incomeRule(state)
  if (inc && run(inc)) schedule = { ...schedule, lastProcessed: today }

  const fixedExpenses = (state.fixedExpenses || []).map((r) => {
    if (!run(expenseRule(r))) return r
    fixedChanged = true
    return { ...r, lastProcessed: today }
  })

  if (!newIncomes.length && !newExpenses.length && schedule === state.incomeSchedule && !fixedChanged) return state
  return {
    ...state,
    incomeSchedule: schedule,
    fixedExpenses: fixedChanged ? fixedExpenses : state.fixedExpenses,
    incomes: newIncomes.length ? [...state.incomes, ...newIncomes] : state.incomes,
    expenses: newExpenses.length ? [...state.expenses, ...newExpenses] : state.expenses,
  }
}

// Aplica una edición a una regla existente. Solo afecta ocurrencias futuras: lo ya generado
// conserva su monto y fecha. Si se adelanta la fecha de inicio, se revisa desde la nueva fecha
// (la clave única evita duplicar lo que ya existía). Al reactivar una regla pausada, lo que cayó
// durante la pausa NO se registra: se procesa desde hoy (inclusive) en adelante.
export function editRule(prev, patch, today) {
  const next = { ...prev, ...patch }
  if (patch.startDate && patch.startDate < prev.startDate) next.lastProcessed = '' // revisar desde la nueva fecha
  else if (next.active && !prev.active) next.lastProcessed = maxKey(prev.lastProcessed, prevKey(today))
  return next
}

// Texto "día 5" / "días 5 y 20".
export function daysLabel(days) {
  return days.length > 1 ? `días ${days.slice(0, -1).join(', ')} y ${days[days.length - 1]}` : `día ${days[0]}`
}
