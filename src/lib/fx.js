// Multidivisa (lógica pura, en centavos enteros).
//
// `amount` es SIEMPRE el monto en la moneda base (finance.currency): todas las sumas de la app ya están
// consolidadas. Lo que se pagó o cobró en otra moneda añade `fx: { amount, currency, rate, est? }`: monto original,
// moneda y tipo de cambio de ESA operación, congelados. Sin `fx`, el movimiento es en la moneda base (así son todos
// los datos anteriores: no hay nada que migrar).
//
// Es lo mismo que guardar { amount, currency, exchangeRateToBase, baseAmount } en cada operación, y moneyOf devuelve esos
// cuatro datos con esos nombres; en el almacenamiento `amount` sigue siendo el de la base para no cambiar lo ya guardado.
//
// TIPO DE CAMBIO: unidades de moneda base por 1 unidad de la otra, como entero × 1e8. Lo escribe el usuario; la app
// no lo inventa ni lo busca (salvo Inversiones, con permiso: prices.js), solo puede proponer uno (suggestRate): el de referencia que escribió en los ajustes de
// Finanzas (finance.rates) o, sin él, el último que usó. Proponer no cambia ninguna operación ya guardada.
//
// MOVIMIENTOS AUTOMÁTICOS: el ingreso, gasto fijo o suscripción en otra moneda guarda su propio `fx` con el tipo que
// dio el usuario. Cada cargo lo copia con `est: true` («por confirmar»): cuenta desde ya con ese tipo y
// confirmRate lo sustituye por el real. Cambiar el tipo de la regla solo vale para los próximos.
import { tr } from './i18n.js'
export const RATE_SCALE = 100_000_000
export const MAX_RATE = 1_000_000 * RATE_SCALE
export const MAX_CENTS = 100_000_000_000 // 1.000 millones de unidades
export const MAIN_CURRENCIES = ['PEN', 'USD']

export function isValidCurrency(code) {
  if (typeof code !== 'string' || !/^[A-Z]{3}$/.test(code)) return false
  try {
    new Intl.NumberFormat('es', { style: 'currency', currency: code })
    return true
  } catch {
    return false
  }
}

const isCents = (n) => Number.isSafeInteger(n) && n > 0 && n <= MAX_CENTS
export const isRate = (r) => Number.isSafeInteger(r) && r > 0 && r <= MAX_RATE

// Texto -> tipo entero, o null. Un solo separador es siempre el decimal («3.75», «3,75»); con los dos, el último
// («4,120.50»). «4.000» podría ser 4 o 4000: se rechaza en vez de adivinar.
export function parseRate(input) {
  const s = String(input ?? '').replace(/\s/g, '')
  const both = s.includes('.') && s.includes(',')
  const m = both ? /^(\d{1,3}(?:([.,])\d{3})+)(?!\2)[.,](\d{1,8})$/.exec(s) : /^(\d{1,7})()(?:[.,](\d{1,8}))?$/.exec(s)
  if (!m || (!both && m[3] === '000')) return null
  const rate = Number(m[1].replace(/[.,]/g, '')) * RATE_SCALE + Number((m[3] || '').padEnd(8, '0'))
  return isRate(rate) ? rate : null
}

// Tipo como texto editable: 375000000 -> «3.75».
export const rateText = (rate) => `${Math.floor(rate / RATE_SCALE)}.${String(rate % RATE_SCALE).padStart(8, '0')}`.replace(/\.?0+$/, '')

// Centavos de la otra moneda -> centavos de la base, redondeado al más cercano (medio, hacia arriba). null si no cabe.
// BigInt: el producto pasa de lo que un número puede guardar exacto.
export function convert(cents, rate) {
  if (!isCents(cents) || !isRate(rate)) return null
  const scale = BigInt(RATE_SCALE)
  const out = Number((BigInt(cents) * BigInt(rate) + scale / 2n) / scale)
  return isCents(out) ? out : null
}

