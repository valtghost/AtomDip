// Inversiones (lógica pura, en centavos enteros). Contrato completo: docs/contratos.md.
//
// UNA SOLA FUENTE DE VERDAD PARA LOS RETORNOS. Un retorno ES un ingreso extra de Finanzas con `investmentId`: aquí no se guarda
// ninguna lista. returnsOf() la calcula, así que editar o borrar el ingreso cambia el retorno, y sincronizar dos veces no lo
// duplica. Si se borra un año, purge.js deja en la marca lo que devolvió cada inversión.
//
// COSTO. `costBasis` va en la moneda de compra y `fxRateAtBuy` (entero × 1e8, como en fx.js) queda congelado: el costo en
// moneda principal no cambia aunque cambien los tipos. Comprar NO crea un gasto por su cuenta; si el usuario lo pide, es un
// gasto normal de Ahorro / Inversión con id fijo (purchaseId), así que no se puede registrar dos veces.
//
// VALOR ACTUAL. Precio (en línea o escrito a mano, prices.js) × cantidad. Sin alguno de los dos no hay valor: nunca se supone.
// Para pasarlo a la moneda principal manda el tipo que escribió el usuario en Finanzas; sin él, el automático (finance.autoRates, que solo
// existe al calcular: withRates en prices.js) o el último que usó, el más nuevo de los dos. Siempre con su fecha.
//
// PRECIO AL COMPRAR. `buyUnitPrice` (× 1e8, en la moneda de compra y por unidad, onza o gramo según `unit`) queda congelado: es el del mercado al
// registrarla (buying.js) o el que escribió el usuario. Es informativo: el resultado se calcula siempre con el costo real.
//
// CIERRE. `finalSettlement` guarda las cifras del día en que se terminó y no cambia solo. Lo cobrado al vender entra en Finanzas
// como un ingreso extra vinculado con id fijo (settlementId). Terminada, sus datos y sus retornos no se tocan sin reabrirla.
import { fromKey, isValidKey, toKey } from './dates.js'
import { formatExact, formatMoney } from './finance.js'
import { convert, fxError, isRate, isValidCurrency, lastRate, MAX_CENTS, RATE_SCALE } from './fx.js'
import { uid } from './habits.js'
import { isLink } from './marks.js'
import { mergeById } from './merge.js'
import { m, opts, tr } from './i18n.js'

export const ASSET_TYPES = opts([['crypto', m('Cripto')], ['gold', m('Oro y metales')], ['equity', m('Acciones y ETF')], ['custom', m('Mercadería o proyecto propio')]])
export const METALS = opts([['XAU', m('Oro')], ['XAG', m('Plata')], ['XPT', m('Platino')], ['XPD', m('Paladio')]])
export const UNITS = opts([['oz', m('Onzas troy')], ['g', m('Gramos')]]) // solo metales, siempre de metal fino
export const MAX_NAME = 60
export const MAX_INVESTMENTS = 200
const MAX_ITEMS = 1000 // al leer
const SCALE = 100_000_000 // cantidades y precios: enteros × 1e8

const TYPES = new Set(ASSET_TYPES.map(([t]) => t))
const SYMBOL = { crypto: /^[A-Z0-9]{2,10}$/, equity: /^[A-Z0-9][A-Z0-9.-]{0,11}$/, gold: /^(?:XAU|XAG|XPT|XPD)$/ }

export const defaultInvestments = () => ({ items: [] })
export const settlementId = (id) => `settle.${id}`
export const purchaseId = (id) => `buy.${id}`

const oneLine = (s, max) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, max).trim() : '')
const isCents = (n) => Number.isSafeInteger(n) && n > 0 && n <= MAX_CENTS
const isSum = (n) => Number.isSafeInteger(n) && n >= 0
const isScaled = (n) => Number.isSafeInteger(n) && n > 0
const stamp = (n) => (Number.isSafeInteger(n) && n > 0 ? n : 0)

