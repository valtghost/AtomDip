// Inversiones: retornos como ingresos extra, recuperación, valor, cierre, acciones con Finanzas, sincronización y año borrado.
import test from 'node:test'
import assert from 'node:assert/strict'
import { closePreview, createInvestment, defaultInvestments, editInvestment, exchange, importInvestments, investmentError, linkError, marketValue, mergeInvestments, parseScaled, portfolio, position, purchaseId, recoveryText, removeInvestment, reopenInvestment, resultText, returnsOf, scaledText, setDisplay, setManualPrice, settlementId, closeInvestment, validateInvestments, verdictText } from '../src/lib/investments.js'
import { createInvestmentActions } from '../src/lib/useInvestments.js'
import { defaultFinance, validateFinance } from '../src/lib/finance.js'
import { cycleStats } from '../src/lib/financeStats.js'
import { baseOf, buildDoc, changedSections, isEmptyDoc, parseRow, SCHEMA, toRow } from '../src/lib/cloud/document.js'
import { createEngine } from '../src/lib/cloud/engine.js'
import { AUTH_KEY, createLocal } from '../src/lib/cloud/local.js'
import { PRICES_KEY } from '../src/lib/prices.js'
import { confirmText, purgeYear, restoreYear } from '../src/lib/purge.js'
import { yearFile } from '../src/lib/yearActions.js'
import { defaultStats } from '../src/lib/stats.js'
import { closeFinanceMonth } from '../src/lib/financeStats.js'

const TODAY = '2026-12-21'
const E8 = 100_000_000
const fin = (over = {}) => validateFinance({ ...defaultFinance(), currency: 'PEN', currencySet: true, ...over })
const make = (draft = {}, { finance = fin(), id = 'oro', now = 1, state = defaultInvestments() } = {}) => createInvestment(state, { name: 'Oro', assetType: 'gold', buyDate: '2026-11-01', costBasis: 10000, ...draft }, { finance, today: TODAY, now, id })
const ret = (id, amount, date = '2026-12-01', investmentId = 'oro') => ({ id, amount, date, description: 'Retorno', investmentId })
const at = (state, finance, quote = null) => position(state.items[0], finance, { quote, today: TODAY })
const flat = (s) => s.replace(/\u00a0/g, ' ')

test('costó S/ 100 y devolvió S/ 20: faltan 80; al llegar al costo se recupera y lo demás es ganancia', () => {
  const s = make()
  const p = at(s, fin({ extras: [ret('a', 2000)] }))
  assert.deepEqual([p.returned, p.missing, p.progress, p.recovered, p.profit], [2000, 8000, 20, false, 0])
  assert.equal(flat(recoveryText(p)), 'Te faltan S/ 80.00 para recuperar tu inversión')
  assert.equal(p.verdict, 'unknown') // sin valor actual no se dice si va bien o mal
  const almost = at(s, fin({ extras: [ret('a', 9999)] }))
  assert.deepEqual([almost.recovered, almost.missing, almost.progress], [false, 1, 99])
  const exact = at(s, fin({ extras: [ret('a', 2000), ret('b', 8000)] }))
  assert.deepEqual([exact.recovered, exact.missing, exact.profit, exact.progress, recoveryText(exact)], [true, 0, 0, 100, 'Inversión recuperada'])
  const over = at(s, fin({ extras: [ret('a', 2000), ret('b', 9500)] }))
  assert.deepEqual([over.recovered, over.profit, over.verdict], [true, 1500, 'recovered'])
  assert.match(flat(recoveryText(over)), /^Inversión recuperada\. Ganancia sobre el costo: S\/ 15\.00$/)
})

test('un retorno es el ingreso extra: editarlo o borrarlo cambia la inversión, y cuenta una sola vez en Finanzas', () => {
  const s = make()
  const f = fin({ extras: [ret('a', 2000), { id: 'suelto', amount: 500, date: '2026-12-02', description: 'x' }] })
  assert.deepEqual(returnsOf(f, 'oro').map((r) => [r.id, r.amount]), [['a', 2000]])
  assert.equal(at(s, fin({ extras: [ret('a', 3000)] })).returned, 3000)
  assert.equal(at(s, fin()).returned, 0)
  assert.ok(!('returns' in s.items[0]))
  const period = { month: '2026-12', start: '2026-12-01', end: '2026-12-31' }
  const plain = fin({ extras: [{ ...ret('a', 2000), investmentId: undefined }] })
  assert.deepEqual(cycleStats(fin({ extras: [ret('a', 2000)] }), period, TODAY), cycleStats(plain, period, TODAY))
  assert.equal(validateFinance({ ...f, extras: [{ ...ret('a', 2000), investmentId: '<img>' }] }).extras[0].investmentId, undefined)
})

