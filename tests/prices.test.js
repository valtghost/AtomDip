// Precios de mercado: respuestas no confiables, caché, límites, privacidad y de dónde sale cada precio.
import test from 'node:test'
import assert from 'node:assert/strict'
import { fetchQuote, MIN_REFRESH, quoteFor, readPrice, refreshPrices, sourceOf, statusText, TERMS, TTL, validatePrices } from '../src/lib/prices.js'
import { buildCsp } from '../csp.js'

const E8 = 100_000_000
const NOW = Date.parse('2026-12-24T15:00:00Z')
const btc = { id: 'i', name: 'Mi secreto', assetType: 'crypto', symbol: 'BTC', quantity: 5 * E8, costBasis: 123456, status: 'active' }
const gold = { ...btc, id: 'g', assetType: 'gold', symbol: 'XAU' }
const coin = (over = {}) => ({ data: { amount: '47711.04', base: 'BTC', currency: 'USD', ...over } })
const metal = (over = {}) => ({ price: 3652.84, symbol: 'XAU', currency: 'USD', updatedAt: '2026-12-24T14:59:00Z', ...over })
const reply = (body, init) => async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), init)
const get = (inv, fetchImpl, over = {}) => fetchQuote(sourceOf(inv), { fetchImpl, now: () => NOW, ...over })
const kind = (p) => p.then(() => 'ok', (e) => e.kind)

test('fuentes: solo el símbolo sale; lo propio y las acciones sin servidor no se consultan', async () => {
  let seen
  const q = await get(btc, async (url, init) => { seen = { url, init }; return new Response(JSON.stringify(coin())) })
  assert.deepEqual(q, { price: 4771104000000, currency: 'USD', at: NOW, fetchedAt: NOW, source: 'Coinbase' })
  assert.equal(seen.url, 'https://api.coinbase.com/v2/prices/BTC-USD/spot')
  assert.deepEqual([seen.init.credentials, seen.init.referrerPolicy, seen.init.redirect, seen.init.body, seen.init.headers], ['omit', 'no-referrer', 'error', undefined, undefined])
  assert.equal(sourceOf(gold).url, 'https://api.gold-api.com/price/XAU')
  assert.equal((await get(gold, reply(metal()))).at, NOW - 60_000) // la hora es la del precio, no la de la consulta
  const etf = { ...btc, assetType: 'equity', symbol: 'VOO' }
  assert.deepEqual([sourceOf(etf), sourceOf({ ...btc, assetType: 'custom' }), sourceOf({ ...btc, symbol: undefined })], [null, null, null])
  assert.equal(sourceOf(etf, { proxy: 'https://p.dev' }).url, 'https://p.dev/price?type=equity&symbol=VOO')
  const csp = buildCsp('')
  for (const inv of [btc, gold]) assert.ok(csp.includes(new URL(sourceOf(inv).url).origin))
})

test('una respuesta rara nunca se convierte en precio', async () => {
  for (const amount of ['0', '-5', 'NaN', '1e9', '', null, {}, '9'.repeat(40), Infinity, true]) assert.equal(await kind(get(btc, reply(coin({ amount })))), 'invalid', String(amount))
  for (const over of [{ base: 'ETH' }, { currency: 'EUR' }]) assert.equal(await kind(get(btc, reply(coin(over)))), 'invalid')
  for (const over of [{ price: '-1' }, { symbol: 'XAG' }, { updatedAt: undefined }, { updatedAt: 'ayer' }, { updatedAt: '2027-12-24T00:00:00Z' }, { currency: 'PEN' }]) assert.equal(await kind(get(gold, reply(metal(over)))), 'invalid')
  assert.equal(await kind(get(btc, reply('<html>'))), 'invalid')
  assert.equal(await kind(get(btc, reply({ ...coin(), pad: 'x'.repeat(9000) }))), 'invalid')
  assert.deepEqual([readPrice(1.5), readPrice(1e-12), readPrice(1e12)], [1.5 * E8, null, null])
  for (const [status, k] of [[404, 'unknown'], [429, 'rate'], [500, 'server']]) assert.equal(await kind(get(btc, reply('{}', { status }))), k)
  const hang = (_u, { signal }) => new Promise((_r, no) => signal.addEventListener('abort', () => no(new Error('x'))))
  assert.equal(await kind(get(btc, hang, { timeout: 5 })), 'timeout')
  assert.equal(await kind(get(btc, async () => { throw new TypeError('red') })), 'network')
})

