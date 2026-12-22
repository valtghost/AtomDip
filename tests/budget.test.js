// Método de presupuesto con porcentajes editables: validación, reparto, cálculos de Finanzas y Dipas.
import test from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_SPLIT, allocate, fitTo100, isValidSplit, moveBoundary, normalizeSplit, parsePct, splitText, splitTotal, stepPct } from '../src/lib/budgetSplit.js'
import { defaultFinance, fixedPlan, periodOf, periodSummary, validateFinance } from '../src/lib/finance.js'
import { buildBackup } from '../src/lib/useStore.js'
import { checkPurchase, financeSnapshot, incomePreview } from '../src/lib/dipas/tools.js'
import { buildSystemPrompt } from '../src/lib/dipas/prompt.js'
import { formatPurchase, formatSnapshot } from '../src/lib/dipas/local/format.js'
import { fromKey } from '../src/lib/dates.js'
import { TODAY, chat, habit, weekly } from './helpers.js'

const split = (needs, wants, savings) => ({ needs, wants, savings })
const CUSTOM = split(60, 20, 20)
const rule = (id, amount, day, extra = {}) => ({ id, name: id, amount, day, active: true, startDate: '2026-01-01', lastProcessed: TODAY, createdAt: 0, ...extra })
const byId = (blocks, key) => Object.fromEntries(blocks.map((b) => [b.id, b[key]]))

// S/ 3,000 al mes: 1,000 el día 5 (acreditado) y 2,000 el día 28 (por llegar). Hoy: 21 de diciembre.
const data = (budgetSplit, extra = {}) => ({
  currency: 'PEN', period: 'monthly', ...(budgetSplit ? { budgetSplit } : {}),
  categories: [{ id: 'n', name: 'Renta', color: 'sky', block: 'needs' }, { id: 'w', name: 'Salidas', color: 'rose', block: 'wants' }, { id: 's', name: 'Ahorro', color: 'teal', block: 'savings' }],
  fixedIncomes: [rule('sueldo', 100000, 5), rule('bono', 200000, 28)],
  incomes: [{ id: 'i1', amount: 100000, date: '2026-12-05', ruleId: 'sueldo', occurrence: '2026-12-05' }],
  expenses: [{ id: 'e1', amount: 10000, date: '2026-12-10', categoryId: 'w' }],
  extras: [], fixedExpenses: [rule('luz', 30000, 25, { categoryId: 'n' })], ...extra,
})
const load = (...a) => validateFinance(data(...a), TODAY)
const month = periodOf('monthly', fromKey(TODAY))

test('sin configuración o con datos inválidos se usa 50/30/20', () => {
  assert.deepEqual(defaultFinance().budgetSplit, DEFAULT_SPLIT)
  assert.deepEqual(load().budgetSplit, split(50, 30, 20)) // respaldo antiguo
  for (const bad of [null, 'x', [], {}, split(50, 30, 21), split(-10, 90, 20), split(33.5, 33.5, 33), split('50', '30', '20'), split(120, -20, 0), split(NaN, 50, 50)]) {
    assert.equal(isValidSplit(bad), false)
    assert.deepEqual(validateFinance({ ...data(), budgetSplit: bad }, TODAY).budgetSplit, split(50, 30, 20))
  }
  assert.deepEqual(normalizeSplit({ ...CUSTOM, otra: 1 }), CUSTOM)
  assert.deepEqual(load(split(100, 0, 0)).budgetSplit, split(100, 0, 0))
})

test('el reparto en centavos suma siempre el total, sin negativos y a ≤ 1 centavo de lo exacto', () => {
  const splits = [DEFAULT_SPLIT, CUSTOM, split(33, 33, 34), split(50, 50, 0), split(0, 0, 100), split(0, 50, 50), split(100, 0, 0), split(1, 98, 1), split(49, 49, 2)]
  for (const s of splits) for (const total of [0, 1, 2, 3, 5, 7, 99, 101, 333, 100001, 1234567, 99999999999]) {
    const a = allocate(total, s)
    assert.equal(a.needs + a.wants + a.savings, total)
    for (const k of ['needs', 'wants', 'savings']) {
      assert.ok(Number.isInteger(a[k]) && a[k] >= 0, `${splitText(s)} de ${total}`)
      assert.ok(Math.abs(a[k] - (total * s[k]) / 100) <= 1)
      if (s[k] === 0) assert.equal(a[k], 0)
    }
  }
  assert.deepEqual(allocate(10001, split(33, 33, 34)), split(3300, 3300, 3401))
})

test('edición: ajustar a 100, separadores, botones y texto', () => {
  assert.deepEqual(fitTo100(split(60, 30, 20), 'needs'), split(60, 24, 16))
  assert.deepEqual(fitTo100(split(40, 0, 0), 'needs'), split(40, 30, 30))
  assert.deepEqual(fitTo100(split(50, 100, 20), 'wants'), split(0, 100, 0))
  for (let n = 0; n <= 100; n += 7) for (let w = 0; w <= 100; w += 9) for (const keep of ['needs', 'wants', 'savings']) {
    const d = split(n, w, 35)
    const f = fitTo100(d, keep)
    assert.ok(isValidSplit(f) && f[keep] === d[keep])
  }
  assert.deepEqual(moveBoundary(split(50, 30, 20), 0, 60.4), split(60, 20, 20))
  assert.deepEqual(moveBoundary(split(50, 30, 20), 0, 200), split(80, 0, 20))
  assert.deepEqual(moveBoundary(split(50, 30, 20), 1, 10), split(50, 0, 50))
  assert.equal(splitTotal(moveBoundary(split(60, 30, 20), 1, 95)), 110)
  assert.deepEqual([parsePct(''), parsePct('7'), parsePct('150'), parsePct('-5%')], [0, 7, 100, 5])
  assert.deepEqual([stepPct(50, 1), stepPct(33, 1), stepPct(33, -1), stepPct(0, -1), stepPct(98, 1)], [55, 35, 30, 0, 100])
})