// Texto -> entero × 1e8 (cantidad o precio), o null. Como parseRate: «1.000» puede ser 1 o 1000 y se rechaza.
export function parseScaled(input) {
  const s = String(input ?? '').replace(/\s/g, '')
  const both = s.includes('.') && s.includes(',')
  const m = both ? /^(\d{1,3}(?:([.,])\d{3})+)(?!\2)[.,](\d{1,8})$/.exec(s) : /^(\d{1,8})()(?:[.,](\d{1,8}))?$/.exec(s)
  if (!m || (!both && m[3] === '000')) return null
  const n = Number(m[1].replace(/[.,]/g, '')) * SCALE + Number((m[3] || '').padEnd(8, '0'))
  return isScaled(n) ? n : null
}
export const scaledText = (n) => `${Math.floor(n / SCALE)}.${String(n % SCALE).padStart(8, '0')}`.replace(/\.?0+$/, '')

// ---------- Validación ----------

const cleanSymbol = (type, raw) => { const s = typeof raw === 'string' ? raw.trim().toUpperCase() : ''; return SYMBOL[type]?.test(s) ? s : type === 'gold' ? 'XAU' : '' }

// Precio a mano: { price (× 1e8), currency, at, per: 'unit' (de cada unidad) | 'total' (de toda la inversión) }
function validateManual(m) {
  return m && isScaled(m.price) && isValidCurrency(m.currency) && stamp(m.at) ? { price: m.price, currency: m.currency, at: m.at, per: m.per === 'total' ? 'total' : 'unit' } : undefined
}
// Cifras del cierre, en moneda principal. El resultado siempre se recalcula.
function validateFinal(f) {
  if (!f || !isSum(f.returned) || !isSum(f.proceeds) || !isCents(f.cost)) return null
  return { cost: f.cost, returned: f.returned, proceeds: f.proceeds, result: f.returned + f.proceeds - f.cost, recorded: f.recorded === true && f.proceeds > 0 }
}

function validateInvestment(x) {
  const name = oneLine(x?.name, MAX_NAME)
  if (!isLink(x?.id) || !name || !TYPES.has(x.assetType) || !isValidKey(x.buyDate) || !isCents(x.costBasis) || !isValidCurrency(x.buyCurrency) || !isValidCurrency(x.baseCurrency)) return null
  const same = x.buyCurrency === x.baseCurrency
  if ((same ? x.fxRateAtBuy !== RATE_SCALE : !isRate(x.fxRateAtBuy)) || convert(x.costBasis, x.fxRateAtBuy) == null) return null
  const symbol = cleanSymbol(x.assetType, x.symbol)
  const manual = validateManual(x.manual)
  const final = x.status === 'closed' && isValidKey(x.closedAt) && x.closedAt >= x.buyDate ? validateFinal(x.finalSettlement) : null
  return {
    id: x.id, name, assetType: x.assetType, ...(symbol ? { symbol } : {}), ...(isScaled(x.quantity) ? { quantity: x.quantity } : {}), ...(isScaled(x.buyUnitPrice) && x.assetType !== 'custom' ? { buyUnitPrice: x.buyUnitPrice } : {}), ...(x.assetType === 'gold' ? { unit: x.unit === 'g' ? 'g' : 'oz' } : {}),
    buyDate: x.buyDate, costBasis: x.costBasis, buyCurrency: x.buyCurrency, fxRateAtBuy: x.fxRateAtBuy, baseCurrency: x.baseCurrency,
    displayCurrency: isValidCurrency(x.displayCurrency) ? x.displayCurrency : x.baseCurrency, ...(manual ? { manual } : {}),
    status: final ? 'closed' : 'active', closedAt: final ? x.closedAt : '', finalSettlement: final,
    createdAt: stamp(x.createdAt), at: stamp(x.at), coreAt: stamp(x.coreAt), statusAt: stamp(x.statusAt), priceAt: stamp(x.priceAt),
  }
}

