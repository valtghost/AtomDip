// Programación automática de Finanzas (lógica pura, sin React ni localStorage).
//
// Dos tipos de regla recurrente, ambas "un monto en un día del mes":
//  - Ingresos fijos (state.fixedIncomes): sueldo, alquileres cobrados...; generan abonos en state.incomes.
//  - Gastos fijos (state.fixedExpenses): alquiler, servicios...; generan gastos en state.expenses.
//
// Reglas comunes:
//  - Si el día no existe en el mes (29/30/31 en meses cortos), se usa el último día de ese mes.
//  - Cada regla guarda `lastProcessed` (última fecha revisada, inclusive). Al procesar se generan las
//    ocurrencias entre max(startDate, lastProcessed + 1) y hoy, y lastProcessed pasa a ser hoy.
//  - Cada movimiento generado lleva `ruleId` + `occurrence` (fecha de la ocurrencia). Ese par es una
//    clave única: aunque lastProcessed se pierda (respaldo antiguo, dos pestañas) no se duplica.
//  - Una regla nunca genera ocurrencias antes de su `startDate` ni en un año ya archivado (`purged`, ver purge.js).
//  - Una suscripción es un gasto fijo con `sub`: mensual, o anual en su mes (`sub.month`).
//  - `fx` (moneda distinta de la base) se copia en cada movimiento como tipo por confirmar (ver fx.js).
import { addDays, fromKey, toKey } from './dates.js'

export const isDay = (d) => Number.isInteger(d) && d >= 1 && d <= 31
export const lastDayOfMonth = (y, m) => new Date(y, m + 1, 0).getDate()
// Día real en que se ejecuta un día programado en el mes (y, m) — m de 0 a 11.
export const effectiveDay = (day, y, m) => Math.min(day, lastDayOfMonth(y, m))
export const nextKey = (k) => toKey(addDays(fromKey(k), 1))
export const prevKey = (k) => toKey(addDays(fromKey(k), -1))
const maxKey = (...keys) => keys.filter(Boolean).reduce((a, b) => (a > b ? a : b), '')

export const occurrenceKey = (ruleId, date) => `${ruleId}@${date}`
// El id también sale de la clave: dos dispositivos que registran el mismo movimiento crean el mismo.
const movementId = (ruleId, date) => `auto-${occurrenceKey(ruleId, date)}`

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

// Ocurrencias en el rango [from, to] (inclusive, claves 'YYYY-MM-DD'). month (1-12): solo en ese mes del año.
export function occurrencesBetween(days, amounts, from, to, month = 0) {
  if (!from || !to || from > to || !days.length) return []
  const s = fromKey(from)
  const e = fromKey(to)
  const out = []
  let y = s.getFullYear()
  let m = s.getMonth()
  while (y < e.getFullYear() || (y === e.getFullYear() && m <= e.getMonth())) {
    if (!month || month === m + 1) for (const o of monthOccurrences(days, amounts, y, m)) if (o.date >= from && o.date <= to) out.push(o)
    if (++m > 11) { m = 0; y++ }
  }
  return out
}

// ---------- Reglas normalizadas ----------
// Convierte el estado a una lista de reglas genéricas { id, kind, days, amounts, active, startDate, lastProcessed, src }.

export function incomeRule(r) {
  return { id: r.id, kind: 'income', days: [r.day], amounts: [r.amount], active: r.active, startDate: r.startDate, lastProcessed: r.lastProcessed, src: r }
}

// Mes en que se cobra lo anual; 0 = todos los meses.
const yearlyMonth = (r) => (r.sub?.cycle === 'yearly' ? r.sub.month : 0)
// Lo que pesa al mes: lo anual, repartido en 12.
export const monthlyAmount = (r) => (yearlyMonth(r) ? Math.round(r.amount / 12) : r.amount)

