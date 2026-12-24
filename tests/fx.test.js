// Otras monedas: tipo de cambio congelado, céntimos exactos, consolidación, datos existentes y suscripciones.
import test from 'node:test'
import assert from 'node:assert/strict'
import { balances, byCurrency, confirmRate, convert, currencyChange, foreignIn, fxError, lastRate, MAX_CENTS, moneyOf, needsBaseCurrency, parseRate, pendingRates, RATE_SCALE, rateText, settleMoney, suggestRate } from '../src/lib/fx.js'
import { defaultFinance, fixedPlan, periodOf, periodSummary, validateFinance } from '../src/lib/finance.js'
import { expenseRule, nextOccurrence, processRecurring, projectedBetween } from '../src/lib/recurrence.js'
import { fixedPayments, subError, subscriptions, upcomingCharges } from '../src/lib/subs.js'
import { closeFinanceMonth } from '../src/lib/financeStats.js'
import { defaultStats } from '../src/lib/stats.js'
import { baseOf, changedSections, emptyDoc } from '../src/lib/cloud/document.js'
import { fromKey } from '../src/lib/dates.js'
import { runner } from './helpers.js'

const rate = parseRate('3.75')
const usd = (cents, r = rate) => ({ amount: cents, currency: 'USD', rate: r })
const fin = (x = {}) => validateFinance({ ...defaultFinance(), ...x }, '2026-12-24')

test('tipo de cambio: decimales, miles con los dos separadores y lo ambiguo se rechaza', () => {
  for (const [t, v] of [['3.75', 3.75], ['3,75', 3.75], [' 4 ', 4], ['4,120.50', 4120.5], ['4.120,50', 4120.5], ['0.00092', 0.00092], ['3.750', 3.75]]) assert.equal(parseRate(t), Math.round(v * RATE_SCALE), t)
  for (const t of ['', '0', '-3', 'abc', '4.000', '1,2,3', '4,12.5', '1.2.3', '99999999', null, '1e3', '0.000000001']) assert.equal(parseRate(t), null, String(t))
  for (const t of ['3.75', '4120.5', '100', '0.00092']) assert.equal(rateText(parseRate(t)), t)
})

test('conversión en céntimos enteros: medio hacia arriba, sin coma flotante, y null si no cabe', () => {
  assert.equal(convert(1000, rate), 3750)
  assert.equal(convert(1, parseRate('3.5')), 4)
  assert.equal(convert(1, parseRate('3.49')), 3)
  assert.equal(convert(MAX_CENTS, RATE_SCALE), MAX_CENTS)
  assert.equal(convert(99_999_999_999, parseRate('0.99999999')), 99_999_998_999)
  for (const [a, r] of [[MAX_CENTS, rate], [1, parseRate('0.001')], [0, rate], [1.5, rate], [100, 0], [100, NaN]]) assert.equal(convert(a, r), null)
})

test('lo guardado antes de las monedas no cambia: mismo monto, sin fx, e idempotente; también en MXN', () => {
  for (const currency of ['PEN', 'MXN', 'COP']) {
    const old = { ...defaultFinance(), currency, expenses: [{ id: 'e', amount: 1234, date: '2026-12-01', description: 'x', block: 'needs', tag: '', createdAt: 1 }] }
    const once = validateFinance(old)
    assert.deepEqual(once, old)
    assert.deepEqual(validateFinance(once), once)
    assert.deepEqual(moneyOf(once.expenses[0], currency), { amount: 1234, currency, exchangeRateToBase: 1, baseAmount: 1234, rate: RATE_SCALE, est: false })
  }
})

test('el monto base manda: un fx incoherente, de la misma moneda o falso se descarta sin tocarlo', () => {
  const row = (fx) => fin({ expenses: [{ id: 'e', amount: 3750, date: '2026-12-01', block: 'needs', fx }] }).expenses[0]
  assert.deepEqual(row({ ...usd(1000), est: true, x: 1 }).fx, usd(1000)) // «por confirmar» solo existe en los automáticos
  for (const bad of [usd(999), { ...usd(1000), currency: 'PEN' }, { ...usd(1000), rate: 3.75 }, { ...usd(1000), currency: 'ZZ' }, 'x', null]) {
    assert.equal(row(bad).fx, undefined)
    assert.equal(row(bad).amount, 3750)
  }
})

