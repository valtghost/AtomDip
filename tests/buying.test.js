// Compra con precio de mercado: qué activo es, unidades desde el monto, tipo de cambio automático y resultado.
import test from 'node:test'
import assert from 'node:assert/strict'
import { forgetCoins, otherType, resolveAsset, resolveLocal } from '../src/lib/assets.js'
import { perUnit, priceAtBuy, rateAt, unitsFor } from '../src/lib/buying.js'
import { createInvestment, defaultInvestments, editInvestment, position, rateGap, rateNow, validateInvestments } from '../src/lib/investments.js'
import { currenciesFor, quoteFor, refreshPrices, sourceOf, TERMS, validatePrices, withRates } from '../src/lib/prices.js'
import { defaultFinance } from '../src/lib/finance.js'

const E8 = 100_000_000
const TODAY = '2026-12-24'
const NOW = Date.parse('2026-12-24T15:00:00Z')
const PEN = { ...defaultFinance(), currency: 'PEN' }
const on = (over = {}) => validatePrices({ on: true, terms: TERMS, ...over })
const symbolOf = (type, text) => resolveLocal(type, text)?.asset?.symbol
const kind = (p) => p.then(() => 'ok', (e) => e.kind)

// Servicios de mentira con las respuestas reales de cada uno. seen: direcciones pedidas.
function net(over = {}) {
  const seen = []
  const routes = {
    '/v2/prices/SOL-USD/spot': { data: { amount: '60', base: 'SOL', currency: 'USD' } },
    '/v2/prices/SOL-USD/spot?date=2026-06-14': { data: { amount: '68.87', base: 'SOL', currency: 'USD' } },
    '/price/XAU': { price: 3110.34768, symbol: 'XAU', currency: 'USD', updatedAt: '2026-12-24T14:59:00Z' },
    '/v2/rate/USD/PEN': { date: TODAY, base: 'USD', quote: 'PEN', rate: 3.5 },
    '/v2/rate/USD/PEN?date=2026-06-14': { date: '2026-06-14', base: 'USD', quote: 'PEN', rate: 3.393 },
    '/v2/rate/EUR/PEN': { date: TODAY, base: 'EUR', quote: 'PEN', rate: 4 },
    '/v2/rate/XAU/USD?date=2026-06-14': { date: '2026-06-12', base: 'XAU', quote: 'USD', rate: 4161.88 },
    ...over,
  }
  const fetchImpl = async (url, init) => {
    const u = new URL(url)
    seen.push(u.pathname + u.search)
    const body = routes[u.pathname + u.search]
    if (body instanceof Error) throw body
    return body ? new Response(JSON.stringify(typeof body === 'function' ? body(init) : body)) : new Response('{}', { status: 404 })
  }
  return { seen, opts: { fetchImpl, now: () => NOW, proxy: '' } }
}
const buy = (n, over = {}, prices = on()) => priceAtBuy({ asset: { assetType: 'crypto', symbol: 'SOL' }, day: TODAY, today: TODAY, buyCurrency: 'PEN', finance: PEN, ...over }, prices, n.opts)

test('nombre o símbolo, sin importar mayúsculas ni acentos', () => {
  for (const t of ['BTC', 'btc', 'bitcoin', ' BitCoin ']) assert.equal(symbolOf('crypto', t), 'BTC', t)
  for (const t of ['SOL', 'solana', 'Solana']) assert.equal(symbolOf('crypto', t), 'SOL', t)
  for (const [t, s] of [['ethereum', 'ETH'], ['ripple', 'XRP'], ['xrp', 'XRP']]) assert.equal(symbolOf('crypto', t), s)
  for (const [t, s] of [['ORO', 'XAU'], ['gold', 'XAU'], ['xau', 'XAU'], ['Plata', 'XAG'], ['silver', 'XAG']]) assert.equal(symbolOf('gold', t), s)
  for (const [t, s] of [['aapl', 'AAPL'], ['Apple', 'AAPL'], ['nvidia', 'NVDA'], ['VOO', 'VOO'], ['spy', 'SPY']]) assert.equal(symbolOf('equity', t), s)
  assert.deepEqual(otherType('crypto', 'oro'), ['gold', { symbol: 'XAU', name: 'Oro' }])
})

