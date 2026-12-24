// Precios de mercado (sin React). Solo se piden con Inversiones abierta y si el usuario lo aceptó. Contrato: docs/contratos.md.
//
// FUENTES (verificadas el 24-12-2026 con peticiones reales; CORS abierto):
//  - Cripto: GET https://api.coinbase.com/v2/prices/<SÍMBOLO>-USD/spot[?date=AAAA-MM-DD] -> { data: { amount, base, currency } }, sin clave.
//    https://docs.cdp.coinbase.com/coinbase-app/track-apis/prices · no lleva hora: vale la de la consulta.
//  - Oro y metales, hoy: GET https://api.gold-api.com/price/<XAU|XAG|XPT|XPD> -> { price, currency, symbol, updatedAt }, por onza, sin clave.
//    https://gold-api.com/docs · anuncian 6 peticiones por segundo y sus términos avisan de bloqueos: aquí van de una en una.
//  - Tipos de cambio y metales de un día pasado: GET https://api.frankfurter.dev/v2/rate/<DE>/<A>[?date=] -> { date, base, quote, rate }, sin
//    clave ni cuota (https://frankfurter.dev). Mezcla tipos de referencia de bancos centrales; incluye PEN. No es el tipo de una casa de cambio.
//  - Acciones y ETF: no hay una fuente fiable sin clave. Con la clave gratuita del propio usuario, https://api.twelvedata.com (8 créditos por
//    minuto y 800 al día, EE. UU.); la clave va en una cabecera, nunca en la dirección. O un servidor propio (VITE_PRICES_URL, fijada al
//    compilar porque la CSP también se fija ahí): GET <url>/price?type=equity&symbol=VOO -> { symbol, price, currency, at? }.
//
// PRIVACIDAD. Las peticiones llevan solo símbolo, monedas y, en una compra pasada, su fecha; en acciones, también lo escrito en Nombre
// para buscarlo. Nunca cantidades, montos ni cookies. Dicen a ese servicio (con la IP) qué activos se consultan, así que todo está apagado
// hasta que el usuario lo acepta y se puede apagar. TERMS sube si cambian los destinos: se vuelve a preguntar.
//
// NADA INVENTADO. Una respuesta que no sea exactamente la esperada se descarta y queda el último precio conocido, con su hora.
import { PRICE_HOSTS } from '../../csp-hosts.js'
import { isRate, isValidCurrency } from './fx.js'
import { cleanProxyUrl } from './dipas/providers/config.js'
import { m, tr, locale } from './i18n.js'

export const PRICES_KEY = 'atomdip:prices:v1' // solo en este navegador: no se sincroniza ni va en los respaldos
export const TTL = 10 * 60_000 // «en vivo» durante 10 minutos; hasta entonces no se vuelve a pedir
export const MIN_REFRESH = 60_000 // al pulsar «Actualizar»
export const TIMEOUT = 8_000
export const MAX_BYTES = 4_096
export const MAX_PER_PASS = 20
export const RATE_TTL = 6 * 3600_000 // los tipos de referencia cambian pocas veces al día
export const TERMS = 2
const MAX_KEYED = 7 // acciones por pasada con la clave gratuita (8 créditos por minuto)
const MAX_RATES = 60
const DAY = 86_400_000
const SCALE = 100_000_000
const MAX_QUOTES = 100
export const [CRYPTO, METALS, FX, STOCKS] = PRICE_HOSTS

export const PRICES_URL = cleanProxyUrl(import.meta.env?.VITE_PRICES_URL, { dev: !!import.meta.env?.DEV })

// ---------- Qué se consulta ----------

export const quoteKey = ({ assetType, symbol }) => (symbol && assetType !== 'custom' ? `${assetType}:${symbol}` : '')
export const stockHeaders = (key) => ({ Authorization: `apikey ${key}` })
const noon = (day) => Date.parse(`${day}T12:00:00Z`)
// Fecha de un tipo o precio de referencia: la pedida o, si ese día no hubo, la última anterior (como mucho una semana).
const near = (date, day) => /^\d{4}-\d{2}-\d{2}$/.test(date) && date <= day && noon(day) - noon(date) <= 7 * DAY

