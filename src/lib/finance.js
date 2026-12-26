// Lógica pura de Finanzas (sin React ni localStorage): dinero, periodos, presupuesto,
// filtros del historial y validación de datos. Todos los montos se manejan en CENTAVOS
// (enteros) para evitar errores de coma flotante.
import { addDays, fromKey, toKey } from './dates.js'
import { colorOf, uid } from './habits.js'
import { cleanTag, mergeTags, tagKey } from './tags.js'
import { DEFAULT_SPLIT, allocate, normalizeSplit, splitOf } from './budgetSplit.js'
import { effectiveDay, incomeRule, isDay, monthlyAmount, nextKey, projectedBetween, expenseRule, splitAmount } from './recurrence.js'
import { isValidCurrency, MAX_CENTS, normalizeFx, validateRates } from './fx.js'
import { cleanMark, isLink, savingLink, validatePyramid } from './marks.js'

export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
export { isValidCurrency, MAX_CENTS } from './fx.js'
import { locale, tr, langOf, pct as pctOf } from './i18n.js'

// ---------- Bloques del método (50/30/20 por defecto, editable) ----------
// Los porcentajes no están aquí: los elige el usuario (state.budgetSplit, ver budgetSplit.js).

export const BLOCKS = [
  { id: 'needs', get label() { return tr('Necesidades') }, color: colorOf('sky') },
  { id: 'wants', get label() { return tr('Gustos') }, color: colorOf('violet') },
  { id: 'savings', get label() { return tr('Ahorro / Inversión') }, color: colorOf('emerald') },
]
export const BLOCK_IDS = BLOCKS.map((b) => b.id)
export const blockOf = (id) => BLOCKS.find((b) => b.id === id) || BLOCKS[0]

// Bloques con el porcentaje activo del usuario (pct).
export const blocksOf = (state) => {
  const split = splitOf(state)
  return BLOCKS.map((b) => ({ ...b, pct: split[b.id] }))
}

// ---------- Dinero ----------

// Convierte texto escrito por el usuario a centavos. Acepta "1234", "1234.5", "1,234.50",
// "1.234,50", "1234,5". Devuelve null si no es un monto válido (no admite negativos).
export function parseAmount(input) {
  if (input == null) return null
  const s = String(input).trim().replace(/^\s*S\/\.?/i, '').replace(/[\s$€]/g, '')
  if (!s || !/^\d[\d.,]*$/.test(s)) return null
  let intPart = s
  let frac = ''
  const last = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','))
  if (last >= 0) {
    const sep = s[last]
    const after = s.slice(last + 1)
    const count = s.split(sep).length - 1
    if (after.length === 0) {
      if (count > 1) return null
      intPart = s.slice(0, last) // "12." => 12
    } else if (after.length <= 2 && count === 1) {
      intPart = s.slice(0, last) // separador decimal
      frac = after
    } else if (after.length !== 3) {
      return null // ni decimal (1–2 cifras) ni separador de miles (3 cifras)
    }
  }
  const digits = intPart.replace(/[.,]/g, '')
  if (!/^\d+$/.test(digits) || !/^\d*$/.test(frac)) return null
  const cents = Number(digits) * 100 + Number((frac + '00').slice(0, 2))
  if (!Number.isSafeInteger(cents) || cents > MAX_CENTS) return null
  return cents
}

// Centavos -> texto editable en un input ("1234.5" -> "1234.50"; "1200.00" -> "1200").
export function centsToInput(cents) {
  if (!cents) return ''
  const int = Math.floor(cents / 100)
  const dec = cents % 100
  return dec ? `${int}.${String(dec).padStart(2, '0')}` : String(int)
}

export const sumCents = (list) => list.reduce((acc, x) => acc + x.amount, 0)