// Lanza Error si no es un objeto; lo que no valga se descarta.
export function validateInvestments(raw) {
  if (raw === undefined || raw === null) return defaultInvestments()
  if (typeof raw !== 'object' || Array.isArray(raw) || (raw.items != null && !Array.isArray(raw.items))) throw new Error(tr('Las inversiones no tienen un formato válido.'))
  const by = new Map()
  for (const x of raw.items || []) { const v = validateInvestment(x); if (v && !by.has(v.id)) by.set(v.id, v) }
  return { items: [...by.values()].sort((a, b) => (a.buyDate !== b.buyDate ? (a.buyDate < b.buyDate ? -1 : 1) : a.id < b.id ? -1 : 1)).slice(-MAX_ITEMS) }
}

// ---------- Retornos ----------

// Lo que devolvió una inversión, del más antiguo al más reciente: [{ id? (del ingreso), date, amount (moneda principal), sale? }].
// Sin id: resumen de un año borrado. sale: lo cobrado al terminarla.
export function returnsOf(finance, id) {
  const past = []
  for (let m = finance.purged; m; m = m.prev) for (const r of m.returns || []) if (r.id === id) past.push({ date: r.date, amount: r.amount, ...(r.sale ? { sale: true } : {}) })
  const now = finance.extras.filter((x) => x.investmentId === id).map((x) => ({ id: x.id, date: x.date, amount: x.amount, description: x.description, ...(x.fx ? { fx: x.fx } : {}), ...(x.id === settlementId(id) ? { sale: true } : {}) }))
  return [...past, ...now].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
}
const total = (rows) => rows.reduce((a, r) => a + r.amount, 0)

// Lo que resume purge.js de los ingresos vinculados que se van a borrar: [{ id, date, amount, sale? }].
export function returnsUpTo(finance, to) {
  const by = new Map()
  for (const x of finance.extras) {
    if (!x.investmentId || x.date > to) continue
    const sale = x.id === settlementId(x.investmentId)
    const k = `${x.date}|${x.investmentId}|${sale}`
    by.set(k, { id: x.investmentId, date: x.date, amount: (by.get(k)?.amount || 0) + x.amount, ...(sale ? { sale: true } : {}) })
  }
  return [...by.values()]
}

// Motivo por el que un ingreso extra no se puede guardar o borrar por su vínculo, o ''. prev: como estaba (null si es nuevo);
// next: como quedará (null: se borra).
export function linkError(prev, next, investments, today) {
  const find = (x) => (x?.investmentId ? investments.items.find((i) => i.id === x.investmentId) : null)
  const was = find(prev)
  const same = next && prev && ['investmentId', 'amount', 'date'].every((k) => (prev[k] || '') === (next[k] || ''))
  if (was?.status === 'closed' && !same) return tr('«{name}» está terminada: reábrela en Inversiones para cambiar sus retornos.', { name: was.name })
  if (!next?.investmentId || same) return ''
  const inv = find(next)
  if (!inv) return prev?.investmentId === next.investmentId ? '' : tr('Esa inversión ya no existe.') // vínculo con una eliminada: es un ingreso normal
  if (inv.status === 'closed') return tr('«{name}» está terminada: no admite más retornos.', { name: inv.name })
  if (next.date < inv.buyDate) return tr('Un retorno no puede ser anterior a la compra de «{name}».', { name: inv.name })
  return next.date > today ? tr('Un retorno se registra cuando ya lo recibiste: usa hoy o una fecha pasada.') : ''
}

// ---------- Cambios ----------

export const costOf = (inv) => convert(inv.costBasis, inv.fxRateAtBuy) // en moneda principal

