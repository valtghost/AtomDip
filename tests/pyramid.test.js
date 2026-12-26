// Pirámide de Resiliencia Financiera: qué llena cada piso, qué no, el corte de «Empezar de 0» y su insignia.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { createServer } from 'vite'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { bedrock, BEDROCK_DAYS } from '../src/lib/badges.js'
import { buildDoc, checkedRow, fingerprint, isEmptyDoc, parseRow, processedOf } from '../src/lib/cloud/document.js'
import { fromKey } from '../src/lib/dates.js'
import { createDebt, defaultDebts } from '../src/lib/debts.js'
import { moneySince } from '../src/lib/epoch.js'
import { defaultFinance, periodOf, periodSummary, validateFinance } from '../src/lib/finance.js'
import { createGoal, defaultGoals, resolveGoals, savingProgress } from '../src/lib/goals.js'
import { savingLink, validatePyramid } from '../src/lib/marks.js'
import { defaultProfile } from '../src/lib/profile.js'
import { goalPlan, HIGH_RATE, openingFor, pyramid, yearlyRate } from '../src/lib/pyramid.js'
import { purgeYear } from '../src/lib/purge.js'
import { startOver } from '../src/lib/reset.js'
import { chat, TODAY as LOCAL_TODAY } from './helpers.js'

const today = '2026-12-24'
const noon = (k) => fromKey(k).getTime() + 12 * 36e5
const rule = (id, name, amount, x = {}) => ({ id, name, amount, day: 5, active: true, startDate: '2026-01-01', lastProcessed: today, createdAt: 1, ...x })
const RENT = rule('r1', 'Alquiler', 100000, { block: 'needs', tag: '' })
const PAY = rule('i1', 'Sueldo', 300000)
const save = (id, amount, x = {}) => ({ id, amount, date: '2026-12-20', block: 'savings', tag: '', description: id, createdAt: noon('2026-12-20'), ...x })
const FUND = { subtype: 'savings', fund: true }
const INV = { subtype: 'investment', investmentId: 'oro' }
const fin = (expenses = [], x = {}) => validateFinance({ ...defaultFinance(), currency: 'PEN', currencySet: true, fixedExpenses: [RENT], fixedIncomes: [PAY], expenses, ...x }, today)
const goal = (title, amount, state = defaultGoals()) => createGoal(state, { title, type: 'saving', amount, targetDate: '2027-06-01' }, { today: '2026-12-01', now: 5 })
const trip = goal('Viaje', 40000)
const T = { subtype: 'savings', goalId: trip.items[0].id }
const gold = (x = {}) => ({ id: 'oro', name: 'Oro', status: 'active', ...x })
const see = (finance, x = {}) => pyramid({ finance, investments: { items: [gold()] }, goals: trip, today, ...x })

let vite
before(async () => { vite = await createServer({ server: { middlewareMode: true, ws: false, watch: null }, appType: 'custom', logLevel: 'silent', optimizeDeps: { noDiscovery: true, include: [] } }) })
after(() => vite.close())

test('cada aporte llena un solo piso según su destino; el presupuesto los sigue sumando juntos', () => {
  const rows = [save('a', 15000, FUND), save('b', 10000, T), save('c', 45000, INV), save('d', 7000), save('e', 3000, { subtype: 'savings' }), save('f', 9000, { debtId: 'd1' })]
  const p = see(fin(rows))
  assert.deepEqual([p.base.have, p.goals.have, p.growth.have, p.loose.total], [15000, 10000, 45000, 10000])
  assert.deepEqual(p.loose.items.map((x) => x.id).sort(), ['d', 'e']) // no se adivina, y el abono a una deuda no es ahorro
  const block = periodSummary(fin(rows), periodOf('monthly', fromKey(today)), today).blocks.find((b) => b.id === 'savings')
  assert.equal(block.spent, 15000 + 10000 + 45000 + 10000 + 9000)
})