export const CURRENCIES = ['PEN', 'USD', 'EUR', 'MXN', 'COP', 'ARS', 'CLP', 'GTQ', 'BOB', 'UYU', 'PYG', 'DOP', 'CRC', 'VES']
export const DEFAULT_CURRENCY = 'PEN' // solo para quien empieza: la moneda guardada no se cambia
const LOCALES = { MXN: 'es-MX', USD: 'es-US', EUR: 'es-ES', COP: 'es-CO', ARS: 'es-AR', CLP: 'es-CL', PEN: 'es-PE', GTQ: 'es-GT', BOB: 'es-BO', UYU: 'es-UY', PYG: 'es-PY', DOP: 'es-DO', CRC: 'es-CR', VES: 'es-VE' }

const fmtCache = new Map()
// `short`: sin decimales si el monto es entero (etiquetas compactas del calendario).
export const formatMoney = (cents, currency = DEFAULT_CURRENCY, short = false) => formatExact((cents || 0) / 100, currency, short && (cents || 0) % 100 === 0 ? 0 : 2)
// En otro idioma: los números a su modo y el símbolo de siempre, delante («S/ 1,200.50», «€1,200.50»).
function foreign(home, digits) {
  const symbol = home.formatToParts(1).find((p) => p.type === 'currency').value
  const n = new Intl.NumberFormat(locale(), { minimumFractionDigits: digits, maximumFractionDigits: digits })
  return { format: (x) => `${x < 0 ? '-' : ''}${symbol}${/[a-z/]$/i.test(symbol) ? '\u00a0' : ''}${n.format(Math.abs(x))}` }
}
// Un importe en unidades de la moneda, con los decimales que se pidan (costo unitario).
export function formatExact(amount, currency, digits) {
  const key = `${langOf()}:${currency}:${digits}`
  let f = fmtCache.get(key)
  if (!f) {
    try {
      f = new Intl.NumberFormat(LOCALES[currency] || 'es', { style: 'currency', currency, minimumFractionDigits: digits, maximumFractionDigits: digits })
      if (langOf() !== 'es') f = foreign(f, digits)
    } catch {
      f = new Intl.NumberFormat(locale(), { minimumFractionDigits: digits, maximumFractionDigits: digits })
    }
    fmtCache.set(key, f)
  }
  return f.format(amount)
}

// ---------- Periodos ----------
// Mensual = mes calendario. Quincenal = del 1 al 15, o del 16 al último día del mes.
// Un periodo es { type, start: 'YYYY-MM-DD', end: 'YYYY-MM-DD', half: 0 | 1 | 2 }.

export function periodOf(type, date) {
  const y = date.getFullYear()
  const m = date.getMonth()
  if (type === 'biweekly') {
    return date.getDate() <= 15
      ? { type, start: toKey(new Date(y, m, 1)), end: toKey(new Date(y, m, 15)), half: 1 }
      : { type, start: toKey(new Date(y, m, 16)), end: toKey(new Date(y, m + 1, 0)), half: 2 }
  }
  return { type: 'monthly', start: toKey(new Date(y, m, 1)), end: toKey(new Date(y, m + 1, 0)), half: 0 }
}

export function shiftPeriod(p, dir) {
  if (p.type === 'monthly') {
    const s = fromKey(p.start)
    return periodOf('monthly', new Date(s.getFullYear(), s.getMonth() + dir, 1))
  }
  return dir > 0 ? periodOf(p.type, addDays(fromKey(p.end), 1)) : periodOf(p.type, addDays(fromKey(p.start), -1))
}

export const inRange = (key, from, to) => (!from || key >= from) && (!to || key <= to)
export const inPeriod = (key, p) => inRange(key, p.start, p.end)

export function periodLabel(p) {
  const s = fromKey(p.start)
  const e = fromKey(p.end)
  const month = s.toLocaleDateString(locale(), { month: 'long' })
  const cap = month.charAt(0).toUpperCase() + month.slice(1)
  if (p.type === 'monthly') return `${cap} ${s.getFullYear()}`
  return `${s.getDate()}–${e.getDate()} ${cap.slice(0, 3)} ${s.getFullYear()}`
}