// fx guardado y coherente con `amount`, o undefined: el monto base manda siempre y nunca se recalcula al leer.
export function normalizeFx(fx, amount, base, { est = false } = {}) {
  if (!fx || typeof fx !== 'object' || !isValidCurrency(fx.currency) || fx.currency === base || convert(fx.amount, fx.rate) !== amount) return undefined
  return { amount: fx.amount, currency: fx.currency, rate: fx.rate, ...(est && fx.est === true ? { est: true } : {}) }
}

// Motivo por el que { amount, currency, rate } no vale, o ''.
export function fxError({ amount, currency, rate } = {}, base) {
  if (!isValidCurrency(currency)) return tr('Elige una moneda válida.')
  if (currency === base) return tr('Esa ya es tu moneda principal: no lleva tipo de cambio.')
  if (!isCents(amount)) return tr('Escribe un monto mayor que cero.')
  if (!isRate(rate)) return tr('Escribe el tipo de cambio: cuántos {base} fue 1 {currency}.', { base, currency })
  return convert(amount, rate) == null ? tr('Ese monto no se puede representar en tu moneda principal. Revisa el tipo de cambio.') : ''
}

// Lo que hay que guardar al crear o editar un movimiento o una regla (item: solo lo que cambia).
//  fx: { amount, currency, rate } -> calcula `amount` · fx: null -> pasa a la moneda base
//  sin fx: si cambia el monto base de algo que estaba en otra moneda, deja de estarlo (ya no correspondería).
export function settleMoney(item, prev) {
  if (item.fx) return { ...item, amount: convert(item.fx.amount, item.fx.rate), fx: { amount: item.fx.amount, currency: item.fx.currency, rate: item.fx.rate } }
  if (item.fx === null) return { ...item, fx: undefined }
  return prev?.fx && item.amount !== undefined && item.amount !== prev.amount ? { ...item, fx: undefined } : item
}

// Los cuatro datos de cualquier movimiento o regla: monto original, moneda, tipo de cambio (número: 3.75) y monto en
// moneda base. rate: el mismo tipo como entero exacto. est: por confirmar.
export function moneyOf(x, base) {
  const { amount, currency, rate, est = false } = x.fx || { amount: x.amount, currency: base, rate: RATE_SCALE }
  return { amount, currency, exchangeRateToBase: rate / RATE_SCALE, baseAmount: x.amount, rate, est }
}

const movements = (f) => [...f.expenses, ...f.extras, ...f.incomes]

// Último tipo que el usuario usó con esa moneda, para proponerlo: { rate, date } o null. Los «por confirmar» no cuentan.
export function lastRate(finance, currency) {
  const x = movements(finance).filter((m) => m.fx?.currency === currency && !m.fx.est).reduce((a, b) => (!a || b.date > a.date || (b.date === a.date && b.createdAt > a.createdAt) ? b : a), null)
  return x ? { rate: x.fx.rate, date: x.date } : null
}

// ---------- Tipos de referencia ----------
// finance.rates: { USD: { rate, at } }, editables a mano. Solo rellenan el campo de una operación nueva.

export function validateRates(raw, base) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  return Object.fromEntries(Object.keys(src).sort().filter((c) => c !== base && isValidCurrency(c) && isRate(src[c]?.rate)).slice(0, 40)
    .map((c) => [c, { rate: src[c].rate, at: Number.isSafeInteger(src[c].at) && src[c].at > 0 ? src[c].at : 0 }]))
}
// -> { rate, source: 'reference' | 'last', date? } o null
export function suggestRate(finance, currency) {
  const ref = finance.rates?.[currency]
  if (ref) return { rate: ref.rate, source: 'reference' }
  const last = lastRate(finance, currency)
  return last && { ...last, source: 'last' }
}

// Cargos automáticos con el tipo por confirmar, los más recientes primero: [{ list, x }].
export const pendingRates = (finance) => ['expenses', 'incomes'].flatMap((list) => finance[list].filter((x) => x.fx?.est).map((x) => ({ list, x }))).sort((a, b) => (a.x.date < b.x.date ? 1 : -1))
// Cambio que confirma (o corrige) el tipo de uno de ellos: para saveExpense / saveIncomeMovement.
export const confirmRate = (x, rate = x.fx.rate) => ({ id: x.id, fx: { amount: x.fx.amount, currency: x.fx.currency, rate } })