test('base: lo mayor entre los fijos de Necesidades y su parte del ingreso fijo, por los meses elegidos', () => {
  const p = see(fin([save('a', 45000, FUND)]))
  assert.deepEqual([p.base.fixed, p.base.share, p.base.monthly, p.base.months, p.base.target, p.base.pct, p.base.missing], [100000, 150000, 150000, 3, 450000, 10, 405000])
  assert.equal(see(fin([], { pyramid: { months: 6 } })).base.target, 900000)
  assert.equal(see(fin([], { fixedIncomes: [] })).base.monthly, 100000)
  assert.equal(see(fin([], { fixedExpenses: [{ ...RENT, active: false }], fixedIncomes: [{ ...PAY, active: false }] })).base.target, 0)
  assert.equal(see(fin([save('a', 449999, FUND)])).base.pct, 99) // nunca redondea hacia un 100 que no es
  assert.deepEqual([see(fin([save('a', 450000, FUND)])).base.done, see(fin([save('a', 450000, FUND)])).base.pct], [true, 100])
})

test('sin gastos ni ingresos fijos: sin porcentaje, sin dividir entre cero', () => {
  const p = see(fin([save('a', 5000, FUND), save('b', 5000, INV)], { fixedExpenses: [], fixedIncomes: [] }), { goals: defaultGoals() })
  for (const f of ['base', 'goals', 'growth']) assert.deepEqual([p[f].pct, p[f].done, p[f].missing], [null, false, 0], f)
  assert.deepEqual([p.base.have, p.growth.have, p.balanced], [5000, 5000, false])
  assert.equal(goalPlan(p, 'base', fin(), today), null)
})

test('fondo: saldo declarado más los aportes desde ese día, sin contar dos veces los de hoy; y baja al usarlo', () => {
  let f = fin([save('old', 20000, FUND), save('now', 5000, { ...FUND, date: today })])
  const set = (balance) => { f = validateFinance({ ...f, pyramid: { ...f.pyramid, opening: openingFor(see(f), balance, today, f) } }, today) }
  set(60000)
  assert.deepEqual(f.pyramid.opening, { amount: 55000, date: today })
  assert.equal(see(f).base.have, 60000)
  f = { ...f, expenses: [...f.expenses, save('more', 1000, { ...FUND, date: today })] }
  assert.equal(see(f).base.have, 61000)
  set(see(f).base.have - 61000) // se usó entero
  assert.equal(see(f).base.have, 0)
  assert.equal(see(f).loose.total, 0)
})

test('la meta que representa el fondo llena la Base y no se repite en el piso de Metas', () => {
  const goals = goal('Colchón', 80000, trip)
  const cushion = goals.items.find((g) => g.title === 'Colchón')
  const rows = [save('a', 30000, { subtype: 'savings', goalId: cushion.id }), save('b', 10000, FUND), save('c', 4000, T)]
  const f = fin(rows, { pyramid: { goalId: cushion.id } })
  const p = see(f, { goals })
  assert.deepEqual([p.base.have, p.goals.have, p.goals.target, p.fundGoal.id], [40000, 4000, 40000, cushion.id])
  // El aporte al fondo suma a su meta y a ninguna otra.
  assert.deepEqual([savingProgress(cushion, f, today).saved, savingProgress(trip.items[0], f, today).saved], [40000, 4000])
  assert.equal(savingProgress(trip.items[0], fin(rows), today).saved, 4000)
})

test('metas: el exceso de una no tapa a otra y las abandonadas no cuentan en el objetivo', () => {
  const goals = goal('Casa', 60000, trip)
  const p = see(fin([save('a', 90000, T)]), { goals })
  assert.deepEqual([p.goals.have, p.goals.target, p.goals.extra, p.goals.pct], [40000, 100000, 50000, 40])
  const dropped = { items: goals.items.map((g) => (g.title === 'Viaje' ? { ...g, state: 'dropped', on: today } : g)) }
  const q = see(fin([save('a', 90000, T)]), { goals: dropped })
  assert.deepEqual([q.goals.target, q.goals.have, q.goals.extra], [60000, 0, 90000])
  assert.equal(see(fin([save('a', 90000, T)]), { goals: resolveGoals(trip, fin([save('a', 90000, T)]), today) }).goals.done, true)
})

test('inversión: lo terminado ya volvió y lo que no tiene gasto registrado se nombra, no se suma', () => {
  const items = [gold(), gold({ id: 'btc', name: 'Bitcoin' }), gold({ id: 'fin', name: 'Terminada', status: 'closed' })]
  const p = see(fin([save('a', 5000, INV), save('b', 7000, { subtype: 'investment', investmentId: 'fin' }), save('c', 1000, { subtype: 'investment' })]), { investments: { items } })
  assert.deepEqual([p.growth.have, p.growth.back, p.growth.unrecorded], [6000, 7000, ['Bitcoin']])
  assert.equal(p.growth.target, p.base.target)
})

