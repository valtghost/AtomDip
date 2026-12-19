// Lógica pura de Finanzas (sin React ni localStorage): dinero, periodos, 50/30/20,
// filtros del historial y validación de datos. Todos los montos se manejan en CENTAVOS
// (enteros) para evitar errores de coma flotante.
import { addDays, fromKey, toKey } from './dates.js'
import { COLORS, uid } from './habits.js'

export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
export const MAX_CENTS = 100_000_000_000 // 1.000 millones de unidades

// ---------- Bloques 50 / 30 / 20 ----------

export const BLOCKS = [
  { id: 'needs', label: 'Necesidades', pct: 50, color: COLORS.sky },
  { id: 'wants', label: 'Gustos', pct: 30, color: COLORS.violet },
  { id: 'savings', label: 'Ahorro / Inversión', pct: 20, color: COLORS.emerald },
]
export const BLOCK_IDS = BLOCKS.map((b) => b.id)
export const blockOf = (id) => BLOCKS.find((b) => b.id === id) || BLOCKS[0]

// Reparte un total (centavos) en 50/30/20. La suma de las partes es exactamente el total.
export function allocate(total) {
  const needs = Math.round((total * 50) / 100)
  const wants = Math.round((total * 30) / 100)
  return { needs, wants, savings: total - needs - wants }
}

// ---------- Dinero ----------