test('consolidado: el disponible y los bloques suman en la moneda base; el desglose conserva la original', () => {
  const f = fin({ extras: [{ id: 'i', amount: 37500, date: '2026-12-02', fx: usd(10000) }, { id: 'j', amount: 50000, date: '2026-12-03' }], expenses: [{ id: 'e', amount: 3800, date: '2026-12-04', block: 'wants', fx: usd(1000, parseRate('3.8')) }] })
  const s = periodSummary(f, periodOf('monthly', fromKey('2026-12-24')), '2026-12-24')
  assert.equal(s.available, 37500 + 50000 - 3800)
  assert.equal(s.blocks.find((b) => b.id === 'wants').spent, 3800)
  assert.deepEqual(byCurrency(f.extras, 'PEN'), { base: 87500, by: [{ currency: 'PEN', amount: 50000, base: 50000, count: 1 }, { currency: 'USD', amount: 10000, base: 37500, count: 1 }] })
  assert.deepEqual(lastRate(f, 'USD'), { rate: parseRate('3.8'), date: '2026-12-04' })
  assert.equal(lastRate(f, 'EUR'), null) // nunca se inventa
})

test('guardar: fx calcula el monto, null lo quita, y corregir el monto base lo deja sin otra moneda', () => {
  const x = { id: 'e', ...settleMoney({ fx: usd(1000) }) }
  assert.equal(x.amount, 3750)
  assert.equal({ ...x, ...settleMoney({ id: 'e', description: 'otra' }, x) }.fx.currency, 'USD')
  assert.equal({ ...x, ...settleMoney({ id: 'e', amount: 100 }, x) }.fx, undefined)
  assert.equal({ ...x, ...settleMoney({ id: 'e', amount: 100, fx: null }, x) }.fx, undefined)
  assert.match(fxError({ ...usd(1000), rate: null }, 'PEN'), /cuántos PEN fue 1 USD/)
  assert.match(fxError({ ...usd(1000), currency: 'PEN' }, 'PEN'), /principal/)
  assert.equal(fxError(usd(1000), 'PEN'), '')
})

test('cargos automáticos: copian el tipo de su regla «por confirmar»; cambiarla no toca los ya cargados', () => {
  const rule = { id: 'g', name: 'Nube', amount: 3750, block: 'wants', tag: '', day: 5, active: true, startDate: '2026-11-01', lastProcessed: '', createdAt: 1, fx: usd(1000), sub: { cycle: 'monthly' } }
  const base = fin({ fixedExpenses: [rule] })
  const a = processRecurring(base, '2026-11-10', { now: 1 })
  assert.deepEqual(a.expenses[0].fx, { ...usd(1000), est: true })
  assert.deepEqual(validateFinance(a, '2026-11-10'), a)
  const dearer = { ...a, fixedExpenses: a.fixedExpenses.map((r) => ({ ...r, ...settleMoney({ fx: usd(1000, parseRate('4')) }, r) })) }
  const b = processRecurring(dearer, '2026-12-10', { now: 2 })
  assert.deepEqual(b.expenses.map((x) => x.amount), [3750, 4000])
  assert.deepEqual(pendingRates(b).map((p) => p.x.date), ['2026-12-05', '2026-11-05'])
  assert.equal(lastRate(b, 'USD'), null)
  const real = { ...b.expenses[1], ...settleMoney(confirmRate(b.expenses[1], parseRate('3.9')), b.expenses[1]) }
  assert.equal(real.amount, 3900)
  assert.equal(real.fx.est, undefined)
  // Dos dispositivos generan lo mismo (no es un cambio del usuario); confirmar el tipo sí lo es.
  const doc = (finance) => ({ ...emptyDoc(), finance })
  const common = baseOf(doc(base))
  assert.deepEqual(changedSections(doc(a), common), [])
  assert.deepEqual(changedSections(doc({ ...a, expenses: [{ ...a.expenses[0], fx: usd(1000) }] }), common), ['finance'])
})