test('vincular: solo a una activa, desde la compra y hasta hoy; una terminada no se falsea', () => {
  const s = make()
  const closed = closeInvestment(s, 'oro', { date: '2026-12-10', proceeds: 5000 }, { finance: fin({ extras: [ret('a', 2000)] }), today: TODAY, now: 5 })
  const err = (prev, next, st = s) => linkError(prev, next, st, TODAY)
  assert.equal(err(null, ret('a', 1)), '')
  assert.equal(err(null, { ...ret('a', 1), investmentId: undefined }), '')
  assert.match(err(null, ret('a', 1, '2026-10-31')), /anterior a la compra/)
  assert.match(err(null, ret('a', 1, '2026-12-22')), /hoy o una fecha pasada/)
  assert.match(err(null, ret('a', 1, '2026-12-01', 'otra')), /ya no existe/)
  assert.match(err(null, ret('a', 1), closed), /no admite más retornos/)
  assert.match(err(ret('a', 2000), ret('a', 2500), closed), /reábrela/)
  assert.match(err(ret('a', 2000), null, closed), /reábrela/)
  assert.equal(err(ret('a', 2000), { ...ret('a', 2000), description: 'Otro concepto' }, closed), '')
  assert.equal(err(ret('a', 2000), ret('a', 900), defaultInvestments()), '') // su inversión se eliminó: ingreso normal
})

test('valor de mercado: cantidad × precio; sin cantidad, precio o tipo de cambio no hay valor', () => {
  const quote = { price: 4000 * E8, currency: 'USD', per: 'unit' }
  const oz = make({ quantity: E8 / 100 }).items[0]
  assert.equal(marketValue(oz, quote), 4000) // 0.01 oz = USD 40
  assert.equal(marketValue(make({ quantity: 31.1034768 * E8, unit: 'g' }).items[0], quote), 400000)
  assert.equal(marketValue(make().items[0], quote), null)
  assert.equal(marketValue(make().items[0], { price: 150 * E8, currency: 'PEN', per: 'total' }), 15000)
  const s = make({ quantity: E8 / 100 })
  assert.deepEqual([at(s, fin(), quote).needs, at(s, fin(), quote).value, at(s, fin(), quote).partial], ['USD', null, true])
  assert.deepEqual([at(s, fin()).needs, at(make(), fin(), quote).needs], ['price', 'quantity'])
  const f = fin({ rates: { USD: { rate: 3.75 * E8, at: Date.parse('2026-12-20T12:00:00Z') } }, extras: [ret('a', 2000)] })
  const p = at(s, f, quote)
  assert.deepEqual([p.value, p.pnl, p.roi, p.verdict, p.rate.date], [15000, 7000, 70, 'ahead', '2026-12-20'])
  assert.match(verdictText(p), /^Va a favor/)
  assert.equal(at(s, f, { ...quote, price: 1000 * E8 }).verdict, 'behind')
})

test('moneda de consulta: convierte lo que se ve y las estadísticas siguen en la principal', () => {
  const f = fin({ rates: { USD: { rate: 4 * E8, at: 1 }, EUR: { rate: 5 * E8, at: 1 } } })
  assert.deepEqual([exchange(10000, 'USD', 'PEN', f), exchange(40000, 'PEN', 'USD', f), exchange(10000, 'EUR', 'USD', f), exchange(1, 'GBP', 'PEN', f)], [40000, 10000, 12500, null])
  const s = make({ quantity: E8 })
  const quote = { price: 50 * E8, currency: 'USD', per: 'unit' }
  const seen = setDisplay(s, null, 'EUR', 9)
  assert.equal(s.items[0].displayCurrency, 'PEN')
  assert.equal(seen.items[0].displayCurrency, 'EUR')
  assert.deepEqual(portfolio(seen, f, { quoteOf: () => quote, today: TODAY }), portfolio(s, f, { quoteOf: () => quote, today: TODAY }))
  assert.equal(portfolio(seen, f, { quoteOf: () => quote, today: TODAY }).active.value, 20000)
  assert.equal(exchange(20000, 'PEN', 'EUR', f), 4000)
})