// Convierte texto escrito por el usuario a centavos. Acepta "1234", "1234.5", "1,234.50",
// "1.234,50", "1234,5". Devuelve null si no es un monto válido (no admite negativos).
export function parseAmount(input) {
  if (input == null) return null
  const s = String(input).trim().replace(/[\s$€]/g, '')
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

export const CURRENCIES = ['MXN', 'USD', 'EUR', 'COP', 'ARS', 'CLP', 'PEN', 'GTQ', 'BOB', 'UYU', 'PYG', 'DOP', 'CRC', 'VES']
const LOCALES = { MXN: 'es-MX', USD: 'es-US', EUR: 'es-ES', COP: 'es-CO', ARS: 'es-AR', CLP: 'es-CL', PEN: 'es-PE', GTQ: 'es-GT', BOB: 'es-BO', UYU: 'es-UY', PYG: 'es-PY', DOP: 'es-DO', CRC: 'es-CR', VES: 'es-VE' }

export function isValidCurrency(code) {
  if (typeof code !== 'string' || !/^[A-Z]{3}$/.test(code)) return false
  try {
    new Intl.NumberFormat('es', { style: 'currency', currency: code })
    return true
  } catch {
    return false
  }
}

const fmtCache = new Map()
export function formatMoney(cents, currency = 'MXN') {
  const key = currency
  let f = fmtCache.get(key)
  if (!f) {
    try {
      f = new Intl.NumberFormat(LOCALES[currency] || 'es', { style: 'currency', currency, minimumFractionDigits: 2, maximumFractionDigits: 2 })
    } catch {
      f = new Intl.NumberFormat('es', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    }
    fmtCache.set(key, f)
  }
  return f.format((cents || 0) / 100)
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
  const month = s.toLocaleDateString('es', { month: 'long' })
  const cap = month.charAt(0).toUpperCase() + month.slice(1)
  if (p.type === 'monthly') return `${cap} ${s.getFullYear()}`
  return `${s.getDate()}–${e.getDate()} ${cap.slice(0, 3)} ${s.getFullYear()}`
}

// El ingreso fijo se guarda como MENSUAL. Una quincena recibe la mitad
// (la 1.ª quincena redondea hacia abajo y la 2.ª se queda el centavo sobrante).
export function incomeFor(monthly, p) {
  if (p.type !== 'biweekly') return monthly
  const first = Math.floor(monthly / 2)
  return p.half === 1 ? first : monthly - first
}

// ---------- Resumen de un periodo ----------

export function periodSummary(state, p) {
  const fixed = incomeFor(state.incomeMonthly, p)
  const extras = state.extras.filter((x) => inPeriod(x.date, p))
  const expenses = state.expenses.filter((x) => inPeriod(x.date, p))
  const extraTotal = sumCents(extras)
  const total = fixed + extraTotal
  const alloc = allocate(total)
  const blockByCat = new Map(state.categories.map((c) => [c.id, c.block]))
  const spentBy = { needs: 0, wants: 0, savings: 0 }
  for (const e of expenses) spentBy[blockByCat.get(e.categoryId) || 'needs'] += e.amount
  const spent = sumCents(expenses)
  return {
    fixed,
    extraTotal,
    total,
    spent,
    available: total - spent,
    extras,
    expenses,
    blocks: BLOCKS.map((b) => ({ ...b, assigned: alloc[b.id], spent: spentBy[b.id], remaining: alloc[b.id] - spentBy[b.id] })),
  }
}

// ---------- Historial ----------

const norm = (s) => s.toLocaleLowerCase('es').normalize('NFD').replace(/[\u0300-\u036f]/g, '')

// filters: { from, to, kind: 'expenses'|'extras'|'all', categoryId, block, query }
export function filterMovements(state, { from = '', to = '', kind = 'expenses', categoryId = '', block = '', query = '' } = {}) {
  const q = norm(query.trim())
  const catById = new Map(state.categories.map((c) => [c.id, c]))
  const matchText = (x, extra = '') => !q || norm(`${x.description} ${extra}`).includes(q)

  const expenses = kind === 'extras' ? [] : state.expenses.filter((x) => {
    const cat = catById.get(x.categoryId)
    return inRange(x.date, from, to) &&
      (!categoryId || x.categoryId === categoryId) &&
      (!block || cat?.block === block) &&
      matchText(x, cat?.name || '')
  })
  // Los ingresos extra no tienen categoría ni bloque: se ocultan si se filtra por ellos.
  const extras = kind === 'expenses' || categoryId || block ? [] : state.extras.filter((x) => inRange(x.date, from, to) && matchText(x, 'ingreso extra'))
  return { expenses, extras }
}

// Agrupa gastos por categoría: [{ category, total, count, pct }] de mayor a menor.
export function groupByCategory(expenses, categories) {
  const total = sumCents(expenses)
  const map = new Map()
  for (const e of expenses) {
    const g = map.get(e.categoryId) || { total: 0, count: 0 }
    g.total += e.amount
    g.count += 1
    map.set(e.categoryId, g)
  }
  const catById = new Map(categories.map((c) => [c.id, c]))
  return [...map.entries()]
    .map(([id, g]) => ({ category: catById.get(id) || { id, name: 'Sin categoría', color: 'slate', block: 'needs' }, ...g, pct: total ? (g.total / total) * 100 : 0 }))
    .sort((a, b) => b.total - a.total)
}

// Movimientos en orden cronológico (más recientes primero).
export const byDateDesc = (a, b) => (a.date === b.date ? (b.createdAt || 0) - (a.createdAt || 0) : a.date < b.date ? 1 : -1)

// ---------- Datos por defecto y validación ----------

export const seedCategories = () => [
  { id: uid(), name: 'Renta / Servicios', color: 'sky', block: 'needs' },
  { id: uid(), name: 'Comida', color: 'teal', block: 'needs' },
  { id: uid(), name: 'Transporte', color: 'slate', block: 'needs' },
  { id: uid(), name: 'Antojos', color: 'rose', block: 'wants' },
  { id: uid(), name: 'Salidas', color: 'violet', block: 'wants' },
  { id: uid(), name: 'Ahorro', color: 'emerald', block: 'savings' },
  { id: uid(), name: 'Inversión', color: 'amber', block: 'savings' },
]

export const defaultFinance = () => ({
  currency: 'MXN',
  period: 'monthly',
  incomeMonthly: 0,
  categories: seedCategories(),
  expenses: [],
  extras: [],
})

const isCents = (n) => Number.isSafeInteger(n) && n > 0 && n <= MAX_CENTS
const isId = (x) => typeof x === 'string' && x.trim() !== ''
const cleanText = (s, max) => (typeof s === 'string' ? s.trim().slice(0, max) : '')

function normalizeMovement(x) {
  if (!x || typeof x !== 'object' || !isId(x.id) || !isCents(x.amount) || typeof x.date !== 'string' || !DATE_RE.test(x.date)) return null
  return { id: x.id, amount: x.amount, date: x.date, description: cleanText(x.description, 120), createdAt: Number.isFinite(x.createdAt) ? x.createdAt : 0 }
}

// Valida y normaliza los datos de Finanzas. Lanza Error si la estructura no sirve;
// descarta movimientos inválidos y reasigna gastos huérfanos a una categoría "Otros".
export function validateFinance(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Los datos de finanzas tienen un formato inválido.')
  for (const k of ['categories', 'expenses', 'extras']) {
    if (data[k] != null && !Array.isArray(data[k])) throw new Error(`Finanzas: "${k}" debe ser una lista.`)
  }

  const ids = new Set()
  let categories = (data.categories || [])
    .filter((c) => c && typeof c === 'object' && isId(c.id) && cleanText(c.name, 40) && !ids.has(c.id) && ids.add(c.id))
    .map((c) => ({ id: c.id, name: cleanText(c.name, 40), color: COLORS[c.color] ? c.color : 'slate', block: BLOCK_IDS.includes(c.block) ? c.block : 'needs' }))
  if (!categories.length) categories = seedCategories() // siempre debe existir al menos una

  const seen = new Set()
  const unique = (x) => x && !seen.has(x.id) && seen.add(x.id)
  let expenses = (data.expenses || []).map((x) => {
    const m = normalizeMovement(x)
    return m && { ...m, categoryId: isId(x.categoryId) ? x.categoryId : '' }
  }).filter(unique)
  const extras = (data.extras || []).map(normalizeMovement).filter(unique)

  const catIds = new Set(categories.map((c) => c.id))
  if (expenses.some((e) => !catIds.has(e.categoryId))) {
    let other = categories.find((c) => c.name.toLowerCase() === 'otros')
    if (!other) {
      other = { id: uid(), name: 'Otros', color: 'slate', block: 'needs' }
      categories = [...categories, other]
    }
    expenses = expenses.map((e) => (catIds.has(e.categoryId) ? e : { ...e, categoryId: other.id }))
  }

  const income = data.incomeMonthly
  return {
    currency: isValidCurrency(data.currency) ? data.currency : 'MXN',
    period: data.period === 'biweekly' ? 'biweekly' : 'monthly',
    incomeMonthly: Number.isSafeInteger(income) && income >= 0 && income <= MAX_CENTS ? income : 0,
    categories,
    expenses,
    extras,
  }
}