test('lo dudoso se pregunta y lo propio no se busca', async () => {
  assert.deepEqual([resolveLocal('crypto', 'Mi BTC de ahorro').status, resolveLocal('crypto', 'Mi BTC de ahorro').choices[0].symbol], ['choose', 'BTC'])
  assert.deepEqual(resolveLocal('equity', 'apple y nvidia').choices.map((a) => a.symbol), ['AAPL', 'NVDA'])
  for (const t of ['BTC', 'oro', 'Colonias']) assert.deepEqual([resolveLocal('custom', t), otherType('custom', t), sourceOf({ assetType: 'custom', symbol: 'BTC' })], [null, null, null])
  const list = { data: [{ code: 'BTC', name: 'Bitcoin' }, { code: 'ENS', name: 'Ethereum Name Service' }, { code: 'GRT', name: 'The Graph' }, { code: 'AAA', name: 'Doble' }, { code: 'DOBLE', name: 'Otro' }, { code: '<b>', name: 'x' }] }
  const n = net({ '/v2/currencies/crypto': list })
  forgetCoins()
  const ask = (text, type = 'crypto', key) => resolveAsset({ type, text, key }, n.opts)
  assert.equal((await ask('solana')).asset.symbol, 'SOL')
  assert.equal(n.seen.length, 0) // la tabla local no usa la red
  assert.equal((await ask('ethereum name service')).asset.symbol, 'ENS')
  assert.equal((await ask('ens')).asset.symbol, 'ENS')
  assert.deepEqual((await ask('graph')).choices.map((a) => a.symbol), ['GRT'])
  assert.deepEqual((await ask('doble')).choices.map((a) => a.symbol), ['AAA', 'DOBLE']) // símbolo de uno y nombre de otro
  assert.equal(await ask('inexistente'), null)
  assert.deepEqual(n.seen, ['/v2/currencies/crypto']) // una descarga; lo escrito no sale del navegador
  assert.equal(await ask('palantir', 'equity', ''), null) // sin clave no se pregunta
  assert.equal(n.seen.length, 1)
  forgetCoins()
})

test('acciones: solo con la clave del usuario, en una cabecera y nunca en la dirección', async () => {
  let auth
  const us = { country: 'United States', currency: 'USD', instrument_type: 'Common Stock' }
  const n = net({
    '/symbol_search?symbol=palantir&outputsize=30': { data: [{ ...us, symbol: 'PLTR', instrument_name: 'Palantir Technologies' }, { ...us, symbol: 'PLTR', instrument_name: 'Palantir Technologies' }, { ...us, country: 'Italy', symbol: '4PLTR', instrument_name: 'Palantir' }] },
    '/quote?symbol=AAPL': (init) => { auth = init.headers.Authorization; return { symbol: 'AAPL', currency: 'USD', close: '342.42999', timestamp: 1798036200, last_quote_at: 1798059540 } },
    '/time_series?symbol=AAPL&interval=1day&start_date=2026-06-15&end_date=2026-06-16': { meta: { symbol: 'AAPL', currency: 'USD' }, values: [{ datetime: '2026-06-15', close: '296.42001' }], status: 'ok' },
    '/quote?symbol=VOO': { status: 'error', code: 401, message: 'x' },
  })
  const asset = { assetType: 'equity', symbol: 'AAPL' }
  assert.deepEqual((await resolveAsset({ type: 'equity', text: 'Palantir', key: 'abc123' }, n.opts)).choices, [{ symbol: 'PLTR', name: 'Palantir Technologies' }])
  assert.equal(await kind(buy(n, { asset, buyCurrency: 'USD' })), 'nosource')
  const r = await buy(n, { asset, buyCurrency: 'USD' }, on({ key: 'abc123' }))
  assert.deepEqual([r.unitPrice, r.quote.at, auth], [34242999000, 1798059540000, 'apikey abc123'])
  assert.ok(!n.seen.some((u) => u.includes('abc123')))
  assert.equal((await buy(n, { asset, day: '2026-06-15', buyCurrency: 'USD' }, on({ key: 'abc123' }))).unitPrice, 29642001000)
  assert.equal(await kind(buy(n, { asset, day: '2026-06-13', buyCurrency: 'USD' }, on({ key: 'abc123' }))), 'nopast') // ese día no cotizó
  assert.equal(await kind(buy(n, { asset: { ...asset, symbol: 'VOO' } }, on({ key: 'abc123' }))), 'key')
})