test('moneda principal: libre sin montos, solo etiqueta con montos, bloqueada con tipos de cambio o año archivado', () => {
  const e = { id: 'e', amount: 3750, date: '2026-12-01', block: 'needs' }
  assert.equal(currencyChange(fin(), 'PEN'), 'same')
  assert.equal(currencyChange(fin(), 'USD'), 'free')
  assert.equal(currencyChange(fin({ expenses: [e] }), 'USD'), 'relabel')
  assert.equal(currencyChange(fin({ expenses: [{ ...e, fx: usd(1000) }] }), 'USD'), 'blocked')
  assert.equal(currencyChange(fin({ purged: { to: '2025-12-31' } }), 'USD'), 'blocked')
})

test('suscripción anual: se cobra solo en su mes, cuenta 1/12 al mes y el 29 de febrero se ajusta', () => {
  const rule = { id: 's', name: 'Dominio', amount: 12000, block: 'needs', tag: '', day: 29, active: true, startDate: '2026-12-01', lastProcessed: '', createdAt: 1, sub: { cycle: 'yearly', month: 2 } }
  const f = fin({ fixedExpenses: [rule, { ...rule, id: 'm', name: 'Música', amount: 2000, day: 31, sub: { cycle: 'monthly' } }, { ...rule, id: 'x', name: 'Pausada', active: false }, { ...rule, id: 'n', name: 'Alquiler', sub: undefined, day: 1 }] })
  assert.equal(nextOccurrence(expenseRule(f.fixedExpenses[0]), '2026-12-24').date, '2027-02-28')
  assert.equal(nextOccurrence(expenseRule(f.fixedExpenses[0]), '2027-03-01').date, '2028-02-29')
  assert.equal(projectedBetween(expenseRule(f.fixedExpenses[0]), '2027-01-01', '2028-12-31', '2026-12-24').length, 2)
  assert.deepEqual(processRecurring(f, '2027-03-10').expenses.filter((x) => x.ruleId === 's').map((x) => x.date), ['2027-02-28'])
  const s = subscriptions(f, '2026-12-24')
  assert.deepEqual([s.active, s.monthly, s.yearly, s.list.map((x) => x.rule.id).at(-1)], [2, 3000, 36000, 'x'])
  assert.equal(fixedPlan(f).month.fixed, 1000 + 2000 + 12000)
  assert.deepEqual(fin({ fixedExpenses: [{ ...rule, sub: { cycle: 'yearly', month: 13 } }] }).fixedExpenses[0].sub, { cycle: 'monthly' })
  assert.match(subError({ cycle: 'yearly', day: 3 }), /mes/)
  assert.equal(subError({ cycle: 'monthly', day: 31 }), '')
})

test('Dipas no registra un monto en otra moneda como si fuera la principal', () => {
  assert.equal(foreignIn('gasté 20 dólares', 'PEN'), 'USD')
  assert.equal(foreignIn('gasté 20 dólares', 'USD'), '')
  assert.equal(foreignIn('gasté S/ 20', 'USD'), 'PEN')
  assert.equal(foreignIn('¿a cuánto está el dólar?', 'PEN'), '')
  const f = { currency: 'PEN', extras: [], incomes: [], expenses: [], tags: [], fixedIncomes: [], fixedExpenses: [], period: 'monthly' }
  const r = runner([], 'gasté 20 dólares en comida', f)('propose_expense', { amount: 20, description: 'Comida', block: 'needs' })
  assert.match(r.content.error, /está en USD/)
  assert.equal(runner([], 'gasté 20 soles en comida', f)('propose_expense', { amount: 20, description: 'Comida', block: 'needs' }).type, 'proposal')
})

// ---------- Suscripciones y pagos fijos ----------