// COSTO UNITARIO: lo pagado entre la cantidad (100 por 60 colonias → 1.67). Se deriva siempre y no se guarda; no es un precio de mercado
// ni sirve para suponer el valor actual. Dos decimales, o las tres primeras cifras que cuenten si vale menos de 1 (nunca 0.00).
// cents: en la moneda en que se quiera ver. -> { amount, digits, exact } o null si falta un dato.
export function unitCost(cents, quantity) {
  if (!isCents(cents) || !isScaled(quantity)) return null
  const [top, low] = [BigInt(cents) * BigInt(SCALE), BigInt(quantity) * 100n] // en unidades de la moneda
  let digits = 2
  if (top < low) while (digits < 18 && top * 10n ** BigInt(digits) < low * 100n) digits++
  const k = 10n ** BigInt(digits)
  const n = (top * k * 2n + low) / (low * 2n)
  return { amount: Number(n) / Number(k), digits, exact: n * low === top * k }
}
export const unitWord = (inv) => (inv.assetType !== 'gold' ? tr('por unidad') : inv.unit === 'g' ? tr('por gramo') : tr('por onza'))
export function unitCostText(cents, quantity, currency, inv = {}) {
  const u = unitCost(cents, quantity)
  return u ? `${u.exact ? '' : '≈ '}${formatExact(u.amount, currency, u.digits)} ${unitWord(inv)}` : ''
}
const FAR = '1970-01-01'

// draft: { name, assetType, symbol?, quantity? (× 1e8), unit?, buyDate, costBasis, buyCurrency?, fxRateAtBuy? (obligatorio si no es la
// principal), displayCurrency? }. Motivo por el que no vale, o ''.
export function investmentError(draft, { finance, today }) {
  const cur = draft.buyCurrency || finance.currency
  if (!oneLine(draft.name, MAX_NAME)) return tr('Escribe un nombre para la inversión.')
  if (!TYPES.has(draft.assetType)) return tr('Elige el tipo de activo.')
  if (draft.symbol && draft.assetType !== 'custom' && !SYMBOL[draft.assetType].test(String(draft.symbol).trim().toUpperCase())) return tr('Ese símbolo no es válido (ej. BTC, VOO).')
  if (draft.quantity != null && !isScaled(draft.quantity)) return tr('Escribe una cantidad mayor que cero, con un solo separador decimal, o déjala vacía.')
  if (draft.buyUnitPrice != null && !isScaled(draft.buyUnitPrice)) return tr('Escribe un precio por unidad mayor que cero, con un solo separador decimal, o déjalo vacío.')
  if (!isCents(draft.costBasis)) return tr('Escribe cuánto invertiste.')
  if (cur !== finance.currency) { const e = fxError({ amount: draft.costBasis, currency: cur, rate: draft.fxRateAtBuy }, finance.currency); if (e) return e }
  if (!isValidKey(draft.buyDate) || draft.buyDate < FAR) return tr('Elige la fecha de compra.')
  if (draft.buyDate > today) return tr('La fecha de compra no puede ser futura.')
  return draft.displayCurrency && !isValidCurrency(draft.displayCurrency) ? tr('Elige una moneda válida.') : ''
}

const CORE = ['name', 'assetType', 'symbol', 'quantity', 'unit', 'buyDate', 'costBasis', 'buyCurrency', 'fxRateAtBuy', 'displayCurrency', 'buyUnitPrice']
const PRICED = ['assetType', 'symbol', 'unit', 'buyDate', 'buyCurrency'] // si cambia uno, el precio al comprar ya no corresponde
const FREE = new Set(['name', 'displayCurrency']) // lo único que se cambia en una terminada
const settle = (draft, base) => { const buyCurrency = draft.buyCurrency || base; return { ...draft, buyCurrency, fxRateAtBuy: buyCurrency === base ? RATE_SCALE : draft.fxRateAtBuy } }

export function createInvestment(state, draft, { finance, today, now = Date.now(), id = uid() }) {
  const error = investmentError(draft, { finance, today }) || (state.items.length >= MAX_INVESTMENTS ? tr('Ya tienes {maxInvestments} inversiones.', { maxInvestments: MAX_INVESTMENTS }) : '')
  if (error) throw new Error(error)
  const core = Object.fromEntries(CORE.map((k) => [k, draft[k]]))
  return validateInvestments({ items: [...state.items, { ...settle(core, finance.currency), id, baseCurrency: finance.currency, status: 'active', createdAt: now, at: now, coreAt: now, statusAt: now }] })
}