// ---------- Resumen de un periodo ----------
//
// Ingresos fijos de un periodo: solo cuenta lo que realmente se acreditó (abonos en `incomes` con
// fecha dentro del periodo). Los abonos futuros de los ingresos fijos activos que caen dentro del
// periodo se muestran como "por llegar". `today` ('YYYY-MM-DD') separa lo acreditado de lo esperado.
// En quincenal, cada ingreso fijo cuenta en la quincena donde cae su día (no se parte a la mitad).
//
//  fixed     = abonos de ingresos fijos ya acreditados         -> entra al Disponible
//  projected = abonos de ingresos fijos activos aún por llegar
//  expected  = fixed + projected
//  available = fixed + extras − gastos
//  total     = expected + extras                              -> base del reparto (budgetSplit)
//  pendingExpenses = gastos fijos activos aún por cargar en el periodo (comprometidos, no gastados)

export function periodSummary(state, p, today) {
  const incomes = state.incomes.filter((x) => inPeriod(x.date, p))
  const fixed = sumCents(incomes)
  let projected = 0
  for (const r of state.fixedIncomes || []) projected += sumCents(projectedBetween(incomeRule(r), p.start, p.end, today))
  const expectedFixed = fixed + projected

  const extras = state.extras.filter((x) => inPeriod(x.date, p))
  const expenses = state.expenses.filter((x) => inPeriod(x.date, p))
  const extraTotal = sumCents(extras)
  const total = expectedFixed + extraTotal
  const split = splitOf(state)
  const alloc = allocate(total, split)
  const spentBy = { needs: 0, wants: 0, savings: 0 }
  for (const e of expenses) spentBy[e.block] += e.amount
  const spent = sumCents(expenses)
  // Gastos fijos activos que aún se cargarán en el periodo (fecha posterior a hoy), por bloque.
  // Son "comprometidos": no restan del Disponible ni cuentan como gastado hasta su día.
  const pendingBy = { needs: 0, wants: 0, savings: 0 }
  for (const r of state.fixedExpenses || []) {
    pendingBy[r.block] += sumCents(projectedBetween(expenseRule(r), p.start, p.end, today))
  }
  const pendingExpenses = pendingBy.needs + pendingBy.wants + pendingBy.savings
  // Proyecciones (no cambian el Disponible, que sigue siendo solo lo ya cargado):
  //  projectedAvailable = available − gastos fijos por cargar
  //  closingAvailable   = available + pagos de ingreso por llegar − gastos fijos por cargar
  //                     = total − spent − pendingExpenses   (lo que quedaría al cierre del periodo)
  //  fixedCommitted     = gastos fijos del periodo: los ya cargados (movimientos automáticos) + por cargar
  //  fixedOver          = cuánto superan los gastos fijos del periodo a los ingresos del periodo (> 0 = exceso)
  const available = fixed + extraTotal - spent
  const fixedCommitted = sumCents(expenses.filter((e) => e.ruleId)) + pendingExpenses
  return {
    split,
    fixed,
    projected,
    expectedFixed,
    extraTotal,
    total,
    spent,
    pendingExpenses,
    available,
    projectedAvailable: available - pendingExpenses,
    closingAvailable: available + projected - pendingExpenses,
    fixedCommitted,
    fixedOver: fixedCommitted - total,
    incomes,
    extras,
    expenses,
    // remaining = asignado − gastado (solo lo cargado); free = remaining − lo pendiente de cargar.
    blocks: blocksOf(state).map((b) => {
      const remaining = alloc[b.id] - spentBy[b.id]
      return { ...b, assigned: alloc[b.id], spent: spentBy[b.id], pending: pendingBy[b.id], remaining, free: remaining - pendingBy[b.id] }
    }),
  }
}