// Fuente de una inversión: { key, url, name, headers?, read(json) -> { price, currency, at? } } o null (sin símbolo o sin fuente).
// key: clave de Twelve Data del usuario.
export function sourceOf(inv, { proxy = PRICES_URL, key: secret = '' } = {}) {
  const { assetType: type, symbol } = inv
  const key = quoteKey(inv)
  if (!key) return null
  if (type === 'crypto') return { key, name: 'Coinbase', url: `${CRYPTO}/v2/prices/${encodeURIComponent(symbol)}-USD/spot`, read: (j) => (j?.data?.base === symbol && j.data.currency === 'USD' ? { price: j.data.amount, currency: 'USD' } : null) }
  if (type === 'gold') return { key, name: 'gold-api.com', url: `${METALS}/price/${encodeURIComponent(symbol)}`, read: (j) => (j?.symbol === symbol && j.currency === 'USD' && j.updatedAt ? { price: j.price, currency: 'USD', at: j.updatedAt } : null) }
  if (proxy) return { key, name: new URL(proxy).hostname, url: `${proxy}/price?type=equity&symbol=${encodeURIComponent(symbol)}`, read: (j) => (j?.symbol === symbol ? { price: j.price, currency: j.currency, ...(j.at ? { at: j.at } : {}) } : null) }
  if (secret) return { key, name: 'Twelve Data', headers: stockHeaders(secret), url: `${STOCKS}/quote?symbol=${encodeURIComponent(symbol)}`, read: (j) => (j?.symbol === symbol ? { price: j.close, currency: j.currency, at: (j.last_quote_at || j.timestamp) * 1000 } : null) }
  return null
}

// Lo mismo, de un día pasado, o null si ninguna fuente lo da. El de acciones viene ajustado por divisiones (splits): las unidades que salen
// de él son las de hoy.
export function pastSourceOf(inv, day, { proxy = PRICES_URL, key: secret = '' } = {}) {
  const now = sourceOf(inv, { proxy, key: secret })
  if (!now) return null
  const { assetType: type, symbol } = inv
  if (type === 'crypto') return { ...now, url: `${now.url}?date=${day}`, read: (j) => { const q = now.read(j); return q && { ...q, at: noon(day) } } }
  if (type === 'gold') return { ...rateSource(symbol, 'USD', day), key: now.key, read: (j) => (j?.base === symbol && j.quote === 'USD' && near(j.date, day) ? { price: j.rate, currency: 'USD', at: noon(j.date) } : null) }
  if (proxy) return null
  const next = new Date(noon(day) + DAY).toISOString().slice(0, 10)
  return { ...now, url: `${STOCKS}/time_series?symbol=${encodeURIComponent(symbol)}&interval=1day&start_date=${day}&end_date=${next}`, read: (j) => { const v = j?.values?.find((x) => x?.datetime === day); return v && j.meta?.symbol === symbol ? { price: v.close, currency: j.meta.currency, at: noon(day) } : null } }
}

// Tipo de cambio: cuántos `to` es 1 `from`. day: de un día pasado.
export const rateSource = (from, to, day = '') => ({ key: `${from}>${to}`, name: 'Frankfurter', url: `${FX}/v2/rate/${from}/${to}${day ? `?date=${day}` : ''}`, from, to, day })

// Número o texto decimal positivo -> entero × 1e8, o null.
export function readPrice(x) {
  if (typeof x !== 'number' && !(typeof x === 'string' && /^\d{1,12}(?:\.\d{1,30})?$/.test(x))) return null
  const n = Math.round(Number(x) * SCALE)
  return Number.isSafeInteger(n) && n > 0 ? n : null
}

// Respuesta de la fuente -> { price, currency, at, fetchedAt, source } o null si no es de fiar.
export function readQuote(source, json, now = Date.now()) {
  let raw = null
  try { raw = source.read(json) } catch {}
  const price = raw && readPrice(raw.price)
  if (!price || !isValidCurrency(raw.currency)) return null
  const at = raw.at === undefined ? now : typeof raw.at === 'string' ? Date.parse(raw.at) : raw.at
  if (!Number.isSafeInteger(at) || at <= 0 || at > now + TTL) return null
  return { price, currency: raw.currency, at: Math.min(at, now), fetchedAt: now, source: source.name }
}