test('deudas de alto interés: umbral en tasa efectiva anual, también si es mensual; pesan sin cambiar el porcentaje', () => {
  const f = fin([save('a', 45000, FUND)])
  const debt = (name, interestRate, ratePeriod) => ({ id: name, name, ratePeriod, interestRate: interestRate * 10000 })
  assert.equal(HIGH_RATE, 20)
  assert.ok(Math.abs(yearlyRate(debt('m', 2, 'monthly')) - 26.82) < 0.01)
  assert.ok(yearlyRate(debt('m', 1.5, 'monthly')) < HIGH_RATE)
  assert.ok(Math.abs(yearlyRate(debt('a', 60, 'annual')) - 60) < 1e-6)
  let debts = defaultDebts()
  for (const [name, r, per] of [['Tarjeta', 60, 'annual'], ['Banco', 12, 'annual'], ['Prestamista', 5, 'monthly']]) debts = createDebt(debts, { name, currency: 'PEN', principal: 120000, interestRate: r * 10000, ratePeriod: per, debtType: 'bad', installmentsTotal: 12, installmentsPaid: 0, nextDueDate: '2027-01-10' }, { finance: f, id: name })
  const p = see(f, { debts })
  assert.deepEqual(p.heavy.map((d) => d.name), ['Prestamista', 'Tarjeta'])
  assert.ok(p.heavy.every((d) => d.left > 0))
  assert.equal(p.base.pct, see(f).base.pct)
})

test('otra moneda: cada aporte cuenta por su monto en la principal', () => {
  const p = see(fin([save('a', 37500, { ...FUND, fx: { amount: 10000, currency: 'USD', rate: 3750000 } })]))
  assert.equal(p.base.have, 37500)
})

test('«Empezar de 0»: nada de antes infla la pirámide, ni al importar un respaldo viejo; se conservan solo los meses', () => {
  const doc = buildDoc({ finance: fin([save('a', 90000, FUND), save('b', 20000, T), save('c', 5000, INV)], { pyramid: { months: 6, opening: { amount: 1000, date: '2026-12-01' }, goalId: T.goalId } }), goals: trip })
  const zero = startOver(doc, { today, now: noon(today) })
  assert.deepEqual(zero.finance.pyramid, { months: 6 })
  assert.equal(zero.finance.expenses.length, 0)
  const day = zero.profile.reset.day
  // Vuelve lo viejo por un respaldo y, además, hay un aporte nuevo del día siguiente.
  const back = { ...doc.finance, expenses: [...doc.finance.expenses, save('cut', 700, { ...FUND, date: today }), save('new', 300, { ...FUND, date: '2026-12-25' })] }
  const p = see(back, { goals: doc.goals, today: '2026-12-26', day })
  assert.deepEqual([p.base.have, p.goals.have, p.growth.have, p.loose.total, p.base.opening, p.goals.target], [300, 0, 0, 0, null, 0])
  // Sin nada anterior, el propio día del corte sí cuenta.
  assert.equal(see(fin([save('n', 800, { ...FUND, date: today })]), { day }).base.have, 800)
  const since = moneySince({ finance: back, investments: { items: [] }, goals: doc.goals, stats: {}, today }, day)
  assert.ok(!since.finance.pyramid.opening && since.finance.expenses.every((e) => e.date >= day))
})

test('datos: se valida, viaja en respaldo y nube, y sin tocarla no cambia nada', () => {
  assert.equal(validatePyramid({ months: 0, opening: { amount: 1.5, date: today }, goalId: 'x' }), undefined)
  assert.equal(validatePyramid({ opening: { amount: 5, date: 'ayer' } }), undefined)
  assert.deepEqual(validatePyramid({ months: 12, opening: { amount: 5, date: today, otro: 1 } }), { months: 12, opening: { amount: 5, date: today } })
  assert.deepEqual(savingLink({ block: 'savings', subtype: 'savings', fund: true, goalId: T.goalId }), FUND)
  assert.deepEqual(savingLink({ block: 'savings', subtype: 'investment', fund: true }), { subtype: 'investment' })
  assert.deepEqual(savingLink({ block: 'needs', subtype: 'savings', fund: true }), {})
  const doc = buildDoc({ finance: fin([save('a', 100, FUND)], { pyramid: { months: 6, opening: { amount: 5, date: today } } }) })
  const again = parseRow(checkedRow(doc))
  assert.deepEqual([again.finance.pyramid, again.finance.expenses[0].fund], [{ months: 6, opening: { amount: 5, date: today } }, true])
  assert.ok(!('pyramid' in fin()))
  const other = { ...doc, finance: { ...doc.finance, pyramid: { months: 3 } } }
  assert.notEqual(fingerprint(doc, processedOf(doc)).finance, fingerprint(other, processedOf(doc)).finance)
  const only = (pyr) => isEmptyDoc(buildDoc({ finance: { ...defaultFinance(), pyramid: pyr } }))
  assert.deepEqual([only({ months: 6 }), only({ opening: { amount: 5, date: today } })], [true, false])
})