test('periodSummary y plan de fijos usan los porcentajes guardados (también en 0 %)', () => {
  const s = periodSummary(load(CUSTOM), month, TODAY)
  assert.equal(s.total, 300000)
  assert.deepEqual(byId(s.blocks, 'assigned'), split(180000, 60000, 60000))
  assert.deepEqual(byId(s.blocks, 'pct'), CUSTOM)
  assert.deepEqual(byId(s.blocks, 'free'), split(150000, 50000, 60000))
  assert.deepEqual(byId(periodSummary(load(), month, TODAY).blocks, 'assigned'), split(150000, 90000, 60000))

  const zero = periodSummary(load(split(80, 0, 20)), month, TODAY).blocks.find((b) => b.id === 'wants')
  assert.deepEqual([zero.assigned, zero.remaining], [0, -10000])

  const plan = fixedPlan(load(CUSTOM))
  assert.deepEqual(byId(plan.month.blocks, 'assigned'), split(180000, 60000, 60000))
  assert.equal(plan.month.blocks[0].over, 30000 - 180000)
  const draft = fixedPlan(load(CUSTOM), { amount: 70000, categoryId: 'w', day: 3, active: true })
  assert.equal(draft.month.blocks[1].over, 10000)
})

test('quincenal: cada quincena reparte su ingreso con los porcentajes guardados', () => {
  const f = load(CUSTOM, { period: 'biweekly' })
  const half = (key) => byId(periodSummary(f, periodOf('biweekly', fromKey(key)), TODAY).blocks, 'assigned')
  assert.deepEqual(half('2026-12-03'), split(60000, 20000, 20000))
  assert.deepEqual(half('2026-12-20'), split(120000, 40000, 40000))
  assert.deepEqual(fixedPlan(f).halves.map((h) => byId(h.blocks, 'assigned')), [split(60000, 20000, 20000), split(120000, 40000, 40000)])
})

test('Dipas: compra, resumen, ingreso extra y prompt con los porcentajes reales', () => {
  const f = load(CUSTOM)
  const ok = checkPurchase(f, TODAY, { amount: 50000, block: 'wants' })
  assert.equal(ok.verdict, 'alcanza_hoy')
  assert.deepEqual([ok.now.block_assigned, ok.now.block_free, ok.budget_method, ok.block_pct], [600, 500, '60/20/20', 20])
  // S/ 550: con 50/30/20 alcanza hoy; con 60/20/20 falta presupuesto y se va al siguiente periodo.
  assert.equal(checkPurchase(load(), TODAY, { amount: 55000, block: 'wants' }).verdict, 'alcanza_hoy')
  const later = checkPurchase(f, TODAY, { amount: 55000, block: 'wants' })
  assert.deepEqual([later.verdict, later.shortfall, later.next_period.block_free], ['alcanza_proximo_periodo', 50, 600])
  assert.match(formatPurchase(later), /método 60\/20\/20/)
  assert.match(checkPurchase(f, TODAY, { amount: 100 }).assumptions.at(-1), /60\/20\/20/)
  assert.equal(checkPurchase(load(split(80, 0, 20)), TODAY, { amount: 100, block: 'wants' }).verdict, 'no_alcanza')

  const snap = financeSnapshot(f, TODAY)
  assert.deepEqual([snap.budget_method, snap.budget_method_custom], ['60/20/20', true])
  assert.deepEqual(snap.blocks.map((b) => [b.pct, b.assigned]), [[60, 1800], [20, 600], [20, 600]])
  assert.match(formatSnapshot(snap, { focus: 'summary' }), /Necesidades \(60%\)/)

  const p = incomePreview(f, TODAY, { amount: 10001, date: TODAY, description: 'Venta' })
  assert.equal(p.budget_method, '60/20/20')
  assert.deepEqual(byId(p.blocks, 'delta'), split(6001, 2000, 2000))

  assert.match(buildSystemPrompt(fromKey(TODAY), CUSTOM), /60\/20\/20 \(Necesidades 60 %, Gustos 20 %/)
  for (const x of [ok, later, snap, p]) assert.doesNotMatch(JSON.stringify(x), /50\/30\/20/)
})

test('Dipas Local no cambia los porcentajes: remite a Finanzas', () => {
  for (const t of ['cambia los porcentajes a 60/20/20', 'pon ahorro en 30%', 'ajusta mi método a 60 / 20 / 20', 'quiero modificar el 50/30/20']) {
    const r = chat([habit('a', 'Ahorro', weekly(0))]).say(t)
    assert.match(r.text, /se cambian en Finanzas/, t)
    assert.equal(r.call, undefined)
  }
  assert.ok(chat().say('¿me alcanza para 400 en gustos?').call)
  assert.ok(chat([habit('a', 'Dentista', { type: 'once', date: TODAY })]).say('mueve dentista al 28/12/2026').proposal)
})

test('exportar e importar conserva los porcentajes', () => {
  const f = load(CUSTOM)
  const backup = JSON.parse(JSON.stringify(buildBackup({ habits: [], completions: {} }, { finance: f })))
  assert.deepEqual(validateFinance(backup.finance, TODAY), f)
})