// ---------- Plan de gastos fijos (¿caben en mi ingreso?) ----------
//
// Vista "de régimen": no depende de hoy ni de si el cargo ya ocurrió, así que responde desde el
// momento en que se crea un gasto fijo si cabe en el ingreso y en cada bloque del método.
//  - Mes: suma de los gastos fijos ACTIVOS (cada uno cae una vez al mes, y lo anual cuenta 1/12; los pausados no cuentan)
//    frente a la suma de los ingresos fijos ACTIVOS (activeIncomes) repartida según budgetSplit. Los
//    ingresos extra no entran: son irregulares y no deberían sostener gastos fijos.
//  - Quincena: cada gasto fijo cuenta ENTERO en la quincena donde cae su día (1–15 → 1.ª,
//    16–31 → 2.ª; los días 29–31 se mueven al último día del mes, que siempre es ≥ 28, así que siguen
//    en la 2.ª). No se parte a la mitad. Los ingresos fijos siguen la misma regla: cada uno cuenta en
//    la quincena de su día (p. ej. un solo sueldo el día 30 → la 1.ª quincena tiene ingreso 0).
// `draft` (opcional) simula un gasto fijo nuevo o editado ({ id?, amount, block, day, active }):
// sustituye a la regla con el mismo id o se añade.

export const halfOfDay = (day) => (day <= 15 ? 1 : 2)

// Ingresos fijos activos (con monto).
export const activeIncomes = (state) => (state.fixedIncomes || []).filter((r) => r.active && r.amount > 0)

function planScope(state, income, fixedBy) {
  const alloc = allocate(income, splitOf(state))
  const fixed = fixedBy.needs + fixedBy.wants + fixedBy.savings
  return {
    income,
    fixed,
    pct: income > 0 ? (fixed / income) * 100 : null,
    over: fixed - income, // > 0 = los fijos superan el ingreso
    blocks: blocksOf(state).map((b) => ({ ...b, assigned: alloc[b.id], fixed: fixedBy[b.id], over: fixedBy[b.id] - alloc[b.id] })),
  }
}

export function fixedPlan(state, draft = null) {
  let rules = state.fixedExpenses || []
  if (draft) rules = draft.id && rules.some((r) => r.id === draft.id) ? rules.map((r) => (r.id === draft.id ? { ...r, ...draft } : r)) : [...rules, draft]
  const zero = () => ({ needs: 0, wants: 0, savings: 0 })
  const month = zero()
  const halves = [zero(), zero()]
  for (const r of rules) {
    if (!r.active || !(r.amount > 0)) continue
    month[r.block] += monthlyAmount(r)
    if (isDay(r.day)) halves[halfOfDay(r.day) - 1][r.block] += monthlyAmount(r)
  }
  const halfIncome = [0, 0]
  let income = 0
  for (const r of activeIncomes(state)) {
    income += r.amount
    halfIncome[halfOfDay(r.day) - 1] += r.amount
  }
  return { split: splitOf(state), month: planScope(state, income, month), halves: [planScope(state, halfIncome[0], halves[0]), planScope(state, halfIncome[1], halves[1])] }
}

export const halfLabel = (half) => (half === 1 ? tr('1.ª quincena (1–15)') : tr('2.ª quincena (16–fin)'))
// Porcentaje legible: "475 %", "8.3 %" (una cifra decimal por debajo de 10).
export const pctText = (pct) => (pct == null ? '' : pctOf(pct > 0 && pct < 10 ? pct.toFixed(1) : Math.round(pct)))
// ---------- Historial ----------

export const NO_TAG = '\u0000' // filtro "Sin etiqueta"

// filters: { from, to, kind: 'expenses'|'extras'|'incomes'|'all', tag, block, query }
// tag: nombre de etiqueta, NO_TAG (sin etiqueta) o '' (todas).
export function filterMovements(state, { from = '', to = '', kind = 'expenses', tag = '', block = '', query = '' } = {}) {
  const q = tagKey(query)
  const wanted = tag === NO_TAG ? '' : tagKey(tag)
  const matchText = (x, extra = '') => !q || tagKey(`${x.description} ${extra}`).includes(q)

  const expenses = kind === 'extras' || kind === 'incomes' ? [] : state.expenses.filter((x) =>
    inRange(x.date, from, to) &&
    (!tag || tagKey(x.tag) === wanted) &&
    (!block || x.block === block) &&
    matchText(x, `${x.tag} ${blockOf(x.block).label}`))
  // Los ingresos (extra y fijos) no tienen etiqueta ni bloque: se ocultan si se filtra por ellos.
  const noIncome = tag || block
  const extras = noIncome || (kind !== 'extras' && kind !== 'all') ? [] : state.extras.filter((x) => inRange(x.date, from, to) && matchText(x, `ingreso extra ${tr('ingreso extra')}`))
  const incomes = noIncome || (kind !== 'incomes' && kind !== 'all') ? [] : state.incomes.filter((x) => inRange(x.date, from, to) && matchText(x, `ingreso fijo ${tr('ingreso fijo')}`))
  return { expenses, extras, incomes }
}