test('consulta solo si se aceptó, respeta la caché y no insiste con un servicio caído', async () => {
  let calls = 0
  const fetchImpl = async (url) => { calls++; return new Response(JSON.stringify(url.includes('gold') ? metal() : coin({ base: /prices\/(\w+)-/.exec(url)[1] }))) }
  const run = (items, prices, over = {}) => refreshPrices(items, prices, { fetchImpl, now: () => NOW, ...over })
  for (const on of [null, false]) await run([btc], { on, quotes: {} })
  await run([{ ...btc, status: 'closed' }], { on: true, quotes: {} })
  assert.equal(calls, 0)
  const { quotes } = await run([btc, { ...btc, id: 'dos' }, gold], { on: true, quotes: {} })
  assert.deepEqual([calls, Object.keys(quotes)], [2, ['crypto:BTC', 'gold:XAU']])
  await run([btc, gold], { on: true, quotes })
  await run([btc, gold], { on: true, quotes }, { force: true })
  assert.equal(calls, 2)
  await run([btc], { on: true, quotes }, { force: true, now: () => NOW + MIN_REFRESH })
  await run([btc], { on: true, quotes }, { now: () => NOW + TTL })
  assert.equal(calls, 4)
  const many = Array.from({ length: 30 }, (_, i) => ({ ...btc, id: `n${i}`, symbol: `C${i}` }))
  assert.equal(Object.keys((await run(many, { on: true, quotes: {} })).quotes).length, 20)
  let tries = 0
  const down = await run([btc, { ...btc, symbol: 'ETH' }, gold], { on: true, quotes: {} }, { fetchImpl: async (u) => { if (u.includes('coinbase')) { tries++; return new Response('', { status: 429 }) } return fetchImpl(u) } })
  assert.deepEqual([tries, Object.keys(down.quotes), Object.keys(down.failed)], [1, ['gold:XAU'], ['crypto:BTC', 'crypto:ETH']])
  let left = 1
  assert.equal(Object.keys((await run([btc, gold], { on: true, quotes: {} }, { allowed: () => left-- > 0 })).quotes).length, 1) // apagarlos corta la pasada
})

test('qué precio vale: en línea reciente, último conocido con su hora, el escrito a mano, o ninguno', () => {
  const quote = { price: 100 * E8, currency: 'USD', at: NOW, fetchedAt: NOW, source: 'Coinbase' }
  const prices = { on: true, quotes: { 'crypto:BTC': quote } }
  const manual = { price: 90 * E8, currency: 'PEN', at: NOW + 1000, per: 'unit' }
  assert.equal(quoteFor(btc, prices, NOW).status, 'live')
  assert.equal(quoteFor(btc, prices, NOW + TTL).status, 'cached')
  assert.equal(quoteFor(btc, { ...prices, on: false }, NOW).status, 'cached')
  assert.equal(quoteFor({ ...btc, manual }, prices, NOW).status, 'live')
  assert.equal(quoteFor({ ...btc, manual }, prices, NOW + TTL).status, 'manual')
  assert.equal(quoteFor({ ...btc, manual: { ...manual, at: 5 } }, prices, NOW + TTL).status, 'cached')
  assert.equal(quoteFor({ ...btc, quantity: undefined, manual: { ...manual, per: 'total' } }, prices, NOW).status, 'manual')
  assert.equal(quoteFor(btc, { on: true, quotes: {} }, NOW), null)
  assert.equal(statusText(null), 'Sin precio')
  assert.match(statusText(quoteFor(btc, prices, NOW + TTL)), /^Último precio conocido · Coinbase · .*2026/)
})

test('lo guardado se valida: apagado por defecto y sin claves ni precios raros', () => {
  const empty = { on: null, terms: TERMS, key: '', quotes: {}, rates: {} }
  assert.deepEqual(validatePrices(null), empty)
  const good = { price: 1, currency: 'USD', at: 1, fetchedAt: 1, source: 'x' }
  assert.deepEqual(validatePrices({ on: 'sí', quotes: { 'crypto:BTC': good, 'x:<b>': good, 'gold:XAU': { ...good, price: -1 } } }), { ...empty, quotes: { 'crypto:BTC': good } })
  // Aceptó un aviso con menos destinos: se vuelve a preguntar. Quien los apagó sigue igual.
  assert.deepEqual([{ on: true }, { on: true, terms: TERMS }, { on: false }].map((x) => validatePrices(x).on), [null, true, false])
  const rate = { rate: 1, date: '2026-12-24', fetchedAt: 1 }
  assert.deepEqual(validatePrices({ key: 'mala clave', rates: { 'USD>PEN': rate, USD: rate, 'EUR>PEN': { ...rate, rate: 0 } } }), { ...empty, rates: { 'USD>PEN': rate } })
})