// Total de una lista: `base`, consolidado; `by`, lo que hubo en cada moneda original y su equivalente.
export function byCurrency(list, base) {
  const map = new Map()
  for (const x of list) {
    const m = moneyOf(x, base)
    const g = map.get(m.currency) || { currency: m.currency, amount: 0, base: 0, count: 0 }
    map.set(m.currency, { ...g, amount: g.amount + m.amount, base: g.base + m.baseAmount, count: g.count + 1 })
  }
  return { base: list.reduce((a, x) => a + x.amount, 0), by: [...map.values()].sort((a, b) => b.base - a.base) }
}

// Saldo de cada moneda por separado en un periodo { start, end } (sin él, todo), la base primero. Nunca suma dos monedas:
// in, out y net van en la suya; baseNet, en la base con el tipo guardado en cada operación. La suma de baseNet es
// siempre el Disponible del periodo (periodSummary.available).
// -> [{ currency, in, out, net, baseIn, baseOut, baseNet }]
export function balances(finance, { start = '', end = '' } = {}) {
  const inside = (l) => l.filter((x) => (!start || x.date >= start) && (!end || x.date <= end))
  const map = new Map([[finance.currency, { currency: finance.currency, in: 0, out: 0, baseIn: 0, baseOut: 0 }]])
  const add = (list, side, baseSide) => {
    for (const x of inside(list)) {
      const m = moneyOf(x, finance.currency)
      const g = map.get(m.currency) || { currency: m.currency, in: 0, out: 0, baseIn: 0, baseOut: 0 }
      map.set(m.currency, { ...g, [side]: g[side] + m.amount, [baseSide]: g[baseSide] + m.baseAmount })
    }
  }
  add([...finance.incomes, ...finance.extras], 'in', 'baseIn')
  add(finance.expenses, 'out', 'baseOut')
  return [...map.values()].map((g) => ({ ...g, net: g.in - g.out, baseNet: g.baseIn - g.baseOut }))
}

// ---------- Moneda base ----------

export const hasMoney = (f) => [f.expenses, f.extras, f.incomes, f.fixedIncomes, f.fixedExpenses].some((l) => l.length > 0)

// La moneda base es obligatoria: hasta elegirla (al crear la cuenta o la primera vez que se abre Finanzas) no se guarda
// ningún monto. `currencySet` lo recuerda. Quien ya tenía montos ya la eligió con ellos.
export const needsBaseCurrency = (f) => !f.currencySet && !f.purged && !hasMoney(f)

// Cambiarla nunca convierte lo guardado:
//  'free'    aún no hay montos
//  'relabel' hay montos: solo se puede decir que YA estaban en esa moneda (corrige la etiqueta, exige confirmarlo)
//  'blocked' hay operaciones con tipo de cambio o un año borrado, que dependen de la moneda actual
export function currencyChange(f, to) {
  if (to === f.currency) return 'same'
  if (f.purged || [...movements(f), ...f.fixedIncomes, ...f.fixedExpenses].some((x) => x.fx)) return 'blocked'
  return hasMoney(f) ? 'relabel' : 'free'
}

// ---------- Dipas ----------

const WORDS = [['USD', /\bd[oó]lar(?:es)?\b|\bdollars?\b|\busd\b|us\$/i], ['PEN', /\bsoles\b|\bpen\b|s\/\.?\s*\d/i], ['EUR', /\beuros?\b|\beur\b|€/i]]
// Moneda distinta de la base nombrada en un mensaje con un monto, o ''. Dipas trabaja solo en la moneda base: sin esto,
// «gasté 20 dólares» se registraría como 20 soles.
export const foreignIn = (text, base) => (/\d/.test(text || '') ? WORDS.find(([c, re]) => c !== base && re.test(text))?.[0] || '' : '')
