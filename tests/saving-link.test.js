// Ahorro / Inversión: un solo bloque; dentro, cada gasto puede decir si fue ahorro o inversión y a qué se vincula.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { defaultFinance, periodOf, periodSummary, validateFinance } from '../src/lib/finance.js'
import { savingLink } from '../src/lib/marks.js'
import { createGoal, defaultGoals, goalsUndone, resolveGoals, savingProgress } from '../src/lib/goals.js'
import { createInvestment, defaultInvestments, position, purchaseId, returnsOf } from '../src/lib/investments.js'
import { createInvestmentActions } from '../src/lib/useInvestments.js'
import { cycleStats } from '../src/lib/financeStats.js'
import { fromKey } from '../src/lib/dates.js'
import { buildDoc, checkedRow, emptyDoc, fingerprint, parseRow, processedOf } from '../src/lib/cloud/document.js'

const today = '2026-12-24'
const fin = (expenses = []) => validateFinance({ ...defaultFinance(), currency: 'PEN', currencySet: true, extras: [{ id: 's', amount: 100000, date: '2026-12-01', description: 'Pago' }], expenses })
const spend = (id, amount, x = {}) => ({ id, amount, date: '2026-12-20', block: 'savings', tag: '', description: '', createdAt: 1, ...x })
const goal = (title, x = {}, state = defaultGoals()) => createGoal(state, { title, type: 'saving', amount: 10000, targetDate: '2027-06-01', ...x }, { today: '2026-12-01', now: 5 })
const [viaje, casa] = [goal('Viaje').items[0], goal('Casa').items[0]]

let vite
before(async () => { vite = await createServer({ server: { middlewareMode: true, ws: false, watch: null }, appType: 'custom', logLevel: 'silent', optimizeDeps: { noDiscovery: true, include: [] } }) })
after(() => vite.close())
const load = async (file, name = 'default') => (await vite.ssrLoadModule(file))[name]

test('subtipo y vínculo: solo en su bloque, solo los que corresponden, y nunca inventados', () => {
  assert.deepEqual(savingLink({ block: 'savings', subtype: 'savings', goalId: viaje.id, investmentId: 'i1' }), { subtype: 'savings', goalId: viaje.id })
  assert.deepEqual(savingLink({ block: 'savings', subtype: 'investment', goalId: viaje.id, investmentId: 'i1' }), { subtype: 'investment', investmentId: 'i1' })
  for (const x of [{ block: 'wants', subtype: 'savings' }, { block: 'savings', subtype: 'savings', debtId: 'd1' }, { block: 'savings', subtype: 'otro' }, { block: 'savings', goalId: viaje.id, investmentId: 'i1' }]) assert.deepEqual(savingLink(x), {})
  assert.deepEqual(savingLink({ block: 'savings', subtype: 'savings', goalId: null }), { subtype: 'savings' })
  const old = fin([spend('a', 100)]).expenses[0]
  assert.ok(!('subtype' in old) && !('goalId' in old))
})

test('Estadísticas y presupuesto: ahorro, inversión y lo no clasificado suman en el mismo bloque', () => {
  const plain = [spend('a', 3000), spend('b', 5000, { tag: 'BITCOIN' }), spend('c', 2000, { tag: 'oro' })]
  const split = [plain[0], { ...plain[1], subtype: 'investment', investmentId: 'i1' }, { ...plain[2], subtype: 'savings', goalId: viaje.id }]
  const sum = (rows) => periodSummary(fin(rows), periodOf('monthly', fromKey(today)), today)
  assert.deepEqual(sum(split).blocks, sum(plain).blocks)
  assert.equal(sum(split).blocks.length, 3)
  assert.equal(sum(split).blocks.find((b) => b.id === 'savings').spent, 10000)
  const stats = (rows) => { const s = cycleStats(fin(rows), { start: '2026-12-01', end: '2026-12-31', month: '2026-12' }, today); return [s.pct, s.blocks] }
  const strip = (x) => JSON.stringify(x)
  assert.equal(strip(stats(split)), strip(stats(plain)))
})