const rule = (over) => ({ id: 'r', name: 'Netflix', amount: 4000, block: 'wants', tag: '', day: 27, active: true, startDate: '2026-12-01', lastProcessed: '', createdAt: 1, ...over })

test('próximos cobros: desde 3 días antes, el mismo día, y ni antes, ni pausados, ni borrados del aviso al cambiar de mes', () => {
  const f = fin({ fixedExpenses: [rule({ sub: { cycle: 'monthly' } })] })
  const due = (today, x = f) => upcomingCharges(x, today).map((c) => [c.name, c.date, c.days])
  assert.deepEqual(due('2026-12-23'), [])
  assert.deepEqual(due('2026-12-24'), [['Netflix', '2026-12-27', 3]])
  assert.deepEqual(due('2026-12-25'), [['Netflix', '2026-12-27', 2]])
  assert.deepEqual(due('2026-12-27', processRecurring(f, '2026-12-27')), [['Netflix', '2026-12-27', 0]])
  assert.deepEqual(due('2026-12-28', processRecurring(f, '2026-12-28')), [])
  assert.deepEqual(due('2026-12-25', fin({ fixedExpenses: [rule({ active: false })] })), [])
  assert.deepEqual(due('2026-12-30', processRecurring(fin({ fixedExpenses: [rule({ day: 1 })] }), '2026-12-30')), [['Netflix', '2027-01-01', 2]]) // cambio de año
  assert.deepEqual(due('2027-02-26', processRecurring(fin({ fixedExpenses: [rule({ day: 31 })] }), '2027-02-26')), [['Netflix', '2027-02-28', 2]]) // mes corto
  assert.deepEqual(due('2026-12-26', fin({ fixedExpenses: [rule({ day: 27, sub: { cycle: 'yearly', month: 6 } })] })), [])
})

test('total comprometido: siempre en la moneda base, por bloque y sin mezclar divisas', () => {
  const f = fin({ fixedExpenses: [rule({ id: 'a', amount: 3750, fx: usd(1000), sub: { cycle: 'monthly' } }), rule({ id: 'b', amount: 50000, block: 'needs' }), rule({ id: 'c', amount: 12000, sub: { cycle: 'yearly', month: 3 } }), rule({ id: 'd', active: false })] })
  const p = fixedPayments(f, '2026-12-24')
  assert.deepEqual([p.monthly, p.byBlock, p.active], [3750 + 50000 + 1000, { needs: 50000, wants: 4750, savings: 0 }, 3])
  assert.deepEqual(p.by, [{ currency: 'PEN', monthly: 51000, base: 51000 }, { currency: 'USD', monthly: 1000, base: 3750 }])
  assert.deepEqual(p.upcoming.map((u) => [u.id, u.currency, u.original, u.amount]), [['a', 'USD', 1000, 3750], ['b', 'PEN', 50000, 50000]])
})

// ---------- Moneda base, tipo de referencia y saldos ----------

test('moneda base obligatoria: se pide en la primera configuración; lo ya publicado con montos no se interrumpe', () => {
  assert.equal(needsBaseCurrency(fin()), true)
  assert.equal(needsBaseCurrency(fin({ currencySet: true })), false)
  assert.equal(needsBaseCurrency(fin({ expenses: [{ id: 'e', amount: 1, date: '2026-12-01', block: 'needs' }] })), false)
  assert.equal(needsBaseCurrency(fin({ purged: { to: '2025-12-31' } })), false)
  for (const x of [{}, { currencySet: 'sí' }, { rates: {} }, { rates: { PEN: { rate }, ZZ: { rate }, USD: { rate: 0 } } }]) { // sin elegir ni tipos: igual que lo publicado
    const f = fin(x)
    assert.deepEqual(['currencySet' in f, 'rates' in f], [false, false])
  }
})