test('S/ 300 en Solana: precio de ahora en soles, unidades y precio congelado', async () => {
  const n = net()
  const r = await buy(n)
  assert.equal(r.unitPrice, 210 * E8) // 60 USD × 3.5
  assert.deepEqual(r.fx.map((x) => [x.currency, x.rate, x.date, x.source]), [['USD', 3.5 * E8, TODAY, 'auto']])
  const quantity = unitsFor(30000, r.unitPrice)
  assert.equal(quantity, 142857143) // 300 / 210
  const s = createInvestment(defaultInvestments(), { name: 'Solana', assetType: 'crypto', symbol: 'SOL', quantity, buyUnitPrice: r.unitPrice, buyDate: TODAY, costBasis: 30000 }, { finance: PEN, today: TODAY, now: NOW, id: 'i' })
  const inv = validateInvestments(JSON.parse(JSON.stringify(s))).items[0]
  assert.equal(inv.buyUnitPrice, 210 * E8)
  // Recién comprada: en tablas. Después, con otra cotización y otro tipo, ganancia o pérdida sobre el costo real.
  const at = (price, rate) => position(inv, withRates(PEN, { rates: { 'USD>PEN': { rate: rate * E8, date: TODAY, fetchedAt: NOW } } }), { quote: { price: price * E8, currency: 'USD', per: 'unit' }, today: TODAY })
  assert.deepEqual([at(60, 3.5).value, at(60, 3.5).pnl], [30000, 0])
  assert.deepEqual([at(66, 3.5).value, at(66, 3.5).pnl, at(66, 3.5).roi, at(66, 3.5).verdict], [33000, 3000, 10, 'ahead'])
  assert.deepEqual([at(60, 2.8).value, at(60, 2.8).pnl, at(60, 2.8).roi, at(60, 2.8).verdict], [24000, -6000, -20, 'behind'])
  assert.equal(inv.fxRateAtBuy, E8) // el costo no se mueve
})

test('compra pasada: precio y tipo de ese día, o ninguno; nunca los de hoy', async () => {
  const n = net()
  const r = await buy(n, { day: '2026-06-14' })
  assert.deepEqual([r.unitPrice, r.quotes, n.seen], [Math.round(68.87 * 3.393 * E8), {}, ['/v2/prices/SOL-USD/spot?date=2026-06-14', '/v2/rate/USD/PEN?date=2026-06-14']])
  assert.equal((await buy(net(), { day: '2026-06-14', finance: { ...PEN, rates: { USD: { rate: 9 * E8, at: 1 } } } })).fx[0].source, 'auto') // el tipo manual es de ahora
  assert.equal(await kind(buy(net(), { day: '2015-01-01' })), 'nopast')
  const gold = await buy(net(), { asset: { assetType: 'gold', symbol: 'XAU', unit: 'oz' }, day: '2026-06-14', buyCurrency: 'USD' })
  assert.deepEqual([gold.unitPrice, gold.quote.source, new Date(gold.quote.at).toISOString().slice(0, 10)], [416188000000, 'Frankfurter', '2026-06-12'])
  const proxied = { ...net().opts, proxy: 'https://p.dev' }
  assert.equal(await kind(priceAtBuy({ asset: { assetType: 'equity', symbol: 'VOO' }, day: '2026-06-15', today: TODAY, buyCurrency: 'USD', finance: PEN }, on(), proxied)), 'nopast')
})

test('gramos y onzas: el precio por gramo sale de la onza troy', async () => {
  const oz = await buy(net(), { asset: { assetType: 'gold', symbol: 'XAU', unit: 'oz' }, buyCurrency: 'USD' })
  const g = await buy(net(), { asset: { assetType: 'gold', symbol: 'XAU', unit: 'g' }, buyCurrency: 'USD' })
  assert.deepEqual([oz.unitPrice, g.unitPrice], [311034768000, 100 * E8])
  assert.equal(perUnit(5, { assetType: 'crypto', unit: 'g' }), 5)
  assert.deepEqual([unitsFor(10000, 0), unitsFor(0, E8), unitsFor(null, E8), unitsFor(100_000_000, 1)], [null, null, null, null]) // la última no cabe
})