test('borrar un año: los pisos no bajan aunque no haya metas', () => {
  const at = { date: '2026-05-10', createdAt: noon('2026-05-10') }
  const f = validateFinance({ ...defaultFinance(), currency: 'PEN', currencySet: true, extras: [], expenses: [save('a', 90000, { ...FUND, ...at }), save('b', 5000, { ...INV, ...at }), save('c', 20000, { ...T, ...at })] }, '2027-01-10')
  const doc = buildDoc({ finance: f })
  const file = JSON.stringify({ app: 'atomdip', annual: { year: 2026 }, ...doc.habits, finance: doc.finance })
  const out = purgeYear(doc, { year: 2026, today: '2027-01-10', file, confirm: 'BORRAR 2026' })
  assert.equal(out.finance.expenses.length, 0)
  const [x, y] = [doc, out].map((d) => pyramid({ finance: parseRow(checkedRow(d)).finance, investments: { items: [gold()] }, goals: trip, today: '2027-01-10' }))
  assert.deepEqual([y.base.have, y.growth.have, y.growth.items], [90000, 5000, x.growth.items])
  assert.deepEqual([x.base.have, x.growth.have, y.goals.have], [90000, 5000, x.goals.have])
})

test('insignia: base completa o tres pisos equilibrados, en días terminados, con aportes anotados ese mismo día', () => {
  const days = ['2026-12-18', '2026-12-19', '2026-12-20']
  const on = (x = {}, list = days) => list.map((d, i) => save(`f${i}`, 150000, { ...FUND, date: d, createdAt: noon(d), ...x }))
  const won = (f, t = today, more = {}) => bedrock({ finance: f, investments: { items: [gold()] }, goals: defaultGoals(), today: t, ...more }).on
  assert.equal(BEDROCK_DAYS, 3)
  assert.equal(won(fin(on())), '2026-12-23')
  assert.equal(won(fin(on()), '2026-12-20'), '') // el último aún es hoy
  assert.equal(won(fin(on({ createdAt: noon(today) }))), '') // escritos hoy con fecha pasada
  assert.equal(won(fin([], { pyramid: { opening: { amount: 900000, date: '2026-12-01' } } })), '') // solo declarar no basta
  assert.equal(won(fin(on({}, days).map((x) => ({ ...x, amount: 50000 })), { pyramid: { months: 1 } })), '') // bajar los meses no la regala
  const half = [save('a', 225000, { ...FUND, date: days[0], createdAt: noon(days[0]) }), save('b', 20000, { ...T, date: days[1], createdAt: noon(days[1]) }), save('c', 225000, { ...INV, date: days[2], createdAt: noon(days[2]) })]
  assert.equal(won(fin(half), today, { goals: trip }), '2026-12-23')
  assert.equal(won(fin(half.slice(0, 2)), today, { goals: trip }), '')
})

test('Dipas: el mensaje preparado basta para la tarjeta exacta, que hay que confirmar', () => {
  const f = fin()
  const p = pyramid({ finance: f, investments: { items: [] }, goals: defaultGoals(), today: LOCAL_TODAY })
  const plan = goalPlan(p, 'base', f, LOCAL_TODAY)
  assert.deepEqual(plan, { amount: 450000, date: '2027-08-31', monthly: 60000 })
  const r = chat([], [], f).say('Quiero ahorrar 4500 para mi fondo de emergencia antes del 31 de agosto de 2027')
  assert.equal(r.call.name, 'propose_goal')
  assert.deepEqual([r.proposal.items[0].amount, r.proposal.items[0].targetDate, r.proposal.items[0].type], [450000, '2027-08-31', 'saving'])
  assert.match(chat([], [], f).say('Quiero crear una meta de ahorro').text, /Cuánto quieres ahorrar/i)
})