const find = (state, id) => { const x = state.items.find((i) => i.id === id); if (!x) throw new Error(tr('Esa inversión ya no existe.')); return x }
const put = (state, inv, patch, now, kind) => { const at = Math.max(now, inv.at + 1); return validateInvestments({ items: state.items.map((x) => (x.id === inv.id ? { ...x, ...patch, at, ...(kind ? { [kind]: at } : {}) } : x)) }) }

// patch: campos de CORE. Corregir el costo o la fecha se permite mientras esté activa: es un dato que se escribe a mano.
export function editInvestment(state, id, patch, { finance, today, now = Date.now() }) {
  const inv = find(state, id)
  const keys = CORE.filter((k) => Object.hasOwn(patch, k) && patch[k] !== inv[k])
  if (!keys.length) return state
  if (inv.status === 'closed' && keys.some((k) => !FREE.has(k))) throw new Error(tr('Está terminada: reábrela para corregir sus datos.'))
  if (inv.baseCurrency !== finance.currency && keys.some((k) => !FREE.has(k))) throw new Error(tr('Se registró con {baseCurrency} como moneda principal: no se puede corregir con la actual.', { baseCurrency: inv.baseCurrency }))
  const stale = keys.some((k) => PRICED.includes(k)) && !Object.hasOwn(patch, 'buyUnitPrice')
  const next = settle({ ...Object.fromEntries(CORE.map((k) => [k, inv[k]])), ...Object.fromEntries(keys.map((k) => [k, patch[k]])), ...(stale ? { buyUnitPrice: undefined } : {}) }, inv.baseCurrency)
  const error = investmentError(next, { finance: { currency: inv.baseCurrency }, today })
  if (error) throw new Error(error)
  if (keys.includes('buyDate') && returnsOf(finance, id)[0]?.date < next.buyDate) throw new Error(tr('Ya hay retornos anteriores a esa fecha de compra.'))
  return put(state, inv, next, now, 'coreAt')
}

// Moneda en la que se ve; id null: todas. Solo cambia la vista.
export function setDisplay(state, id, currency, now = Date.now()) {
  if (!isValidCurrency(currency)) throw new Error(tr('Elige una moneda válida.'))
  return (id ? [find(state, id)] : state.items).reduce((s, x) => (x.displayCurrency === currency ? s : put(s, x, { displayCurrency: currency }, now, 'coreAt')), state)
}

// Precio a mano: { price (× 1e8), currency, per }. null lo quita.
export function setManualPrice(state, id, manual, now = Date.now()) {
  const inv = find(state, id)
  if (inv.status === 'closed') throw new Error(tr('Está terminada: ya no necesita un precio.'))
  if (manual === null) return put(state, inv, { manual: undefined }, now, 'priceAt')
  const next = validateManual({ ...manual, at: now })
  if (!next) throw new Error(tr('Escribe un precio mayor que cero, con un solo separador decimal, y su moneda.'))
  if (next.per === 'unit' && !inv.quantity) throw new Error(tr('Para un precio por unidad falta la cantidad. Añádela o escribe el valor total.'))
  return put(state, inv, { manual: next }, now, 'priceAt')
}

// ---------- Terminar ----------