test('compra en otra moneda: el tipo queda congelado y exige uno; otra moneda principal no se suma', () => {
  const s = make({ buyCurrency: 'USD', fxRateAtBuy: 3.8 * E8 })
  assert.equal(at(s, fin({ rates: { USD: { rate: 9 * E8, at: 1 } } })).cost, 38000)
  assert.notEqual(investmentError({ name: 'a', assetType: 'custom', buyDate: TODAY, costBasis: 1, buyCurrency: 'USD' }, { finance: fin(), today: TODAY }), '')
  const total = portfolio(s, fin({ currency: 'EUR' }), { today: TODAY })
  assert.deepEqual([total.skipped, total.active.count], [1, 0])
})

test('cierre: pérdida, tablas y ganancia; congelado, y reabrirla lo quita', () => {
  const f = fin({ extras: [ret('a', 2000)] })
  const end = (proceeds) => closeInvestment(make(), 'oro', { date: TODAY, proceeds }, { finance: f, today: TODAY, now: 5 })
  const text = (s) => flat(resultText(s.items[0].finalSettlement.result, 'PEN'))
  assert.deepEqual([end(3000), end(8000), end(9500)].map((s) => [at(s, f).verdict, text(s)]), [['loss', 'Pérdida: S/ 50.00'], ['even', 'Sin ganancia ni pérdida'], ['profit', 'Profit: ganaste S/ 15.00']])
  assert.deepEqual(closePreview(make().items[0], f, 9500), { cost: 10000, returned: 2000, proceeds: 9500, result: 1500, outcome: 'profit' })
  const closed = end(9500)
  assert.equal(at(closed, f).drift, false)
  const later = at(closed, fin())
  assert.deepEqual([later.pnl, later.drift], [1500, true]) // las cifras no cambian solas; se avisa
  assert.throws(() => editInvestment(closed, 'oro', { costBasis: 1 }, { finance: f, today: TODAY }), /reábrela/)
  assert.equal(editInvestment(closed, 'oro', { name: 'Lingote' }, { finance: f, today: TODAY }).items[0].name, 'Lingote')
  assert.equal(reopenInvestment(closed, 'oro', 9).items[0].finalSettlement, null)
  const bad = (x) => () => closeInvestment(make(), 'oro', { date: TODAY, proceeds: 0, ...x }, { finance: f, today: TODAY })
  for (const [x, re] of [[{ date: '2026-12-22' }, /hoy o una pasada/], [{ date: '2026-10-01' }, /antes de la compra/], [{ date: '2026-11-20' }, /último retorno/], [{ proceeds: -1 }, /cuánto recibiste/], [{ proceeds: 1.5 }, /cuánto recibiste/]]) assert.throws(bad(x), re)
})

test('datos dañados o de otra versión: se descarta solo lo que no vale', () => {
  const ok = make().items[0]
  const bad = [{ ...ok, id: 'a b' }, { ...ok, id: 'x1', costBasis: -5 }, { ...ok, id: 'x2', costBasis: 1.5 }, { ...ok, id: 'x3', buyDate: '2026-02-30' }, { ...ok, id: 'x4', assetType: 'nft' }, { ...ok, id: 'x5', buyCurrency: 'USD', fxRateAtBuy: 0 }, { ...ok, id: 'x6', name: ' ' }, null, 7]
  assert.deepEqual(validateInvestments({ items: [ok, ...bad, ok] }).items, [ok])
  assert.equal(validateInvestments({ items: [{ ...ok, status: 'closed', closedAt: TODAY }] }).items[0].status, 'active') // sin cifras no está terminada
  const forged = { ...ok, status: 'closed', closedAt: TODAY, finalSettlement: { cost: 10000, returned: 0, proceeds: 0, result: 999999 } }
  assert.equal(validateInvestments({ items: [forged] }).items[0].finalSettlement.result, -10000)
  assert.throws(() => validateInvestments([]))
  assert.deepEqual(['0.5', '1,25', '1.234,5', '1.000', '0', '-1', 'x', ''].map(parseScaled), [E8 / 2, 1.25 * E8, 1234.5 * E8, null, null, null, null, null])
  assert.equal(scaledText(1.25 * E8), '1.25')
})

// ---------- Acciones con Finanzas ----------

