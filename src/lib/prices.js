// Precios de mercado (sin React). Solo se piden con Inversiones abierta y si el usuario lo aceptó. Contrato: docs/contratos.md.
//
// FUENTES (verificadas el 24-12-2026; sin clave y con CORS abierto):
//  - Cripto: GET https://api.coinbase.com/v2/prices/<SÍMBOLO>-USD/spot -> { data: { amount: "47711.04", base, currency } }
//    https://docs.cdp.coinbase.com/coinbase-app/track-apis/prices · no lleva hora: vale la de la consulta.
//  - Oro y metales: GET https://api.gold-api.com/price/<XAU|XAG|XPT|XPD> -> { price, currency, symbol, updatedAt }, por onza
//    https://gold-api.com/docs · anuncian 6 peticiones por segundo y sus términos avisan de bloqueos: aquí van de una en una.
//  - Acciones y ETF: no hay una fuente fiable sin clave. Precio a mano o un servidor propio (VITE_PRICES_URL, fijada al
//    compilar porque la CSP también se fija ahí): GET <url>/price?type=equity&symbol=VOO -> { symbol, price, currency, at? }.
//    La clave de ese proveedor vive en ese servidor, nunca en la app.
//
// PRIVACIDAD. La petición lleva solo el símbolo: ni nombres, ni cantidades, ni montos, ni cookies. Pero dice a ese servicio (con
// la IP) qué activos se consultan, así que está apagado hasta que el usuario lo acepta y se puede apagar.
//
// NADA INVENTADO. Una respuesta que no sea exactamente la esperada se descarta y queda el último precio conocido, con su hora.
import { PRICE_HOSTS } from '../../csp-hosts.js'
import { isValidCurrency } from './fx.js'
import { cleanProxyUrl } from './dipas/providers/config.js'

export const PRICES_KEY = 'atomdip:prices:v1' // solo en este navegador: no se sincroniza ni va en los respaldos
export const TTL = 10 * 60_000 // «en vivo» durante 10 minutos; hasta entonces no se vuelve a pedir
export const MIN_REFRESH = 60_000 // al pulsar «Actualizar»
export const TIMEOUT = 8_000
export const MAX_BYTES = 4_096
export const MAX_PER_PASS = 20
const SCALE = 100_000_000
const MAX_QUOTES = 100
const [CRYPTO, METALS] = PRICE_HOSTS

export const PRICES_URL = cleanProxyUrl(import.meta.env?.VITE_PRICES_URL, { dev: !!import.meta.env?.DEV })

// ---------- Qué se consulta ----------

// Fuente de una inversión: { key, url, name, read(json) -> { price, currency, at? } } o null (sin símbolo o sin fuente).
export function sourceOf(inv, { proxy = PRICES_URL } = {}) {
  const { assetType: type, symbol } = inv
  if (!symbol) return null
  const key = `${type}:${symbol}`
  if (type === 'crypto') return { key, name: 'Coinbase', url: `${CRYPTO}/v2/prices/${encodeURIComponent(symbol)}-USD/spot`, read: (j) => (j?.data?.base === symbol && j.data.currency === 'USD' ? { price: j.data.amount, currency: 'USD' } : null) }
  if (type === 'gold') return { key, name: 'gold-api.com', url: `${METALS}/price/${encodeURIComponent(symbol)}`, read: (j) => (j?.symbol === symbol && j.currency === 'USD' && j.updatedAt ? { price: j.price, currency: 'USD', at: j.updatedAt } : null) }
  if (type === 'equity' && proxy) return { key, name: new URL(proxy).hostname, url: `${proxy}/price?type=equity&symbol=${encodeURIComponent(symbol)}`, read: (j) => (j?.symbol === symbol ? { price: j.price, currency: j.currency, ...(j.at ? { at: j.at } : {}) } : null) }
  return null
}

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

// ---------- Red ----------

const fail = (kind) => Object.assign(new Error(kind), { kind })

// Lee como mucho MAX_BYTES, aunque el servidor no diga cuánto envía.
async function readText(res) {
  if (Number(res.headers?.get?.('content-length')) > MAX_BYTES) throw fail('invalid')
  const reader = res.body?.getReader?.()
  if (!reader) { const t = await res.text(); if (t.length > MAX_BYTES) throw fail('invalid'); return t }
  const decoder = new TextDecoder()
  let text = ''
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return text + decoder.decode()
    size += value.length
    if (size > MAX_BYTES) { reader.cancel().catch(() => {}); throw fail('invalid') }
    text += decoder.decode(value, { stream: true })
  }
}