export const outcomeOf = (result) => (result > 0 ? 'profit' : result < 0 ? 'loss' : 'even')
// Cuentas de un cierre antes de confirmarlo. proceeds: lo cobrado al vender o liquidar, en moneda principal (0: nada).
export function closePreview(inv, finance, proceeds = 0) {
  const cost = costOf(inv)
  const returned = total(returnsOf(finance, inv.id).filter((r) => !r.sale))
  const result = returned + proceeds - cost
  return { cost, returned, proceeds, result, outcome: outcomeOf(result) }
}
export function closeError(inv, finance, { date, proceeds }, today) {
  if (inv.status === 'closed') return tr('Esa inversión ya está terminada.')
  if (inv.baseCurrency !== finance.currency) return tr('Se registró con {baseCurrency} como moneda principal: no se puede terminar con la actual.', { baseCurrency: inv.baseCurrency })
  if (!isSum(proceeds) || proceeds > MAX_CENTS) return tr('Escribe cuánto recibiste al venderla, o 0 si no recibiste nada.')
  if (!isValidKey(date) || date > today) return tr('Elige la fecha en que terminó: hoy o una pasada.')
  const last = returnsOf(finance, inv.id).filter((r) => !r.sale).at(-1)?.date || ''
  return date < inv.buyDate ? tr('No puede terminar antes de la compra.') : date < last ? tr('No puede terminar antes de su último retorno.') : ''
}
// recorded: lo cobrado también está en Finanzas como ingreso (settlementId).
export function closeInvestment(state, id, { date, proceeds = 0, recorded = false }, { finance, today, now = Date.now() }) {
  const inv = find(state, id)
  const error = closeError(inv, finance, { date, proceeds }, today)
  if (error) throw new Error(error)
  return put(state, inv, { status: 'closed', closedAt: date, finalSettlement: { ...closePreview(inv, finance, proceeds), recorded } }, now, 'statusAt')
}
export function reopenInvestment(state, id, now = Date.now()) {
  const inv = find(state, id)
  if (inv.status !== 'closed') throw new Error(tr('Esa inversión sigue activa.'))
  return put(state, inv, { status: 'active', closedAt: '', finalSettlement: null }, now, 'statusAt')
}
// Sus ingresos se quedan en Finanzas, como ingresos extra normales.
export const removeInvestment = (state, id) => { find(state, id); return { items: state.items.filter((x) => x.id !== id) } }

// ---------- Cálculo ----------

const mulDiv = (a, b, c) => { const n = Number((BigInt(a) * BigInt(b) + BigInt(c) / 2n) / BigInt(c)); return Number.isSafeInteger(n) ? n : null }

// Tipo de hoy hacia la moneda principal: { rate, date: 'YYYY-MM-DD' o '', source: 'base'|'reference' (del usuario, manda)|'auto'|'last' } o null.
export function rateNow(finance, currency) {
  if (currency === finance.currency) return { rate: RATE_SCALE, date: '', source: 'base' }
  const ref = finance.rates?.[currency]
  if (ref) return { rate: ref.rate, date: ref.at ? toKey(new Date(ref.at)) : '', source: 'reference' }
  const last = lastRate(finance, currency)
  const auto = finance.autoRates?.[currency]
  if (auto && !(last?.date > auto.date)) return { rate: auto.rate, date: auto.date, source: 'auto' }
  return last && { ...last, source: 'last' }
}
// Cuánto se aleja el tipo manual del automático, en % (con un decimal), si pasa del 1 %; si no, 0.
export function rateGap(finance, currency) {
  const [mine, auto] = [finance.rates?.[currency]?.rate, finance.autoRates?.[currency]?.rate]
  const gap = mine && auto ? Math.round((mine / auto - 1) * 1000) / 10 : 0
  return Math.abs(gap) > 1 ? gap : 0
}
// Convierte n (centavos, o un precio × 1e8) entre dos monedas pasando por la principal. -> entero, o null si falta un tipo.
export function exchange(n, from, to, finance) {
  if (from === to) return n
  const [a, b] = [rateNow(finance, from), rateNow(finance, to)]
  if (!a || !b) return null
  const half = n < 0 ? -BigInt(b.rate) : BigInt(b.rate) // una pérdida se redondea igual que una ganancia
  const c = Number((BigInt(n) * BigInt(a.rate) * 2n + half) / (BigInt(b.rate) * 2n)) // redondeado una sola vez
  return Number.isSafeInteger(c) ? c : null
}