function world(finance = fin()) {
  const w = { finance, state: defaultInvestments(), refuse: '', full: false, ids: 0 }
  w.fin = () => ({
    finance: w.finance,
    saveLinked: (list, { fx, ...x }) => { if (w.refuse) return { ok: false, error: w.refuse }; const rows = w.finance[list]; const prev = rows.find((r) => r.id === x.id); const next = { ...prev, ...x, ...(fx ? { fx } : {}) }; if (fx === null) delete next.fx; w.finance = validateFinance({ ...w.finance, [list]: prev ? rows.map((r) => (r === prev ? next : r)) : [...rows, next] }); return { ok: true } },
    removeLinked: (list, id) => { if (w.refuse) return { ok: false, error: w.refuse }; w.finance = { ...w.finance, [list]: w.finance[list].filter((r) => r.id !== id) }; return { ok: true } },
  })
  w.act = createInvestmentActions({ fin: w.fin, read: () => w.state, today: () => TODAY, newId: () => `i${++w.ids}`, update: (fn) => { if (w.full) return { ok: false, error: 'lleno' }; try { w.state = fn(w.state); return { ok: true, value: w.state } } catch (e) { return { ok: false, error: e.message } } } })
  return w
}
const DRAFT = { name: 'Oro', assetType: 'gold', buyDate: '2026-11-01', costBasis: 10000 }

test('comprar: sin gasto salvo que se pida; corregir la compra corrige el gasto, y nunca hay dos', () => {
  const w = world()
  assert.equal(w.act.create(DRAFT).ok, true)
  assert.equal(w.finance.expenses.length, 0)
  const { id } = w.act.create({ ...DRAFT, buyCurrency: 'USD', fxRateAtBuy: 3.8 * E8 }, { expense: true })
  assert.deepEqual(w.finance.expenses.map((e) => [e.id, e.amount, e.block, e.fx.amount]), [[purchaseId(id), 38000, 'savings', 10000]])
  assert.equal(w.act.edit(id, { costBasis: 20000 }).ok, true)
  assert.deepEqual(w.finance.expenses.map((e) => e.amount), [76000])
  assert.equal(w.act.edit(id, { buyCurrency: 'PEN' }).ok, true)
  assert.deepEqual(w.finance.expenses.map((e) => [e.amount, e.fx]), [[20000, undefined]])
  w.full = true
  assert.equal(w.act.edit(id, { costBasis: 1 }).ok, false)
  assert.equal(w.act.create(DRAFT, { expense: true }).ok, false)
  assert.deepEqual(w.finance.expenses.map((e) => e.amount), [20000]) // si no se guarda, Finanzas queda como estaba
  assert.equal(world(defaultFinance()).act.create(DRAFT).need, 'currency')
})

test('terminar: la venta entra una sola vez como ingreso; reabrir la quita y los fallos no dejan nada a medias', () => {
  const w = world()
  const { id } = w.act.create(DRAFT)
  assert.deepEqual(w.act.close(id, { sale: { amount: 12000 } }).final, { cost: 10000, returned: 0, proceeds: 12000, result: 2000, recorded: true })
  assert.deepEqual(w.finance.extras.map((e) => [e.id, e.amount, e.investmentId]), [[settlementId(id), 12000, id]])
  assert.equal(at(w.state, w.finance).drift, false)
  assert.equal(w.act.close(id, { sale: { amount: 1 } }).ok, false)
  assert.equal(w.act.reopen(id).ok, true)
  assert.equal(w.finance.extras.length, 0)
  w.full = true
  assert.equal(w.act.close(id, { sale: { amount: 12000 } }).ok, false)
  assert.equal(w.finance.extras.length, 0)
  w.full = false
  w.refuse = 'archivado'
  assert.deepEqual(w.act.close(id, { sale: { amount: 12000 } }), { ok: false, error: 'archivado' })
  assert.equal(w.state.items[0].status, 'active')
  w.refuse = ''
  assert.equal(w.act.close(id, { sale: { fx: { amount: 1000, currency: 'USD', rate: 3.5 * E8 } } }).final.proceeds, 3500)
  assert.equal(w.act.reopen(id).ok, true)
  assert.equal(w.act.close(id, { sale: { amount: 5000 }, record: false }).final.recorded, false)
  assert.equal(w.finance.extras.length, 0)
  assert.equal(w.act.remove(id).ok, true)
})