const card = async (x = {}) => {
  const { default: Pyramid } = await vite.ssrLoadModule('/src/components/finance/Pyramid.jsx')
  const noop = () => {}
  return renderToStaticMarkup(createElement(Pyramid, { finance: fin([save('a', 45000, FUND), save('d', 7000)]), investments: { items: [] }, debts: defaultDebts(), goals: trip, today, profile: defaultProfile(), locked: () => false, onSettings: noop, onContribute: noop, onAssign: noop, onIncome: noop, onDebts: noop, onAsk: noop, ...x }))
}
test('tarjeta: botones con nombre y porcentaje, aviso sereno sin bloquear, y pisos de arriba más tenues', async () => {
  const html = await card()
  assert.match(html, /Base: fondo de emergencia.*10 %/s)
  assert.match(html, /Tu Base aún no está completa\. Puedes seguir aportando donde quieras/)
  assert.equal(html.match(/opacity:0\.5/g).length, 2)
  assert.doesNotMatch(html, /disabled=/)
  assert.match(html, /sin destino: no llenan ningún piso.*Asignar/s)
  assert.match(html, /aria-hidden="true"[^>]*class="pyr /)
  const full = await card({ finance: fin([save('a', 450000, FUND)]) })
  assert.doesNotMatch(full, /Tu Base aún no está completa|opacity:0\.5/)
})

test('ni en la app, ni en sus traducciones, comentarios o instrucciones de Dipas se cita la jerarquía de otro autor', () => {
  const root = new URL('../src/', import.meta.url)
  const files = readdirSync(root, { recursive: true }).map((f) => String(f).replaceAll('\\', '/')).filter((f) => /\.(?:jsx?|json|css)$/.test(f))
  assert.ok(files.includes('lib/pyramid.js') && files.includes('lang/en.json') && files.includes('lib/dipas/prompt.js'))
  for (const f of files) assert.doesNotMatch(readFileSync(new URL(f, root), 'utf8'), /maslow/i, f)
})

test('tira de arriba: los tres pisos con su porcentaje, sin contar lo de antes de «Empezar de 0», y comparte panel con la pirámide', async () => {
  const { default: Pyramid, PyramidPeek } = await vite.ssrLoadModule('/src/components/finance/Pyramid.jsx')
  const noop = () => {}
  const peek = (p) => renderToStaticMarkup(createElement(PyramidPeek, { p, onPick: noop }))
  const old = fin([save('a', 45000, FUND)])
  const [all, cut] = ['', '2026-12-26'].map((day) => see(old, { day, today: '2026-12-26' }))
  assert.ok(all.base.have === 45000 && cut.base.have === 0)
  const html = peek(all)
  assert.equal(html.match(/<button [^>]*aria-haspopup="dialog"/g).length, 3)
  assert.match(html, /Pirámide de resiliencia.*Ver completa.*Base.*Metas.*Inversión/s)
  assert.doesNotMatch(html, /Maslow/i)
  assert.ok(all.base.pct > 0 && html.includes(`>${all.base.pct}`))
  assert.ok(!peek(cut).includes(`>${all.base.pct}`))
  // Un solo cálculo, con el corte, y un solo piso abierto para la tira y el dibujo.
  const view = readFileSync(new URL('../src/components/FinanceView.jsx', import.meta.url), 'utf8')
  assert.match(view, /pyramid\(\{[^}]*day: resetDay \}\)/)
  assert.ok(view.indexOf('<PyramidPeek p={resilience} onPick={setFloor}') < view.indexOf('<Balances '))
  assert.match(view, /<Pyramid given=\{resilience\} floor=\{floor\} onFloor=\{setFloor\}/)
  assert.match(renderToStaticMarkup(createElement(Pyramid, { given: all, floor: '', onFloor: noop, finance: old, investments: { items: [] }, debts: defaultDebts(), goals: trip, today, profile: defaultProfile(), locked: () => false, onSettings: noop, onContribute: noop, onAssign: noop, onIncome: noop, onDebts: noop, onAsk: noop })), /id="pyramid-title" tabindex="-1"/i)
})