// Lanza { kind: 'network' | 'timeout' | 'rate' | 'unknown' (ese símbolo no existe) | 'invalid' | 'server' | 'aborted' }.
export async function fetchQuote(source, { fetchImpl = globalThis.fetch, now = Date.now, timeout = TIMEOUT, signal } = {}) {
  const ctl = new AbortController()
  let late = false
  const timer = setTimeout(() => { late = true; ctl.abort() }, timeout)
  const stop = () => ctl.abort()
  signal?.addEventListener('abort', stop)
  if (signal?.aborted) stop()
  try {
    const res = await fetchImpl(source.url, { method: 'GET', credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', cache: 'no-store', signal: ctl.signal })
    if (!res.ok) throw fail(res.status === 404 || res.status === 400 ? 'unknown' : res.status === 429 ? 'rate' : 'server')
    let json
    const text = await readText(res)
    try { json = JSON.parse(text) } catch { throw fail('invalid') }
    const quote = readQuote(source, json, now())
    if (!quote) throw fail('invalid')
    return quote
  } catch (e) {
    throw e?.kind ? e : fail(late ? 'timeout' : signal?.aborted ? 'aborted' : 'network')
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', stop)
  }
}

// ---------- Guardado ----------

// { on: null (aún no eligió: no se consulta nada) | true | false, quotes: { 'crypto:BTC': { price, currency, at, fetchedAt, source } } }
export function validatePrices(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  const isTime = (n) => Number.isSafeInteger(n) && n > 0
  const list = Object.entries(src.quotes && typeof src.quotes === 'object' ? src.quotes : {})
    .filter(([k, q]) => /^(?:crypto|gold|equity):[A-Z0-9.-]{1,12}$/.test(k) && Number.isSafeInteger(q?.price) && q.price > 0 && isValidCurrency(q.currency) && isTime(q.at) && isTime(q.fetchedAt))
    .map(([k, q]) => [k, { price: q.price, currency: q.currency, at: q.at, fetchedAt: q.fetchedAt, source: typeof q.source === 'string' ? q.source.slice(0, 80) : '' }])
    .sort((a, b) => b[1].fetchedAt - a[1].fetchedAt).slice(0, MAX_QUOTES)
  return { on: typeof src.on === 'boolean' ? src.on : null, quotes: Object.fromEntries(list) }
}
export function loadPrices(store = localStorage) {
  try { return validatePrices(JSON.parse(store.getItem(PRICES_KEY) || 'null')) } catch { return validatePrices(null) }
}
// Es solo una caché: si no cabe, no pasa nada.
export function savePrices(prices, store = localStorage) { try { store.setItem(PRICES_KEY, JSON.stringify(prices)) } catch {} }

const fresh = (q, now, ttl = TTL) => !!q && now - q.fetchedAt >= 0 && now - q.fetchedAt < ttl

// Pide lo que falte, de una en una. items: inversiones. force: el usuario pulsó «Actualizar».
// allowed(): se consulta antes de cada petición (apagar los precios corta la pasada). -> { quotes: solo las nuevas, failed: { clave: tipo de error } }
export async function refreshPrices(items, prices, { force = false, now = Date.now, allowed = () => true, proxy, ...net } = {}) {
  const out = { quotes: {}, failed: {} }
  if (prices.on !== true) return out
  const wanted = new Map()
  for (const inv of items) { const s = inv.status === 'active' && sourceOf(inv, proxy === undefined ? {} : { proxy }); if (s && !fresh(prices.quotes[s.key], now(), force ? MIN_REFRESH : TTL)) wanted.set(s.key, s) }
  const down = new Set()
  for (const s of [...wanted.values()].slice(0, MAX_PER_PASS)) {
    if (!allowed() || net.signal?.aborted) break
    if (down.has(s.name)) { out.failed[s.key] = 'network'; continue }
    try { out.quotes[s.key] = await fetchQuote(s, { now, ...net }) } catch (e) {
      if (e.kind === 'aborted') break
      out.failed[s.key] = e.kind
      if (e.kind !== 'unknown' && e.kind !== 'invalid') down.add(s.name) // no responde o pide parar: no se insiste en esta pasada
    }
  }
  return out
}

// ---------- Qué precio vale ----------

// La cotización que se usa para una inversión, siempre con su procedencia y su hora, o null:
// { price, currency, per, at, source, status: 'live' (hace menos de 10 min) | 'cached' (último conocido) | 'manual' }.
// Manda el precio en línea reciente; si no lo hay, el más nuevo entre el último conocido y el escrito a mano.
export function quoteFor(inv, prices, now = Date.now()) {
  const source = inv.status === 'active' ? sourceOf(inv, { proxy: 'https://x.invalid' }) : null
  const q = source && prices.quotes[source.key]
  const online = q && { price: q.price, currency: q.currency, per: 'unit', at: q.at, source: q.source, status: prices.on === true && fresh(q, now) ? 'live' : 'cached' }
  const manual = inv.manual && inv.status === 'active' ? { ...inv.manual, source: '', status: 'manual' } : null
  if (!online || !manual) return online || manual || null
  // Sin cantidad, el precio por unidad no da un valor: entonces vale el total escrito a mano.
  if (!inv.quantity && manual.per === 'total') return manual
  return online.status === 'live' || online.at >= manual.at ? online : manual
}

const when = (t) => new Date(t).toLocaleString('es', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
export function statusText(quote) {
  if (!quote) return 'Sin precio'
  if (quote.status === 'manual') return `Precio escrito por ti · ${when(quote.at)}`
  return quote.status === 'live' ? `En línea · ${quote.source} · ${when(quote.at)}` : `Último precio conocido · ${quote.source} · ${when(quote.at)}`
}
export const FAIL_TEXT = {
  network: 'Sin conexión con el servicio de precios.', timeout: 'El servicio de precios tardó demasiado.', rate: 'El servicio de precios pide esperar un momento.',
  unknown: 'Ese símbolo no está en el servicio de precios: revísalo o escribe el precio.', invalid: 'El servicio de precios respondió algo que no se entiende.', server: 'El servicio de precios no está disponible.',
}
export const PRICE_NOTICE = 'Para ver precios actuales, tu navegador consulta a Coinbase (cripto) y a gold-api.com (metales) solo al abrir Inversiones. Reciben el símbolo del activo y tu dirección IP; nunca tus montos, cantidades ni nombres. Puedes apagarlo cuando quieras.'