test('eliminar una inversión deja sus ingresos en Finanzas', () => {
  const w = world(fin({ extras: [ret('a', 2000, '2026-12-01', 'i1')] }))
  w.act.create(DRAFT)
  assert.equal(w.act.remove('i1').ok, true)
  assert.deepEqual([w.state.items.length, w.finance.extras.length], [0, 1])
})

// ---------- Sincronización, respaldos y año borrado ----------

const base = (s) => Object.fromEntries(s.items.map((x) => [x.id, x.at]))

test('unir: nombre en uno y cierre en el otro se conservan; lo eliminado no vuelve; el orden no importa', () => {
  const s = make()
  const f = fin()
  const named = editInvestment(s, 'oro', { name: 'Lingote' }, { finance: f, today: TODAY, now: 10 })
  const closed = closeInvestment(s, 'oro', { date: TODAY, proceeds: 100 }, { finance: f, today: TODAY, now: 11 })
  const both = mergeInvestments(named, closed, base(s))
  assert.deepEqual([both.items[0].name, both.items[0].status], ['Lingote', 'closed'])
  assert.deepEqual(mergeInvestments(closed, named, base(s)), both)
  const gone = removeInvestment(s, 'oro')
  assert.equal(mergeInvestments(gone, s, base(s)).items.length, 0)
  assert.equal(mergeInvestments(s, gone, base(s)).items.length, 0)
  assert.equal(importInvestments(gone, s).items.length, 1) // un respaldo sí la devuelve
  const priced = setManualPrice(s, 'oro', { price: 5 * E8, currency: 'PEN', per: 'total' }, 5)
  const cleared = setManualPrice(priced, 'oro', null, 20)
  const renamed = editInvestment(priced, 'oro', { name: 'B' }, { finance: f, today: TODAY, now: 30 })
  for (const m of [mergeInvestments(cleared, renamed, base(priced)), mergeInvestments(renamed, cleared, base(priced))]) assert.deepEqual([m.items[0].name, m.items[0].manual], ['B', undefined])
})

test('nube: sección propia, ida y vuelta, y una fila de la versión anterior la deja vacía sin marcar cambios', () => {
  const doc = buildDoc({ finance: fin({ extras: [ret('a', 2000)] }), investments: make() })
  const back = parseRow(JSON.parse(JSON.stringify(toRow(doc))))
  assert.deepEqual([back.investments, back.finance.extras[0].investmentId], [doc.investments, 'oro'])
  assert.equal(isEmptyDoc(buildDoc({ investments: make() })), false)
  const { investments: _i, ...old } = toRow(doc)
  assert.deepEqual(parseRow(old).investments, defaultInvestments())
  assert.ok(SCHEMA > 10)
  assert.deepEqual(changedSections(doc, baseOf(doc, 'v')), [])
})

function device(net) {
  const map = new Map([[AUTH_KEY, JSON.stringify({ user: { id: 'ana', email: 'a@x.co' } })]])
  const store = { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => { map.set(k, String(v)) }, removeItem: (k) => map.delete(k), key: (i) => [...map.keys()][i], get length() { return map.size } }
  const local = createLocal(store, () => {})
  const engine = createEngine({ remote: net, local, canApply: () => true, timers: { setTimeout: () => 0, clearTimeout() {} } })
  return { map, local, engine, edit(fn) { local.write(fn(local.read())) }, async login() { engine.setUser('ana'); await engine.sync() } }
}
function cloud() {
  let row = null
  return {
    async head() { return row && { version: row.version, schema_version: row.schema_version } },
    async fetch() { return structuredClone(row) },
    async write(_u, doc, version, prev) { if ((row?.version ?? null) !== prev) return false; row = { data: JSON.parse(JSON.stringify(toRow(doc))), version, schema_version: SCHEMA, updated_at: '' }; return true },
  }
}