test('tipo de referencia a mano: se sugiere antes que el último usado y no cambia lo registrado', () => {
  const f = fin({ expenses: [{ id: 'e', amount: 3800, date: '2026-12-04', block: 'wants', fx: usd(1000, parseRate('3.8')) }] })
  assert.deepEqual(suggestRate(f, 'USD'), { rate: parseRate('3.8'), source: 'last', date: '2026-12-04' })
  const g = fin({ ...f, rates: { USD: { rate, at: 1 } } })
  assert.deepEqual(suggestRate(g, 'USD'), { rate, source: 'reference' })
  assert.deepEqual(g.expenses, f.expenses)
  assert.equal(suggestRate(g, 'EUR'), null)
})

test('multidivisa: saldo por moneda separado, y 50/30/20 solo en la base con el tipo guardado', () => {
  const f = fin({
    extras: [{ id: 'i', amount: 100000, date: '2026-12-02' }, { id: 'j', amount: 37500, date: '2026-12-03', fx: usd(10000) }],
    expenses: [{ id: 'e', amount: 20000, date: '2026-12-04', block: 'needs' }, { id: 'g', amount: 7600, date: '2026-12-05', block: 'wants', fx: usd(2000, parseRate('3.8')) }],
  })
  const s = periodSummary(f, periodOf('monthly', fromKey('2026-12-24')), '2026-12-24')
  const by = balances(f, { start: '2026-12-01', end: '2026-12-31' })
  assert.deepEqual(by.map((b) => [b.currency, b.in, b.out, b.net]), [['PEN', 100000, 20000, 80000], ['USD', 10000, 2000, 8000]])
  assert.equal(by.reduce((a, b) => a + b.baseNet, 0), s.available)
  assert.deepEqual(s.blocks.map((b) => b.spent), [20000, 7600, 0]) // 20 USD entran como 76 soles, nunca como 20
  // Cambiar hoy el tipo de referencia no mueve nada de lo anterior.
  assert.deepEqual(periodSummary(fin({ ...f, rates: { USD: { rate: parseRate('9'), at: 1 } } }), periodOf('monthly', fromKey('2026-12-24')), '2026-12-24').blocks.map((b) => b.spent), [20000, 7600, 0])
  const m = moneyOf(f.expenses.find((x) => x.id === 'g'), 'PEN')
  assert.deepEqual([m.amount, m.currency, m.exchangeRateToBase, m.baseAmount], [2000, 'USD', 3.8, 7600])
})

test('suscripción anual: el aviso sale 3 días antes de su mes, no antes, y no se repite el año siguiente', () => {
  const yearly = rule({ id: 'y', name: 'Dominio', amount: 12000, day: 10, startDate: '2026-01-01', sub: { cycle: 'yearly', month: 1 } })
  const f = fin({ fixedExpenses: [yearly] })
  const due = (today) => upcomingCharges(f, today).map((c) => [c.name, c.date, c.days])
  assert.deepEqual(due('2026-12-06'), [])
  assert.deepEqual(due('2027-01-06'), [])
  assert.deepEqual(due('2027-01-07'), [['Dominio', '2027-01-10', 3]])
  assert.deepEqual(due('2027-01-10'), [['Dominio', '2027-01-10', 0]])
  assert.deepEqual(due('2027-01-11'), [])
})

test('cierre de Finanzas en varias divisas: ingresos, bloques y nota en la base, con el tipo guardado', () => {
  const f = fin({
    extras: [{ id: 'i', amount: 100000, date: '2026-11-02' }, { id: 'j', amount: 37500, date: '2026-11-03', fx: usd(10000) }],
    expenses: [{ id: 'e', amount: 20000, date: '2026-11-04', block: 'needs' }, { id: 'g', amount: 7600, date: '2026-11-05', block: 'wants', fx: usd(2000, parseRate('3.8')) }],
  })
  const stats = closeFinanceMonth(defaultStats(), { finance: f, today: '2026-12-24' }, '2026-11')
  const c = stats.financeClosings['2026-11']
  assert.equal(c.currency, 'PEN')
  assert.equal(c.income, 137500) // 100 soles + 100 USD a 3.75, nunca 110 000
  assert.deepEqual(c.blocks.map((b) => [b.id, b.spent]).filter(([id]) => id === 'needs' || id === 'wants'), [['needs', 20000], ['wants', 7600]])
})