test('tipo de cambio: manda el manual, si no el automático; sin ninguno no se inventa', async () => {
  const manual = { ...PEN, rates: { USD: { rate: 3.7 * E8, at: NOW } } }
  const rates = { 'USD>PEN': { rate: 3.5 * E8, date: TODAY, fetchedAt: NOW }, 'USD>EUR': { rate: 1, date: TODAY, fetchedAt: NOW } }
  assert.deepEqual([rateNow(withRates(manual, { rates }), 'USD').source, rateNow(withRates(PEN, { rates }), 'USD')], ['reference', { rate: 3.5 * E8, date: TODAY, source: 'auto' }])
  // Manda el manual, pero se avisa si se aleja: parecería ganancia.
  assert.deepEqual([rateGap(withRates(manual, { rates }), 'USD'), rateGap(withRates({ ...PEN, rates: { USD: { rate: 3.52 * E8, at: 1 } } }, { rates }), 'USD'), rateGap(PEN, 'USD')], [5.7, 0, 0])
  const used = (date) => ({ ...PEN, extras: [{ id: 'x', date, amount: 360, fx: { amount: 100, currency: 'USD', rate: 3.6 * E8 } }] })
  assert.equal(rateNow(withRates(used('2026-12-20'), { rates }), 'USD').source, 'auto')
  assert.equal(rateNow(withRates(used('2026-12-25'), { rates }), 'USD').source, 'last')
  assert.equal(rateNow(PEN, 'USD'), null)
  const n = net()
  assert.equal((await buy(n, { finance: manual })).unitPrice, 222 * E8)
  assert.deepEqual(n.seen, ['/v2/prices/SOL-USD/spot']) // con el manual no se pregunta
  const down = net({ '/v2/rate/USD/PEN': new TypeError('red') })
  assert.equal(await kind(buy(down)), 'network')
  const old = (days) => on({ rates: { 'USD>PEN': { rate: 3.4 * E8, date: '2026-12-22', fetchedAt: NOW - days * 86_400_000 } } })
  assert.equal((await buy(down, {}, old(2))).unitPrice, 204 * E8) // sin red, el de hace poco y con su fecha
  assert.equal(await kind(buy(down, {}, old(4))), 'network')
  assert.equal((await buy(net(), { buyCurrency: 'EUR' })).unitPrice, 52.5 * E8) // 60 × 3.5 / 4
  for (const bad of [{ rate: -1 }, { rate: '1e9' }, { quote: 'USD' }, { date: 'ayer' }, { date: '2025-01-01' }]) {
    const x = net({ '/v2/rate/USD/PEN': { date: TODAY, base: 'USD', quote: 'PEN', rate: 3.5, ...bad } })
    assert.equal(await kind(rateAt({ currency: 'USD', day: TODAY, today: TODAY, finance: PEN }, on(), x.opts)), 'invalid', JSON.stringify(bad))
  }
})

test('al abrir la vista: precios y solo los tipos que faltan; nada sin aceptar ni para lo propio', async () => {
  const inv = { status: 'active', assetType: 'crypto', symbol: 'SOL', displayCurrency: 'EUR' }
  const own = { status: 'active', assetType: 'custom', symbol: 'SOL', displayCurrency: 'PEN' }
  const go = async (items, prices) => { const n = net(); const r = await refreshPrices(items, prices, { ...n.opts, base: 'PEN' }); return { r, seen: n.seen } }
  for (const x of [null, false]) assert.deepEqual((await go([inv], { ...on(), on: x })).seen, [])
  assert.deepEqual((await go([own], on())).seen, [])
  const { r, seen } = await go([inv], on())
  assert.deepEqual(seen, ['/v2/prices/SOL-USD/spot', '/v2/rate/EUR/PEN', '/v2/rate/USD/PEN'])
  assert.deepEqual(Object.keys(r.rates), ['EUR>PEN', 'USD>PEN'])
  assert.deepEqual((await go([inv], on({ quotes: r.quotes, rates: r.rates }))).seen, []) // caché
  assert.deepEqual(currenciesFor([{ ...inv, displayCurrency: 'PEN' }], r.quotes, 'PEN'), ['USD'])
  assert.equal(quoteFor(own, on({ quotes: r.quotes }), NOW), null)
  const stocks = Array.from({ length: 9 }, (_, i) => ({ ...inv, assetType: 'equity', symbol: `S${i}`, displayCurrency: 'PEN' }))
  const many = await go(stocks, on({ key: 'abc123' }))
  assert.equal(many.seen.length, 7) // cupo por minuto de la clave gratuita
})

test('editar: el precio al comprar cae si cambia lo que lo define, y lo ya registrado no se rellena solo', () => {
  const env = { finance: PEN, today: TODAY, now: NOW }
  const draft = { name: 'SOL', assetType: 'crypto', symbol: 'SOL', quantity: E8, buyUnitPrice: 210 * E8, buyDate: '2026-12-20', costBasis: 21000 }
  const s = createInvestment(defaultInvestments(), draft, { ...env, id: 'i' })
  assert.equal(editInvestment(s, 'i', { name: 'Mi SOL', costBasis: 21500 }, env).items[0].buyUnitPrice, 210 * E8)
  for (const patch of [{ buyDate: '2026-12-19' }, { symbol: 'BTC' }]) assert.equal(editInvestment(s, 'i', patch, env).items[0].buyUnitPrice, undefined)
  assert.equal(editInvestment(s, 'i', { buyDate: '2026-12-19', buyUnitPrice: 5 }, env).items[0].buyUnitPrice, 5)
  assert.throws(() => createInvestment(defaultInvestments(), { ...draft, buyUnitPrice: -1 }, { ...env, id: 'j' }), /precio por unidad/)
  const old = { ...s.items[0] }
  delete old.buyUnitPrice; delete old.quantity; delete old.symbol
  assert.deepEqual(validateInvestments({ items: [old] }).items[0], old)
  assert.equal(validateInvestments({ items: [{ ...old, assetType: 'custom', buyUnitPrice: 5 }] }).items[0].buyUnitPrice, undefined)
})