export function expenseRule(r) {
  return { id: r.id, kind: 'expense', days: [r.day], month: yearlyMonth(r), amounts: [r.amount], active: r.active, startDate: r.startDate, lastProcessed: r.lastProcessed, src: r }
}

export function allRules(state) {
  return [...(state.fixedIncomes || []).map(incomeRule), ...(state.fixedExpenses || []).map(expenseRule)]
}

// Rango pendiente de procesar de una regla, o null si no hay nada que hacer. purgedTo: hasta dónde está archivado.
export function dueRange(rule, today, purgedTo = '') {
  if (!rule.active) return null
  const from = maxKey(rule.startDate, rule.lastProcessed && nextKey(rule.lastProcessed), purgedTo && nextKey(purgedTo))
  return from <= today ? { from, to: today } : null
}

// Ocurrencias FUTURAS (posteriores a hoy y a lo ya procesado) de una regla activa dentro de [from, to].
export function projectedBetween(rule, from, to, today) {
  if (!rule || !rule.active) return []
  const start = maxKey(from, rule.startDate, nextKey(today), rule.lastProcessed && nextKey(rule.lastProcessed))
  return occurrencesBetween(rule.days, rule.amounts, start, to, rule.month).filter((o) => o.amount > 0)
}

// Próxima ocurrencia de una regla activa a partir de hoy (inclusive si aún no se procesó), o null.
export function nextOccurrence(rule, today) {
  if (!rule || !rule.active) return null
  const from = maxKey(today, rule.startDate, rule.lastProcessed && nextKey(rule.lastProcessed))
  const f = fromKey(from)
  const to = toKey(new Date(f.getFullYear(), f.getMonth() + (rule.month ? 14 : 2), 0))
  return occurrencesBetween(rule.days, rule.amounts, from, to, rule.month)[0] || null
}

// ---------- Procesamiento ----------

// Registra todas las ocurrencias pendientes hasta `today` (inclusive). Idempotente: si no hay nada
// nuevo devuelve el MISMO objeto `state` (útil para evitar renders y escrituras innecesarias).
export function processRecurring(state, today, { now = Date.now() } = {}) {
  const existing = new Set()
  for (const x of [...state.incomes, ...state.expenses]) if (x.ruleId && x.occurrence) existing.add(occurrenceKey(x.ruleId, x.occurrence))

  const newIncomes = []
  const newExpenses = []

  const run = (rule) => {
    const range = dueRange(rule, today, state.purged?.to)
    if (!range) return false
    for (const o of occurrencesBetween(rule.days, rule.amounts, range.from, range.to, rule.month)) {
      const key = occurrenceKey(rule.id, o.date)
      if (o.amount <= 0 || existing.has(key)) continue
      existing.add(key)
      const base = { id: movementId(rule.id, o.date), amount: o.amount, date: o.date, ruleId: rule.id, occurrence: o.date, createdAt: now, ...(rule.src.fx ? { fx: { ...rule.src.fx, est: true } } : {}) }
      if (rule.kind === 'income') newIncomes.push({ ...base, description: rule.src.name || 'Ingreso fijo' })
      else newExpenses.push({ ...base, description: rule.src.name, block: rule.src.block, tag: rule.src.tag })
    }
    return rule.lastProcessed !== today
  }

  // Procesa una lista de reglas; devuelve la MISMA lista si ninguna cambió.
  const runAll = (list, toRule) => {
    let changed = false
    const out = (list || []).map((r) => {
      if (!run(toRule(r))) return r
      changed = true
      return { ...r, lastProcessed: today }
    })
    return changed ? out : list
  }
  const fixedIncomes = runAll(state.fixedIncomes, incomeRule)
  const fixedExpenses = runAll(state.fixedExpenses, expenseRule)

  if (!newIncomes.length && !newExpenses.length && fixedIncomes === state.fixedIncomes && fixedExpenses === state.fixedExpenses) return state
  return {
    ...state,
    fixedIncomes,
    fixedExpenses,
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