// Respuesta de rateSource -> { rate (× 1e8), date, fetchedAt } o null.
export function readRate({ from, to, day }, json, now = Date.now()) {
  const rate = json?.base === from && json.quote === to ? readPrice(json.rate) : null
  const top = day || new Date(now + DAY).toISOString().slice(0, 10) // en la zona horaria del servicio puede ser ya mañana
  return isRate(rate) && near(json.date, top) ? { rate, date: json.date, fetchedAt: now } : null
}

// ---------- Red ----------

const fail = (kind) => Object.assign(new Error(kind), { kind })

// Lee como mucho MAX_BYTES, aunque el servidor no diga cuánto envía.
async function readText(res, max) {
  if (Number(res.headers?.get?.('content-length')) > max) throw fail('invalid')
  const reader = res.body?.getReader?.()
  if (!reader) { const t = await res.text(); if (t.length > max) throw fail('invalid'); return t }
  const decoder = new TextDecoder()
  let text = ''
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return text + decoder.decode()
    size += value.length
    if (size > max) { reader.cancel().catch(() => {}); throw fail('invalid') }
    text += decoder.decode(value, { stream: true })
  }
}

// Twelve Data avisa de sus errores en el cuerpo, a veces con estado 200.
const kindOf = (status, headers) => (status === 404 || status === 400 ? 'unknown' : status === 429 ? 'rate' : headers && (status === 401 || status === 403) ? 'key' : 'server')