// Suma por etiqueta: [{ tag ('' = sin etiqueta), block (donde más pesa), total, count, pct }] de mayor a menor.
export function groupByTag(expenses) {
  const total = sumCents(expenses)
  const map = new Map()
  for (const e of expenses) {
    const k = tagKey(e.tag)
    const g = map.get(k) || { tag: e.tag, total: 0, count: 0, by: { needs: 0, wants: 0, savings: 0 } }
    g.total += e.amount
    g.count += 1
    g.by[e.block] += e.amount
    map.set(k, g)
  }
  return [...map.values()]
    .map(({ by, ...g }) => ({ ...g, block: BLOCK_IDS.reduce((a, b) => (by[b] > by[a] ? b : a)), pct: total ? (g.total / total) * 100 : 0 }))
    .sort((a, b) => b.total - a.total)
}

// Motivo por el que un movimiento no puede llevar esa fecha, o ''.
export const dateError = (state, date) => (state.purged && date <= state.purged.to ? tr('Lo anterior al {x} se borró: no se añade ni se cambia nada ahí.', { x: fromKey(nextKey(state.purged.to)).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' }) }) : '')

// Título de un gasto: su detalle, su etiqueta o su bloque.
export const expenseTitle = (x) => x.description || x.tag || blockOf(x.block).label

// Movimientos en orden cronológico (más recientes primero).
export const byDateDesc = (a, b) => (a.date === b.date ? (b.createdAt || 0) - (a.createdAt || 0) : a.date < b.date ? 1 : -1)

// ---------- Datos por defecto y validación ----------

export const defaultFinance = () => ({
  currency: DEFAULT_CURRENCY,
  period: 'monthly',
  budgetSplit: { ...DEFAULT_SPLIT }, // porcentajes del método (enteros que suman 100)
  fixedIncomes: [], // { id, name, amount, day, active, startDate, lastProcessed, createdAt }
  tags: [], // etiquetas ya usadas, para sugerirlas: { name, block } (se guardan solas, ver tags.js)
  expenses: [], // { id, amount, date, block, tag ('' = sin etiqueta), description, createdAt, ruleId?, occurrence? }
  extras: [], // como los gastos, sin block ni tag; `investmentId`? = es un retorno de esa inversión (investments.js)
  incomes: [], // abonos generados por los ingresos fijos (ruleId + occurrence)
  fixedExpenses: [], // { id, name, amount, block, tag, day, active, startDate, lastProcessed, createdAt, sub? (suscripción: subs.js) }
  // Opcionales, solo si hacen falta: `fx` en movimientos y reglas (otra moneda), `currencySet` (ya eligió su moneda base) y
  // `rates` (tipos de referencia), los tres en fx.js, y `purged` (año borrado, purge.js).
})

const isCents = (n) => Number.isSafeInteger(n) && n > 0 && n <= MAX_CENTS
const isId = (x) => typeof x === 'string' && x.trim() !== ''
const cleanText = (s, max) => (typeof s === 'string' ? s.trim().slice(0, max) : '')

const isDate = (d) => typeof d === 'string' && DATE_RE.test(d)

const fxField = (x, base, opts) => { const fx = normalizeFx(x.fx, x.amount, base, opts); return fx ? { fx } : {} }

function normalizeMovement(x, base) {
  if (!x || typeof x !== 'object' || !isId(x.id) || !isCents(x.amount) || !isDate(x.date)) return null
  const m = { id: x.id, amount: x.amount, date: x.date, description: cleanText(x.description, 120), createdAt: Number.isFinite(x.createdAt) ? x.createdAt : 0 }
  // Movimiento generado por una regla recurrente: ruleId + occurrence forman su clave única.
  if (isId(x.ruleId) && isDate(x.occurrence)) { m.ruleId = x.ruleId; m.occurrence = x.occurrence }
  return Object.assign(m, fxField(x, base, { est: !!m.ruleId }))
}

const ruleDates = (x, today) => {
  const startDate = isDate(x.startDate) ? x.startDate : isDate(x.lastProcessed) ? x.lastProcessed : today
  return { startDate, lastProcessed: isDate(x.lastProcessed) ? x.lastProcessed : '' }
}

function normalizeFixedIncome(x, today, base) {
  if (!x || typeof x !== 'object' || !isId(x.id) || !isCents(x.amount) || !isDay(x.day) || !cleanText(x.name, 60)) return null
  return { id: x.id, name: cleanText(x.name, 60), amount: x.amount, day: x.day, active: x.active !== false, ...ruleDates(x, today), createdAt: Number.isFinite(x.createdAt) ? x.createdAt : 0, ...fxField(x, base) }
}

// ---------- Migración del ingreso fijo único (versiones anteriores) ----------
//
// Antes había UN ingreso fijo: `incomeMonthly` (centavos/mes) y, opcionalmente, `incomeSchedule`
// ({ id, days: [1 o 2 días], active, startDate, lastProcessed }) que lo repartía entre los días de pago.
// Se convierte a la lista `fixedIncomes` (un ingreso = un monto = un día):
//  A) Con programación: un ingreso fijo por cada día de pago, con el monto repartido como antes
//     (splitAmount), el mismo estado activo/pausado, fecha de inicio y última fecha procesada, así que
//     no se generan abonos repetidos ni retroactivos. El primero conserva el id de la programación; el
//     segundo usa `${id}-2`. Los abonos ya generados se reasignan al ingreso cuyo día coincide con su
//     fecha (si no coincide ninguno, se quedan como están: siguen siendo ingresos del historial).
//  B) Solo monto mensual ("modo clásico", sin días de pago): un ingreso fijo "Ingreso fijo" el día 1
//     (en vista quincenal, dos: día 1 y día 16 con la mitad cada uno, igual que antes) que empieza el
//     1.º del mes actual. Así el periodo actual muestra lo mismo que antes; los periodos anteriores, que
//     calculaban el ingreso sin guardarlo, pasan a mostrar solo lo registrado. (Si este mes ya había
//     abonos registrados, no se genera el del día 1 para no duplicar.)
// Devuelve { fixedIncomes, incomes } (incomes con los ruleId reasignados).
function migrateLegacyIncome(data, incomes, today) {
  const monthly = Number.isSafeInteger(data.incomeMonthly) && data.incomeMonthly > 0 && data.incomeMonthly <= MAX_CENTS ? data.incomeMonthly : 0
  const sched = data.incomeSchedule && typeof data.incomeSchedule === 'object' && !Array.isArray(data.incomeSchedule) ? data.incomeSchedule : null
  const days = sched ? [...new Set(Array.isArray(sched.days) ? sched.days.filter(isDay) : [])].sort((a, b) => a - b).slice(0, 2) : []
  if (!monthly) return { fixedIncomes: [], incomes }
  const createdAt = sched && Number.isFinite(sched.createdAt) ? sched.createdAt : 0
  const name = (n, i) => (n > 1 ? `Ingreso fijo ${i + 1}` : 'Ingreso fijo')

  if (days.length) {
    const baseId = isId(sched.id) ? sched.id : uid()
    const dates = ruleDates(sched, today)
    const parts = splitAmount(monthly, days.length)
    const rules = days
      .map((day, i) => ({ id: i === 0 ? baseId : `${baseId}-${i + 1}`, name: name(days.length, i), amount: parts[i], day, active: sched.active !== false, ...dates, createdAt }))
      .filter((r) => r.amount > 0)
    const remapped = incomes.map((m) => {
      if (m.ruleId !== baseId) return m
      const d = fromKey(m.occurrence)
      const rule = rules.find((r) => effectiveDay(r.day, d.getFullYear(), d.getMonth()) === d.getDate())
      return rule && rule.id !== m.ruleId ? { ...m, ruleId: rule.id } : m
    })
    return { fixedIncomes: rules, incomes: remapped }
  }

  const t = fromKey(today)
  const startDate = toKey(new Date(t.getFullYear(), t.getMonth(), 1))
  // Si ya hay abonos registrados este mes (p. ej. de una programación eliminada), antes el modo
  // clásico no sumaba el monto plano: tampoco se genera ahora nada hasta hoy.
  const lastProcessed = incomes.some((m) => m.date >= startDate && m.date <= today) ? today : ''
  const split = data.period === 'biweekly' ? [[1, Math.floor(monthly / 2)], [16, monthly - Math.floor(monthly / 2)]] : [[1, monthly]]
  const rules = split
    .filter(([, amount]) => amount > 0)
    .map(([day, amount], i, list) => ({ id: uid(), name: name(list.length, i), amount, day, active: true, startDate, lastProcessed, createdAt }))
  return { fixedIncomes: rules, incomes }
}

// ---------- Migración de categorías (versiones anteriores) ----------
//
// Antes cada gasto y gasto fijo tenía un `categoryId` y las categorías ({ id, name, color, block }) eran una
// lista editable. Ahora guardan su `block` y, como `tag`, el nombre de esa categoría; la descripción no se toca.
//  - Categoría que ya no existe -> Necesidades sin etiqueta (donde contaba antes).
//  - Categoría sin gastos: se conserva como etiqueta sugerida si la creó o cambió el usuario; las que venían
//    de fábrica sin usar se descartan.
const FACTORY = new Set(['Renta / Servicios|sky|needs', 'Comida|teal|needs', 'Transporte|slate|needs', 'Antojos|rose|wants', 'Salidas|violet|wants', 'Ahorro|emerald|savings', 'Inversión|amber|savings'])

// -> { old, tags, place } · place(x): { block, tag } de un gasto o gasto fijo, antiguo o nuevo.
function migrateCategories(data) {
  const cats = new Map()
  for (const c of data.categories || []) {
    if (c && typeof c === 'object' && isId(c.id) && cleanTag(c.name) && !cats.has(c.id)) cats.set(c.id, { name: cleanTag(c.name), color: c.color, block: BLOCK_IDS.includes(c.block) ? c.block : 'needs' })
  }
  const tags = mergeTags((data.tags || []).filter((t) => t && BLOCK_IDS.includes(t.block)))
  for (const c of cats.values()) if (!FACTORY.has(`${c.name}|${c.color}|${c.block}`)) tags.add(c.name, c.block)
  const place = (x) => {
    const cat = cats.get(x.categoryId)
    const block = BLOCK_IDS.includes(x.block) ? x.block : cat?.block || 'needs'
    return { block, tag: tags.add(typeof x.tag === 'string' ? x.tag : cat?.name, block) }
  }
  return { old: Array.isArray(data.categories), tags, place }
}

const subField = (s) => {
  if (!s || typeof s !== 'object') return {}
  return { sub: s.cycle === 'yearly' && Number.isInteger(s.month) && s.month >= 1 && s.month <= 12 ? { cycle: 'yearly', month: s.month } : { cycle: 'monthly' } }
}

function normalizeFixedExpense(x, today, place, base) {
  if (!x || typeof x !== 'object' || !isId(x.id) || !isCents(x.amount) || !isDay(x.day) || !cleanText(x.name, 60)) return null
  return {
    id: x.id,
    name: cleanText(x.name, 60),
    amount: x.amount,
    ...place(x),
    day: x.day,
    active: x.active !== false,
    ...ruleDates(x, today),
    createdAt: Number.isFinite(x.createdAt) ? x.createdAt : 0,
    ...subField(x.sub),
    ...fxField(x, base),
  }
}

// Valida y normaliza los datos de Finanzas. Lanza Error si la estructura no sirve;
// descarta movimientos inválidos.
// Retrocompatible: los datos de versiones anteriores reciben valores por defecto y el ingreso fijo
// único (incomeMonthly / incomeSchedule) se migra a la lista de ingresos fijos (ver arriba), y las
// categorías, a bloque + etiqueta (ver migrateCategories). Es idempotente y determinista: dos dispositivos
// que migran lo mismo obtienen lo mismo.
export function validateFinance(data, today = toKey(new Date())) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error(tr('Los datos de finanzas tienen un formato inválido.'))
  for (const k of ['tags', 'categories', 'expenses', 'extras', 'incomes', 'fixedExpenses', 'fixedIncomes']) {
    if (data[k] != null && !Array.isArray(data[k])) throw new Error(tr('Finanzas: "{k}" debe ser una lista.', { k }))
  }

  const { old, tags, place } = migrateCategories(data)
  const currency = isValidCurrency(data.currency) ? data.currency : old ? 'MXN' : DEFAULT_CURRENCY // 'MXN': lo que mostraban las versiones con categorías
  const purged = cleanMark(data.purged)
  const rates = validateRates(data.rates, currency)
  const pyramid = validatePyramid(data.pyramid)

  const seen = new Set()
  const occurrences = new Set()
  // Ids únicos y, para movimientos automáticos, una sola vez por regla + fecha de ocurrencia.
  const unique = (x) => {
    if (!x || seen.has(x.id) || (purged && x.date <= purged.to)) return false // lo borrado no vuelve por otra vía
    if (x.ruleId) {
      const k = `${x.ruleId}@${x.occurrence}`
      if (occurrences.has(k)) return false
      occurrences.add(k)
    }
    seen.add(x.id)
    return true
  }
  const expenses = (data.expenses || []).map((x) => {
    const m = normalizeMovement(x, currency)
    if (!m) return m
    const at = place(x)
    return { ...m, ...at, ...(isLink(x.debtId) ? { debtId: x.debtId } : {}), ...savingLink({ ...x, ...at }) }
  }).filter(unique)
  const extras = (data.extras || []).map((x) => {
    const m = normalizeMovement(x, currency)
    if (m) { delete m.ruleId; delete m.occurrence; if (isLink(x.investmentId)) m.investmentId = x.investmentId }
    return m
  }).filter(unique)
  let incomes = (data.incomes || []).map((x) => normalizeMovement(x, currency)).filter(unique)

  const ruleIds = new Set()
  let fixedIncomes
  if (Array.isArray(data.fixedIncomes)) {
    fixedIncomes = data.fixedIncomes.map((x) => normalizeFixedIncome(x, today, currency)).filter((r) => r && !ruleIds.has(r.id) && ruleIds.add(r.id))
  } else {
    ;({ fixedIncomes, incomes } = migrateLegacyIncome(data, incomes, today))
    fixedIncomes.forEach((r) => ruleIds.add(r.id))
  }
  const fixedExpenses = (data.fixedExpenses || []).map((x) => normalizeFixedExpense(x, today, place, currency)).filter((r) => r && !ruleIds.has(r.id) && ruleIds.add(r.id))

  return {
    currency,
    period: data.period === 'biweekly' ? 'biweekly' : 'monthly',
    budgetSplit: normalizeSplit(data.budgetSplit), // ausente o inválido (respaldos antiguos) -> 50/30/20
    fixedIncomes,
    tags: tags.list,
    expenses,
    extras,
    incomes,
    fixedExpenses,
    ...(data.currencySet === true ? { currencySet: true } : {}),
    ...(Object.keys(rates).length ? { rates } : {}),
    ...(pyramid ? { pyramid } : {}),
    ...(purged ? { purged } : {}),
  }
}
