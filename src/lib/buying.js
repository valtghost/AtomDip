// Precio por unidad en el momento de la compra y unidades que salen del monto (sin React).
//
// El precio de HOY no sirve para una compra pasada: se pide el de ese día, y también el tipo de cambio de ese día. Si una fuente no lo tiene, no
// hay precio y se le pide al usuario lo que pagó por unidad o la cantidad. Las unidades son una ESTIMACIÓN editable: la comisión y el margen de
// quien vende cambian la cantidad real.
import { exchange, GRAMS_PER_OZ, rateNow } from './investments.js'
import { fetchQuote, fetchRate, fresh, MIN_REFRESH, pastSourceOf, RATE_TTL, rateSource, sourceOf } from './prices.js'

const SCALE = 100_000_000n
const safe = (n) => { const x = Number(n); return Number.isSafeInteger(x) && x > 0 ? x : null }
const fail = (kind) => Object.assign(new Error(kind), { kind })

// Precio de una onza -> de lo que se compra (gramo u onza).
export const perUnit = (price, { assetType, unit }) => (assetType === 'gold' && unit === 'g' ? safe((BigInt(price) * 10_000_000n * 2n + GRAMS_PER_OZ) / (GRAMS_PER_OZ * 2n)) : price)

// Centavos y precio por unidad (× 1e8), en la misma moneda -> cantidad × 1e8, o null.
export function unitsFor(cents, unitPrice) {
  if (!safe(cents) || !safe(unitPrice)) return null
  const low = BigInt(unitPrice) * 100n
  return safe((BigInt(cents) * SCALE * SCALE * 2n + low) / (low * 2n))
}

const past = new Map() // lo de un día pasado no cambia: una consulta por visita
async function once(source, fetcher, net) {
  if (!past.has(source.url)) past.set(source.url, await fetcher(source, net))
  return past.get(source.url)
}

// Tipo de una moneda hacia la principal en la fecha de compra: { rate, date, source: 'reference' | 'auto' }, y { rates } si hubo que consultarlo.
// Hoy manda el del usuario; el de un día pasado no puede ser su tipo de ahora.
export async function rateAt({ currency, day, today, finance }, prices, net = {}) {
  const now = net.now || Date.now
  const source = rateSource(currency, finance.currency, day === today ? '' : day)
  if (day !== today) return { ...(await once(source, fetchRate, net)), source: 'auto', rates: {} }
  if (finance.rates?.[currency]) return { ...rateNow(finance, currency), rates: {} }
  const kept = prices.rates[source.key]
  if (fresh(kept, now(), RATE_TTL)) return { ...kept, source: 'auto', rates: {} }
  try {
    const got = await fetchRate(source, net)
    return { ...got, source: 'auto', rates: { [source.key]: got } }
  } catch (e) {
    if (e.kind === 'aborted' || !fresh(kept, now(), 3 * 86_400_000)) throw e
    return { ...kept, source: 'auto', rates: {} } // sin red: el último, de hace menos de tres días, con su fecha
  }
}

// asset: { assetType, symbol, unit }. -> { unitPrice (× 1e8, en buyCurrency y por unidad, onza o gramo), quote, fx: [{ currency, rate, date, source }],
// quotes, rates (para la caché) }. Lanza { kind }: los de fetchJson, 'nosource' o 'nopast' (sin precio de ese día).
export async function priceAtBuy({ asset, day, today, buyCurrency, finance }, prices, net = {}) {
  const now = net.now || Date.now
  const opts = { key: prices.key, ...(net.proxy === undefined ? {} : { proxy: net.proxy }) }
  const isToday = day === today
  if (!sourceOf(asset, opts)) throw fail('nosource')
  const source = isToday ? sourceOf(asset, opts) : pastSourceOf(asset, day, opts)
  if (!source) throw fail('nopast')
  const kept = isToday && prices.quotes[source.key]
  let quote
  try {
    quote = kept && fresh(kept, now(), MIN_REFRESH) ? kept : isToday ? await fetchQuote(source, net) : await once(source, fetchQuote, net)
  } catch (e) { throw !isToday && e.kind === 'unknown' ? fail('nopast') : e }
  const fx = []
  const rates = {}
  for (const c of quote.currency === buyCurrency ? [] : [quote.currency, buyCurrency]) {
    if (c === finance.currency) continue
    const { rates: got, ...r } = await rateAt({ currency: c, day, today, finance }, prices, net)
    Object.assign(rates, got)
    fx.push({ currency: c, ...r })
  }
  // Solo con los tipos de esa fecha: ni el último que se usó ni ninguna otra suposición.
  const only = { currency: finance.currency, rates: {}, expenses: [], extras: [], incomes: [], autoRates: Object.fromEntries(fx.map((r) => [r.currency, r])) }
  const price = exchange(quote.price, quote.currency, buyCurrency, only)
  const unitPrice = price && perUnit(price, asset)
  if (!unitPrice) throw fail('invalid')
  return { unitPrice, quote, fx, quotes: isToday ? { [source.key]: quote } : {}, rates }
}