// source: { url, headers?, max? }. Lanza { kind: 'network' | 'timeout' | 'rate' | 'unknown' (ese símbolo no existe) | 'key' (clave rechazada)
// | 'invalid' | 'server' | 'aborted' }.
export async function fetchJson(source, { fetchImpl = globalThis.fetch, timeout = TIMEOUT, signal } = {}) {
  const ctl = new AbortController()
  let late = false
  const timer = setTimeout(() => { late = true; ctl.abort() }, timeout)
  const stop = () => ctl.abort()
  signal?.addEventListener('abort', stop)
  if (signal?.aborted) stop()
  try {
    const res = await fetchImpl(source.url, { method: 'GET', ...(source.headers ? { headers: source.headers } : {}), credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', cache: 'no-store', signal: ctl.signal })
    if (!res.ok) throw fail(kindOf(res.status, source.headers))
    let json
    const text = await readText(res, source.max || MAX_BYTES)
    try { json = JSON.parse(text) } catch { throw fail('invalid') }
    if (json?.status === 'error') throw fail(kindOf(json.code, source.headers))
    return json
  } catch (e) {
    throw e?.kind ? e : fail(late ? 'timeout' : signal?.aborted ? 'aborted' : 'network')
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', stop)
  }
}
async function fetchAs(read, source, { now = Date.now, ...net } = {}) {
  const out = read(source, await fetchJson(source, net), now())
  if (!out) throw fail('invalid')
  return out
}
export const fetchQuote = (source, net) => fetchAs(readQuote, source, net)
export const fetchRate = (source, net) => fetchAs(readRate, source, net)

// ---------- Guardado ----------

export const isStockKey = (k) => typeof k === 'string' && /^[A-Za-z0-9]{4,64}$/.test(k)
// { on: null (aún no eligió: no se consulta nada) | true | false, terms, key (de Twelve Data; solo aquí), quotes: { 'crypto:BTC': { price, currency,
//   at, fetchedAt, source } }, rates: { 'USD>PEN': { rate, date, fetchedAt } } }
export function validatePrices(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  const isTime = (n) => Number.isSafeInteger(n) && n > 0
  const list = Object.entries(src.quotes && typeof src.quotes === 'object' ? src.quotes : {})
    .filter(([k, q]) => /^(?:crypto|gold|equity):[A-Z0-9.-]{1,12}$/.test(k) && Number.isSafeInteger(q?.price) && q.price > 0 && isValidCurrency(q.currency) && isTime(q.at) && isTime(q.fetchedAt))
    .map(([k, q]) => [k, { price: q.price, currency: q.currency, at: q.at, fetchedAt: q.fetchedAt, source: typeof q.source === 'string' ? q.source.slice(0, 80) : '' }])
    .sort((a, b) => b[1].fetchedAt - a[1].fetchedAt).slice(0, MAX_QUOTES)
  const rates = Object.entries(src.rates && typeof src.rates === 'object' ? src.rates : {})
    .filter(([k, r]) => /^[A-Z]{3}>[A-Z]{3}$/.test(k) && isRate(r?.rate) && /^\d{4}-\d{2}-\d{2}$/.test(r.date) && isTime(r.fetchedAt))
    .map(([k, r]) => [k, { rate: r.rate, date: r.date, fetchedAt: r.fetchedAt }])
    .sort((a, b) => b[1].fetchedAt - a[1].fetchedAt).slice(0, MAX_RATES)
  // Quien aceptó un aviso anterior (menos destinos) vuelve a elegir; quien los apagó sigue igual.
  const on = src.on === false ? false : src.on === true && src.terms === TERMS ? true : null
  return { on, terms: TERMS, key: isStockKey(src.key) ? src.key : '', quotes: Object.fromEntries(list), rates: Object.fromEntries(rates) }
}
export function loadPrices(store = localStorage) {
  try { return validatePrices(JSON.parse(store.getItem(PRICES_KEY) || 'null')) } catch { return validatePrices(null) }
}
// Es solo una caché: si no cabe, no pasa nada.
export function savePrices(prices, store = localStorage) { try { store.setItem(PRICES_KEY, JSON.stringify(prices)); return true } catch { return false } }

export const fresh = (q, now, ttl = TTL) => !!q && now - q.fetchedAt >= 0 && now - q.fetchedAt < ttl

// Monedas cuyo tipo hace falta para valorar y mostrar estas inversiones. También las que tienen un tipo manual: manda el del usuario, pero si se
// aleja del de referencia hay que decirlo (rateGap), porque esa diferencia parecería ganancia.
export function currenciesFor(items, quotes, base) {
  const used = items.flatMap((i) => [i.displayCurrency, i.status === 'active' && quotes[quoteKey(i)]?.currency, i.status === 'active' && i.manual?.currency])
  return [...new Set(used)].filter((c) => c && c !== base).sort()
}

// Pide lo que falte, de una en una. items: inversiones. force: el usuario pulsó «Actualizar». base: moneda principal, para pedir también los tipos de cambio.
// allowed(): se consulta antes de cada petición (apagar los precios corta la pasada).
// -> { quotes, rates: solo lo nuevo, failed: { clave: tipo de error } }
export async function refreshPrices(items, prices, { force = false, now = Date.now, allowed = () => true, proxy, base, ...net } = {}) {
  const out = { quotes: {}, rates: {}, failed: {} }
  if (prices.on !== true) return out
  const wanted = new Map()
  for (const inv of items) { const s = inv.status === 'active' && sourceOf(inv, { key: prices.key, ...(proxy === undefined ? {} : { proxy }) }); if (s && !fresh(prices.quotes[s.key], now(), force ? MIN_REFRESH : TTL)) wanted.set(s.key, s) }
  const down = new Set()
  // false: hay que cortar la pasada.
  const ask = async (s, fetcher, into) => {
    if (!allowed() || net.signal?.aborted) return false
    if (down.has(s.name)) { out.failed[s.key] = 'network'; return true }
    try { into[s.key] = await fetcher(s, { now, ...net }) } catch (e) {
      if (e.kind === 'aborted') return false
      out.failed[s.key] = e.kind
      if (e.kind !== 'unknown' && e.kind !== 'invalid') down.add(s.name) // no responde o pide parar: no se insiste en esta pasada
    }
    return true
  }
  // Primero lo que lleva más tiempo sin precio: así, con más activos que cupo, todos avanzan.
  const age = (s) => prices.quotes[s.key]?.fetchedAt || 0
  let keyed = 0
  for (const s of [...wanted.values()].sort((a, b) => age(a) - age(b)).slice(0, MAX_PER_PASS)) {
    if (s.headers && ++keyed > MAX_KEYED) { out.failed[s.key] = 'rate'; continue }
    if (!await ask(s, fetchQuote, out.quotes)) return out
  }
  if (!base) return out
  for (const c of currenciesFor(items, { ...prices.quotes, ...out.quotes }, base).slice(0, 10)) {
    const s = rateSource(c, base)
    if (!fresh(prices.rates?.[s.key], now(), force ? MIN_REFRESH : RATE_TTL) && !await ask(s, fetchRate, out.rates)) return out
  }
  return out
}

// Finanzas con los tipos automáticos hacia su moneda principal, solo para calcular (rateNow en investments.js); nunca se guarda.
export function withRates(finance, prices) {
  const end = `>${finance.currency}`
  return { ...finance, autoRates: Object.fromEntries(Object.entries(prices.rates || {}).filter(([k]) => k.endsWith(end)).map(([k, r]) => [k.slice(0, 3), r])) }
}

// ---------- Qué precio vale ----------

// La cotización que se usa para una inversión, siempre con su procedencia y su hora, o null:
// { price, currency, per, at, source, status: 'live' (hace menos de 10 min) | 'cached' (último conocido) | 'manual' }.
// Manda el precio en línea reciente; si no lo hay, el más nuevo entre el último conocido y el escrito a mano.
export function quoteFor(inv, prices, now = Date.now()) {
  const q = inv.status === 'active' ? prices.quotes[quoteKey(inv)] : null
  const online = q && { price: q.price, currency: q.currency, per: 'unit', at: q.at, source: q.source, status: prices.on === true && fresh(q, now) ? 'live' : 'cached', ...(q.fetchedAt - q.at > 3600_000 ? { late: true } : {}) }
  const manual = inv.manual && inv.status === 'active' ? { ...inv.manual, source: '', status: 'manual' } : null
  if (!online || !manual) return online || manual || null
  // Sin cantidad, el precio por unidad no da un valor: entonces vale el total escrito a mano.
  if (!inv.quantity && manual.per === 'total') return manual
  return online.status === 'live' || online.at >= manual.at ? online : manual
}

const when = (t) => new Date(t).toLocaleString(locale(), { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
export function statusText(quote) {
  if (!quote) return tr('Sin precio')
  if (quote.status === 'manual') return tr('Precio escrito por ti · {at}', { at: when(quote.at) })
  if (quote.late) return tr('Último precio publicado · {source} · {at}', { source: quote.source, at: when(quote.at) }) // mercado cerrado
  return quote.status === 'live' ? tr('En línea · {source} · {at}', { source: quote.source, at: when(quote.at) }) : tr('Último precio conocido · {source} · {at}', { source: quote.source, at: when(quote.at) })
}
export const FAIL_TEXT = {
  get network() { return tr('Sin conexión con el servicio de precios.') }, get timeout() { return tr('El servicio de precios tardó demasiado.') }, get rate() { return tr('El servicio de precios pide esperar un momento.') }, get key() { return tr('Twelve Data rechazó tu clave: revísala.') },
  get unknown() { return tr('Ese símbolo no está en el servicio de precios: revísalo o escribe el precio.') }, get invalid() { return tr('El servicio de precios respondió algo que no se entiende.') }, get server() { return tr('El servicio de precios no está disponible.') },
}
export const PRICE_NOTICE = m('Para calcular solo, tu navegador consulta a Coinbase (cripto), gold-api.com (metales), Frankfurter (tipos de cambio) y, si pones tu clave, Twelve Data (acciones), solo con Inversiones abierta o al añadir una. Reciben tu dirección IP, el activo, las monedas y la fecha de compra; Twelve Data, también el nombre que escribas de una acción. Nunca tus montos ni cantidades. Puedes apagarlo cuando quieras.')