test('metas: lo vinculado suma solo a la suya; sin vínculo, como siempre; una inversión, solo a la que pide su etiqueta', () => {
  const saved = (g, rows) => savingProgress(g, fin(rows), today).saved
  const linked = [spend('a', 4000, { subtype: 'savings', goalId: viaje.id })]
  assert.deepEqual([saved(viaje, linked), saved(casa, linked)], [4000, 0])
  const free = [spend('a', 4000), spend('b', 1000, { subtype: 'savings' })]
  assert.deepEqual([saved(viaje, free), saved(casa, free)], [5000, 5000])
  const invest = [spend('a', 4000, { subtype: 'investment', tag: 'Inversión' })]
  const tagged = goal('Cartera', { tag: 'inversión' }).items[0]
  assert.deepEqual([saved(viaje, invest), saved(tagged, invest)], [0, 4000])
  assert.equal(saved(tagged, linked), 0)
  assert.equal(saved(viaje, [spend('a', 4000, { subtype: 'savings', goalId: viaje.id, tag: 'otra' })]), 4000)
})

test('avisa si editar un ahorro deja sin cumplir una meta ya cumplida', () => {
  const goals = { items: [viaje, casa] }
  const f = fin([spend('a', 10000)])
  assert.ok(resolveGoals(goals, f, today).items.every((g) => g.state === 'done'))
  assert.deepEqual(goalsUndone(goals, f, spend('a', 10000, { subtype: 'savings', goalId: viaje.id }), today), ['Casa'])
  assert.deepEqual(goalsUndone(goals, f, spend('a', 12000), today), [])
})

test('inversión: vincular un gasto no cambia su costo ni cuenta como retorno; su compra se registra una vez y ya clasificada', () => {
  const draft = { name: 'BTC', assetType: 'custom', buyDate: '2026-12-10', costBasis: 5000 }
  let finance = fin()
  let state = defaultInvestments()
  const act = createInvestmentActions({ read: () => state, today: () => today, newId: () => 'i1', update: (fn) => { state = fn(state); return { ok: true, value: state } },
    fin: () => ({ finance, saveLinked: (_l, x) => { finance = validateFinance({ ...finance, expenses: [...finance.expenses, { ...x, fx: undefined }] }); return { ok: true } }, removeLinked: () => ({ ok: true }) }) })
  assert.equal(act.create(draft, { expense: true }).id, 'i1')
  assert.deepEqual(finance.expenses.map((e) => [e.id, e.block, e.subtype, e.investmentId, e.amount]), [[purchaseId('i1'), 'savings', 'investment', 'i1', 5000]])
  const inv = createInvestment(defaultInvestments(), draft, { finance: fin(), today, id: 'i1' }).items[0]
  const more = fin([spend('a', 9000, { subtype: 'investment', investmentId: 'i1' })])
  assert.deepEqual(position(inv, more, { today }), position(inv, fin(), { today }))
  assert.equal(returnsOf(more, 'i1').length, 0)
})

test('copia, nube y cargos automáticos: el subtipo se conserva y cuenta como cambio', () => {
  const rows = [spend('a', 100, { subtype: 'savings', goalId: viaje.id }), spend('b', 200, { subtype: 'investment', investmentId: 'i1' }), spend('c', 300)]
  const doc = buildDoc({ ...emptyDoc(), dipas: null, finance: fin(rows) })
  assert.deepEqual(parseRow(JSON.parse(JSON.stringify(checkedRow(doc)))).finance.expenses, doc.finance.expenses)
  assert.deepEqual(doc.finance.expenses.map((e) => [e.subtype, e.goalId, e.investmentId]), [['savings', viaje.id, undefined], ['investment', undefined, 'i1'], [undefined, undefined, undefined]])
  const rule = { id: 'r', name: 'Fondo', amount: 100, day: 20, block: 'savings', tag: '', active: true, startDate: '2026-12-01', lastProcessed: '2026-12-24', createdAt: 1 }
  const auto = (x) => buildDoc({ ...emptyDoc(), dipas: null, finance: { ...fin([spend('m', 100, { ruleId: 'r', occurrence: '2026-12-20', description: 'Fondo', ...x })]), fixedExpenses: [rule] } })
  const base = { ...processedOf(auto({})), r: '2026-12-01' }
  assert.notEqual(fingerprint(auto({ subtype: 'savings' }), base).finance, fingerprint(auto({}), base).finance)
})