const FINE = 10_000
export const GRAMS_PER_OZ = 311_034_768n // onza troy: 31.1034768 g, × 1e7
// Valor de toda la inversión en la moneda del precio (centavos), o null si falta la cantidad.
// quote: { price (× 1e8), currency, per: 'unit' | 'total' }. El precio de un metal es siempre por onza troy de metal fino.
// fine: devuelve centavos × fine, para convertir sin redondear dos veces.
export function marketValue(inv, quote, fine = 1) {
  if (!quote) return null
  if (quote.per === 'total') return mulDiv(quote.price, 100 * fine, SCALE)
  if (!inv.quantity) return null
  const grams = inv.assetType === 'gold' && inv.unit === 'g'
  const top = BigInt(inv.quantity) * BigInt(quote.price) * BigInt(fine) * (grams ? 10_000_000n : 1n)
  const low = 100_000_000_000_000n * (grams ? GRAMS_PER_OZ : 1n)
  const n = Number((top + low / 2n) / low)
  return Number.isSafeInteger(n) ? n : null
}

const pct = (part, whole) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0)
const daysBetween = (a, b) => Math.max(0, Math.round((fromKey(b) - fromKey(a)) / 86_400_000))

// Todo lo que se muestra de una inversión, en moneda principal. quote: de quoteFor (prices.js) o null.
//  cost, returned · missing: lo que falta para recuperarla · recovered: llegó al costo · profit: lo devuelto por encima del costo
//  progress: 0 a 100 · value: valor de hoy o null · needs: '' | 'price' | 'quantity' | moneda sin tipo de cambio (por qué no hay valor)
//  rate: tipo usado para el valor · pnl = returned + value − cost (sin valor, solo lo devuelto: `partial`)
//  roi: pnl en % del costo · days · yearly: roi simple por año, solo desde 365 días
//  verdict: 'loss'|'even'|'profit' (terminada) | 'recovered'|'ahead'|'even'|'behind'|'unknown' (activa) | 'mismatch'
//  drift: terminada, y sus movimientos o su costo ya no son los del cierre
export function position(inv, finance, { quote = null, today }) {
  const closed = inv.status === 'closed'
  const f = inv.finalSettlement
  const rows = returnsOf(finance, inv.id)
  const cost = closed ? f.cost : costOf(inv)
  const returned = closed ? f.returned + f.proceeds : total(rows)
  const mismatch = inv.baseCurrency !== finance.currency
  const native = closed || mismatch ? null : marketValue(inv, quote)
  const fine = native == null ? null : marketValue(inv, quote, FINE)
  const exact = fine == null ? null : exchange(fine, quote.currency, finance.currency, finance)
  const value = native == null ? null : exact != null ? Math.round(exact / FINE) : exchange(native, quote.currency, finance.currency, finance)
  const needs = closed || mismatch || value != null ? '' : !quote ? 'price' : native == null ? 'quantity' : quote.currency
  const pnl = returned + (value || 0) - cost
  const roi = pct(pnl, cost)
  const days = daysBetween(inv.buyDate, closed ? inv.closedAt : today)
  const partial = !closed && value == null
  const recovered = returned >= cost
  const drift = closed && (costOf(inv) !== f.cost || total(rows.filter((r) => !r.sale)) !== f.returned || (f.recorded ? total(rows.filter((r) => r.sale)) !== f.proceeds : rows.some((r) => r.sale)))
  const verdict = mismatch ? 'mismatch' : closed ? outcomeOf(pnl) : recovered ? 'recovered' : partial ? 'unknown' : pnl > 0 ? 'ahead' : pnl < 0 ? 'behind' : 'even'
  return {
    id: inv.id, status: inv.status, currency: inv.baseCurrency, cost, returned, missing: Math.max(0, cost - returned), recovered, profit: Math.max(0, returned - cost),
    progress: Math.min(100, Math.floor((returned / cost) * 100)), value, native, needs, rate: value == null ? null : rateNow(finance, quote.currency),
    pnl, partial, roi, days, yearly: days >= 365 && !partial ? Math.round(((roi * 365) / days) * 10) / 10 : null, verdict, drift, mismatch,
  }
}