test('dos dispositivos: se unen sin preguntar, borrar no resucita y los precios guardados no salen del navegador', async () => {
  const net = cloud()
  const [a, b] = [device(net), device(net)]
  a.local.write(buildDoc({ finance: fin({ extras: [ret('a', 2000)] }), investments: make() })) // con algo más: vaciar la cuenta entera sí se pregunta
  await a.login()
  if (a.engine.state.phase === 'choice') await a.engine.resolve('local')
  await b.login()
  assert.equal(b.local.read().investments.items.length, 1)
  a.edit((d) => ({ ...d, investments: make({ name: 'BTC', assetType: 'crypto', symbol: 'BTC' }, { id: 'btc', now: 50, state: d.investments }) }))
  b.edit((d) => ({ ...d, investments: removeInvestment(d.investments, 'oro') }))
  await a.engine.sync(); await b.engine.sync(); await a.engine.sync(); await b.engine.sync()
  for (const d of [a, b]) assert.deepEqual([d.engine.state.phase, d.local.read().investments.items.map((x) => x.id)], ['synced', ['btc']])
  a.map.set(PRICES_KEY, '{"on":true,"key":"MARCA","quotes":{"crypto:BTC":{"price":1,"currency":"USD","at":1,"fetchedAt":1,"source":"MARCA"}}}')
  assert.ok(!JSON.stringify(toRow(a.local.read())).includes('MARCA'))
  a.local.forget()
  assert.equal(a.map.has(PRICES_KEY), false)
})

test('borrar un año: la inversión sigue con lo mismo devuelto, y recuperarlo no lo duplica', () => {
  const today = '2027-01-20'
  const finance = fin({ extras: [ret('a', 2000), ret('b', 1500, '2026-12-01'), ret('c', 500, '2027-01-03')], expenses: [{ id: 'g', amount: 1000, date: '2026-12-05', block: 'needs' }] })
  const stats = closeFinanceMonth(defaultStats(), { finance, today }, '2026-12', { now: 1 })
  const doc = buildDoc({ finance, stats, investments: make() })
  const file = yearFile(doc, 2026, today).text
  assert.equal(JSON.parse(file).investments.items.length, 1)
  const after = buildDoc(purgeYear(doc, { year: 2026, today, file, confirm: confirmText(2026), now: 5 }))
  assert.deepEqual(after.finance.extras.map((x) => x.id), ['c'])
  assert.deepEqual(after.finance.purged.returns, [{ id: 'oro', date: '2026-12-01', amount: 3500 }])
  const returned = (d) => position(d.investments.items[0], d.finance, { today }).returned
  assert.deepEqual([returned(doc), returned(after), returned(parseRow(JSON.parse(JSON.stringify(toRow(after))))), returned(restoreYear(after, file))], [4000, 4000, 4000, 4000])
})

test('convertir una pérdida redondea igual que una ganancia', () => {
  const f = { ...defaultFinance(), rates: { USD: { rate: 375_000_000, at: 1 } } }
  assert.deepEqual([exchange(-3000, 'PEN', 'USD', f), exchange(3000, 'PEN', 'USD', f)], [-800, 800])
})

test('sincronizar varias veces con dos dispositivos no duplica el retorno vinculado', async () => {
  const net = cloud()
  const [a, b] = [device(net), device(net)]
  a.local.write(buildDoc({ finance: fin({ extras: [ret('a', 2000)] }), investments: make() }))
  await a.login()
  if (a.engine.state.phase === 'choice') await a.engine.resolve('local')
  await b.login()
  for (let i = 0; i < 3; i++) { await a.engine.sync(); await b.engine.sync() }
  for (const d of [a, b]) {
    const doc = d.local.read()
    assert.deepEqual([doc.finance.extras.length, returnsOf(doc.finance, 'oro').map((r) => r.amount), position(doc.investments.items[0], doc.finance, { today: TODAY }).returned], [1, [2000], 2000])
  }
})

test('la compra registrada con la inversión no se duplica al sincronizar varias veces dos dispositivos', async () => {
  const net = cloud()
  const [a, b] = [device(net), device(net)]
  const w = world(fin({ extras: [ret('a', 2000)] }))
  const { id } = w.act.create(DRAFT, { id: 'fijo', expense: true })
  assert.equal(w.act.create(DRAFT, { id: 'fijo', expense: true }).id, id) // el mismo formulario otra vez
  a.local.write(buildDoc({ finance: w.finance, investments: w.state }))
  await a.login()
  if (a.engine.state.phase === 'choice') await a.engine.resolve('local')
  await b.login()
  for (let i = 0; i < 3; i++) { await a.engine.sync(); await b.engine.sync() }
  for (const d of [a, b]) {
    const doc = d.local.read()
    assert.deepEqual([doc.investments.items.map((x) => x.id), doc.finance.expenses.map((e) => [e.id, e.amount])], [['fijo'], [[purchaseId('fijo'), 10000]]])
  }
})