// ---------- Formulario ----------

const investment = createInvestment(defaultInvestments(), { name: 'Oro', assetType: 'custom', buyDate: '2026-12-10', costBasis: 5000 }, { finance: fin(), today, id: 'i1' }).items[0]
const link = async (value, x = {}) => renderToStaticMarkup(createElement(await load('/src/components/finance/SavingLink.jsx'), { value: { subtype: '', goalId: '', investmentId: '', ...value }, onChange() {}, onAdd() {}, date: today, goals: [], investments: [], expenses: [], ...x }))
const buttons = (html) => [...html.matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map((m) => m[1])

test('formulario: Ahorro e Inversión por separado; sin metas o inversiones, el botón para añadirlas', async () => {
  assert.deepEqual(buttons(await link({})), ['Ahorro', 'Inversión'])
  assert.ok(buttons(await link({ subtype: 'savings' })).includes('Añadir meta'))
  assert.ok(buttons(await link({ subtype: 'investment' })).includes('Añadir inversión'))
  const withGoal = await link({ subtype: 'savings' }, { goals: [viaje] })
  assert.match(withGoal, /Meta de ahorro \(opcional\).*Sin meta concreta/s)
  assert.ok(!buttons(withGoal).includes('Añadir meta'))
  assert.match(await link({ subtype: 'savings', goalId: viaje.id }, { goals: [viaje] }), />Viaje</)
  assert.match(await link({ subtype: 'investment', investmentId: 'i1' }, { investments: [investment] }), /Inversión \(opcional\).*Oro/s)
  assert.match(await link({ subtype: 'investment', investmentId: 'i1' }, { investments: [investment], expenses: [spend(purchaseId('i1'), 5000)] }), /ya está registrada como gasto/)
  assert.match(await link({ subtype: 'savings', goalId: viaje.id }, { goals: [] }), /Meta eliminada/)
  assert.match(await link({ subtype: 'savings', goalId: viaje.id }, { goals: [viaje], date: '2026-11-30' }), /un gasto anterior no le suma/)
})

test('el selector solo sale en Ahorro / Inversión, y no en un abono ni en la compra de una inversión', async () => {
  const Modal = await load('/src/components/finance/MovementModal.jsx')
  const html = (item, x = {}) => renderToStaticMarkup(createElement(Modal, { kind: 'expense', item, defaultDate: today, finance: fin([item].filter(Boolean)), onSave() {}, onDelete() {}, onClose() {}, ...x }))
  const shows = (s) => /aria-label="Ahorro o inversión"/.test(s)
  assert.ok(shows(html(spend('a', 100))))
  assert.ok(!shows(html(undefined)) && !shows(html(spend('a', 100, { block: 'wants' }))))
  const purchase = html(spend(purchaseId('i1'), 5000), { investments: [investment] })
  assert.ok(!shows(purchase) && /Es la compra de «Oro»/.test(purchase))
})

test('los botones abren el alta directamente: meta en modo Ahorro, e inversión sin duplicar el gasto', async () => {
  const Goal = await load('/src/components/GoalsView.jsx', 'NewGoalModal')
  const goalHtml = renderToStaticMarkup(createElement(Goal, { api: { goals: defaultGoals(), create() {} }, currency: 'PEN', today, onClose() {} }))
  assert.match(goalHtml, /Nueva meta de ahorro/)
  assert.match(goalHtml, /Cuánto ahorrar \(PEN\)/)
  assert.ok(!/Depende de/.test(goalHtml))
  const Invest = await load('/src/components/finance/InvestmentModals.jsx', 'InvestmentModal')
  const props = { finance: fin(), today, api: {}, prices: { on: false, prices: {}, setOn() {} }, onClose() {} }
  assert.match(renderToStaticMarkup(createElement(Invest, props)), /Registrar también como gasto/)
  const from = renderToStaticMarkup(createElement(Invest, { ...props, from: { money: { amount: 12345 }, date: '2026-12-20' } }))
  assert.ok(!/Registrar también como gasto/.test(from))
  assert.match(from, /value="123\.45"/)
  assert.match(from, /value="2026-12-20"/)
})