// Consolidado en moneda principal. quoteOf(inv) -> cotización o null. Las registradas con otra moneda principal no se suman (skipped).
export function portfolio(state, finance, { quoteOf = () => null, today }) {
  const out = { active: { count: 0, cost: 0, returned: 0, value: 0, pnl: 0, unpriced: 0 }, closed: { count: 0, cost: 0, returned: 0, pnl: 0, profit: 0, loss: 0, even: 0 }, skipped: 0 }
  for (const inv of state.items) {
    const p = position(inv, finance, { quote: quoteOf(inv), today })
    if (p.mismatch) { out.skipped++; continue }
    const g = out[inv.status]
    g.count++
    for (const k of ['cost', 'returned', 'pnl']) g[k] += p[k]
    if (inv.status === 'closed') g[p.verdict]++
    else if (p.value == null) g.unpriced++
    else g.value += p.value
  }
  return out
}

// ---------- Textos ----------

export function recoveryText(p) {
  const money = (c) => formatMoney(c, p.currency)
  if (!p.recovered) return tr('Te faltan {missing} para recuperar tu inversión', { missing: money(p.missing) })
  return p.profit > 0 ? tr('Inversión recuperada. Ganancia sobre el costo: {profit}', { profit: money(p.profit) }) : tr('Inversión recuperada')
}
export function resultText(result, currency) {
  return result > 0 ? tr('Profit: ganaste {result}', { result: formatMoney(result, currency) }) : result < 0 ? tr('Pérdida: {result}', { result: formatMoney(-result, currency) }) : tr('Sin ganancia ni pérdida')
}
// Solo describe lo que pasó con sus cifras: ni pronóstico ni consejo.
export function verdictText(p) {
  const money = (c) => formatMoney(Math.abs(c), p.currency)
  switch (p.verdict) {
    case 'profit': case 'loss': case 'even': return p.status === 'closed' ? resultText(p.pnl, p.currency) : tr('Hoy está en tablas: lo devuelto y su valor igualan el costo')
    case 'recovered': return p.partial ? tr('Buena hasta hoy: ya devolvió lo que costó') : p.pnl > 0 ? tr('Buena hasta hoy: ya devolvió su costo y suma {pnl} a favor', { pnl: money(p.pnl) }) : tr('Ya devolvió lo que costó')
    case 'ahead': return tr('Va a favor: {pnl} por encima del costo, contando su valor de hoy', { pnl: money(p.pnl) })
    case 'behind': return tr('Va en contra: {pnl} por debajo del costo, contando su valor de hoy', { pnl: money(p.pnl) })
    case 'mismatch': return tr('Se registró con {currency} como moneda principal: no entra en los totales', { currency: p.currency })
    default: return tr('Aún no se puede decir: falta su valor actual')
  }
}

// ---------- Unión ----------

// Cambiaron en los dos dispositivos: los datos, el estado y el precio a mano se eligen por separado (gana lo último de cada uno),
// para que corregir el nombre en uno no deshaga haberla terminado en el otro.
function join(x, y) {
  const later = (k) => { const [a, b] = [k(x), k(y)]; return a !== b ? (a > b ? x : y) : JSON.stringify(x) < JSON.stringify(y) ? x : y }
  const [core, status, price] = [later((i) => i.coreAt), later((i) => i.statusAt), later((i) => i.priceAt)]
  const m = validateInvestment({ ...core, manual: price.manual, priceAt: price.priceAt, status: status.status, closedAt: status.closedAt, finalSettlement: status.finalSettlement, statusAt: status.statusAt, at: 0 }) || core
  const last = later((i) => i.at)
  const bare = (i) => JSON.stringify({ ...i, at: 0 })
  return { ...m, at: bare(m) === bare(last) ? last.at : last.at + 1 } // una mezcla nueva es otro cambio
}
export const investmentStamp = (x) => x.at
const byId = (s) => Object.fromEntries(s.items.map((x) => [x.id, x]))
export const mergeInvestments = (a, b, base) => validateInvestments({ items: Object.values(mergeById(byId(a), byId(b), base, investmentStamp, (x, y, id) => [[id, join(x, y)]])) })
// Importar un respaldo o restaurar una copia nunca quita inversiones: se unen con las de ahora.
export const importInvestments = (current, incoming) => mergeInvestments(current, incoming, {})
