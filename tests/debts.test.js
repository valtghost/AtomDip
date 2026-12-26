import test from 'node:test'
import assert from 'node:assert/strict'
import { createDebt, debtAlerts, debtCommitment, debtReturn, debtStatus, debtsOfInvestment, debtTotals, defaultDebts, doubleCountNotes, dueBetween, dueDate, editDebt, importDebts, leftText, mergeDebts, monthlyRate, NO_DEBTS, parsePct, paymentError, paymentExpense, paymentPreview, paymentsUpTo, removeDebt, reopenDebt, returnText, schedule, settleDebt, validateDebts, wantsImpact, wantsText } from '../src/lib/debts.js'
import { createDebtActions } from '../src/lib/useDebts.js'
import { RATE_SCALE } from '../src/lib/fx.js'
import { defaultFinance, periodOf, periodSummary, validateFinance } from '../src/lib/finance.js'
import { fromKey } from '../src/lib/dates.js'
import { closeFinanceMonth, cycleStats } from '../src/lib/financeStats.js'
import { defaultStats } from '../src/lib/stats.js'
import { improvementPlan } from '../src/lib/plans.js'
import { financeAdvice } from '../src/lib/advice.js'
import { savingsOf } from '../src/lib/goals.js'
import { financeByDay } from '../src/lib/calendarFinance.js'
import { fixedPayments, recurringList } from '../src/lib/subs.js'
import { buildDoc, isEmptyDoc, parseRow, SCHEMA, toRow } from '../src/lib/cloud/document.js'
import { buildSummary, yearVerdict } from '../src/lib/years.js'
import { yearReport } from '../src/lib/yearReport.js'
import { cleanMark } from '../src/lib/marks.js'

const today = '2026-12-24'
const fin = (x = {}) => validateFinance({ ...defaultFinance(), currency: 'PEN', currencySet: true, ...x })
const base = { name: 'Laptop', principal: 120000, currency: 'PEN', interestRate: 0, ratePeriod: 'annual', installmentsTotal: 12, installmentsPaid: 0, nextDueDate: '2027-01-15', debtType: 'bad' }
const make = (x = {}, { finance = fin(), state = defaultDebts(), id = 'd1', now = 10, investments } = {}) => createDebt(state, { ...base, ...x }, { finance, investments, id, now })
const one = (x, env) => make(x, env).items.at(-1)
const pay = (amount, date = '2026-12-20', x = {}) => ({ id: `p${amount}${date}`, amount, date, block: 'wants', tag: 'Deudas', description: 'Abono', debtId: 'd1', createdAt: 1, ...x })
const sum = (l, k) => l.reduce((a, x) => a + x[k], 0)

// ---------- Cuotas e intereses ----------

test('sin interés: cuotas iguales y la última absorbe el redondeo', () => {
  const s = schedule(one({ principal: 10000, installmentsTotal: 3 }))
  assert.deepEqual(s.rows.map((r) => r.amount), [3333, 3333, 3334])
  assert.deepEqual([s.total, s.interest], [10000, 0])
})

test('tasa mensual: cuota fija francesa, capital completo e interés decreciente', () => {
  const s = schedule(one({ principal: 100000, interestRate: parsePct('2'), ratePeriod: 'monthly' }))
  assert.equal(s.installment, 9456) // 1000 al 2 % mensual en 12 cuotas = 94.56
  assert.equal(sum(s.rows, 'principal'), 100000)
  assert.equal(s.total, 100000 + s.interest)
  assert.equal(s.rows.at(-1).balance, 0)
  assert.ok(s.rows.every((r, i) => !i || r.interest < s.rows[i - 1].interest))
  assert.ok(Math.abs(s.rows.at(-1).amount - s.installment) < 12)
})

test('TEA: se convierte a mensual efectiva, no se divide entre 12', () => {
  const r = monthlyRate({ interestRate: parsePct('35.9'), ratePeriod: 'annual' })
  assert.ok(Math.abs((1 + r) ** 12 - 1.359) < 1e-9)
  assert.ok(r < 0.359 / 12)
  assert.equal(schedule(one({ principal: 100000, installmentsTotal: 1, interestRate: parsePct('12.6825'), ratePeriod: 'annual' })).installment, 101000)
})

test('tasa escrita: coma o punto, vacía es 0 y lo ambiguo se rechaza', () => {
  assert.deepEqual(['35,9 %', '35.9', '', '0', '1.23456', '1,234.5', '-3', 'x'].map(parsePct), [359000, 359000, 0, 0, null, null, null, null])
})

test('datos imposibles: se rechazan con un motivo', () => {
  const bad = (x) => { try { make(x); return '' } catch (e) { return e.message } }
  assert.match(bad({ name: ' ' }), /nombre/)
  assert.match(bad({ principal: 0 }), /monto/)
  assert.match(bad({ installmentsTotal: 0 }), /cuotas va de 1 a 480/)
  assert.match(bad({ installmentsPaid: 12 }), /menos que el total/)
  assert.match(bad({ interestRate: 2_000_0000 }), /tasa/)
  assert.match(bad({ nextDueDate: '2026-02-31' }), /fecha/)
  assert.match(bad({ principal: 5, installmentsTotal: 12 }), /cuota estable/)
  assert.match(bad({ debtType: 'x' }), /buena o mala/)
  assert.match(bad({ currency: 'USD' }), /./)
})

test('muchas combinaciones: el capital siempre cuadra', () => {
  for (const p of [9999, 123457, 5_000_000]) for (const n of [1, 2, 7, 36, 240]) for (const i of [0, 5000, 359000, 1200000]) {
    let d
    try { d = one({ principal: p, installmentsTotal: n, interestRate: i }) } catch { continue }
    const s = schedule(d)
    assert.equal(sum(s.rows, 'principal'), p)
    assert.ok(s.rows.every((r) => r.amount > 0 && Number.isSafeInteger(r.amount)))
  }
})

// ---------- Fechas ----------

test('fin de mes: el 31 cae el último día de los meses cortos y vuelve al 31', () => {
  const d = one({ nextDueDate: '2027-01-31' })
  assert.deepEqual([1, 2, 3, 4].map((n) => dueDate(d, n)), ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30'])
  const feb = one({ nextDueDate: '2027-02-28' })
  assert.equal(dueDate(feb, 2), '2027-03-28')
  assert.equal(dueDate(one({ nextDueDate: '2027-02-28', dueDay: 31 }), 2), '2027-03-31')
})

test('ya empezada: cuotas pagadas y próxima fecha son el punto de partida, sin crear gastos', () => {
  const d = one({ installmentsPaid: 4, nextDueDate: '2027-01-15' })
  const s = debtStatus(d, fin(), today)
  assert.deepEqual([s.installmentsPaid, s.next.number, s.next.date, s.remaining, s.paid], [4, 5, '2027-01-15', 80000, 40000])
  assert.deepEqual(s.payments, [])
})

test('vencida: cuenta las cuotas y desde cuándo, sin inventar mora', () => {
  const d = one({ nextDueDate: '2026-10-15' })
  const s = debtStatus(d, fin(), today)
  assert.deepEqual([s.overdue, s.next.date, s.remaining], [3, '2026-10-15', 120000])
  assert.equal(debtStatus(one({ nextDueDate: today }), fin(), today).overdue, 0)
})

// ---------- Abonos ----------

test('abono: la cuota cuenta entera; lo parcial queda a cuenta y no mueve la fecha', () => {
  const d = one()
  const st = (...l) => debtStatus(d, fin({ expenses: l }), today)
  let s = st(pay(4000))
  assert.deepEqual([s.installmentsPaid, s.partial, s.next.missing, s.next.date, s.remaining], [0, 4000, 6000, '2027-01-15', 116000])
  s = st(pay(4000), pay(6000, '2026-12-21'))
  assert.deepEqual([s.installmentsPaid, s.partial, s.next.date, s.remaining], [1, 0, '2027-02-15', 110000])
  s = st(pay(25000))
  assert.deepEqual([s.installmentsPaid, s.partial, s.next.date], [2, 5000, '2027-03-15'])
})

test('borrar o corregir el gasto corrige la deuda; pagada deja de estar activa', () => {
  const d = one({ installmentsTotal: 1 })
  const f = fin({ expenses: [pay(120000)] })
  const s = debtStatus(d, f, today)
  assert.deepEqual([s.active, s.remaining, s.next, s.progress, s.paidAt], [false, 0, null, 100, '2026-12-20'])
  assert.equal(debtStatus(d, { ...f, expenses: [] }, today).active, true)
  assert.equal(debtStatus(d, fin({ expenses: [pay(20000)] }), today).remaining, 100000)
})

test('un abono no puede pasar de lo que falta, ni ser futuro, ni de una deuda que no existe', () => {
  const debts = make()
  const err = (prev, next, d = debts, f = fin()) => paymentError(prev, next, d, f, today)
  assert.match(err(null, pay(120001)), /Es más de lo que falta/)
  assert.equal(err(null, pay(120000)), '')
  assert.match(err(null, pay(100, '2026-12-25')), /ya lo pagaste/)
  assert.match(err(null, pay(100, today, { debtId: 'otra' })), /ya no existe/)
  // Al editar, el propio abono no cuenta dos veces.
  const f = fin({ expenses: [pay(120000)] })
  assert.equal(err(f.expenses[0], { ...f.expenses[0], amount: 110000 }, debts, f), '')
  // Un gasto de una deuda eliminada se sigue pudiendo corregir.
  assert.equal(err(f.expenses[0], { ...f.expenses[0], amount: 5 }, defaultDebts(), f), '')
})

test('vista previa antes de confirmar: no guarda nada', () => {
  const debts = make()
  const f = fin()
  const p = paymentPreview(debts.items[0], { amount: 10000, date: today }, debts, f, today)
  assert.deepEqual([p.before.installmentsPaid, p.after.installmentsPaid, p.after.next.date, p.amount], [0, 1, '2027-02-15', 10000])
  assert.equal(f.expenses.length, 0)
  assert.match(paymentPreview(debts.items[0], { amount: null, date: today }, debts, f, today).error, /mayor que 0/)
})

test('acciones: el abono es un gasto con debtId; dar por pagada y reabrir no crean gastos', () => {
  let state = defaultDebts()
  let finance = fin()
  const api = createDebtActions({
    fin: () => ({ finance, saveExpense: (x) => { finance = fin({ ...finance, expenses: [...finance.expenses, { ...x, id: `e${finance.expenses.length}` }] }); return { ok: true } } }),
    read: () => state, investments: () => ({ items: [] }), today: () => today, newId: () => 'd1',
    update: (fn) => { try { state = fn(state); return { ok: true } } catch (e) { return { ok: false, error: e.message } } },
  })
  assert.deepEqual(api.create(base), { ok: true, id: 'd1' })
  assert.equal(api.pay('d1', { amount: 10000, date: today }).ok, true)
  assert.deepEqual(finance.expenses.map((e) => [e.debtId, e.amount, e.block, e.tag]), [['d1', 10000, 'wants', 'Deudas']])
  assert.equal(api.pay('d1', { amount: 999999, date: today }).ok, false)
  assert.equal(api.settle('d1').ok, true)
  let s = debtStatus(state.items[0], finance, today)
  assert.deepEqual([s.active, s.settled, s.waived, finance.expenses.length], [false, true, 110000, 1])
  assert.match(api.pay('d1', { amount: 100, date: today }).error, /dada por pagada/)
  assert.equal(api.reopen('d1').ok, true)
  s = debtStatus(state.items[0], finance, today)
  assert.deepEqual([s.active, s.remaining], [true, 110000])
  assert.equal(api.edit('d1', { principal: 5000, installmentsTotal: 1 }).ok, false) // ya abonó más
  assert.equal(api.remove('d1').ok, true)
  assert.equal(finance.expenses.length, 1)
})

test('editar: cambia los datos sin tocar abonos; la moneda no se cambia con abonos', () => {
  const f = fin({ expenses: [pay(10000)] })
  const env = { finance: f, today, now: 20 }
  const d = editDebt(make(), 'd1', { installmentsTotal: 6 }, env).items[0]
  assert.equal(debtStatus(d, f, today).installment, 20000)
  assert.throws(() => editDebt(make(), 'd1', { currency: 'USD', fxRate: 4 * RATE_SCALE }, env), /moneda no se puede cambiar/)
  assert.equal(editDebt(make({ debtType: 'good', investmentId: undefined }), 'd1', { nextDueDate: '2027-01-31' }, env).items[0].dueDay, 31)
})

// ---------- Multidivisa ----------

test('en otra moneda: saldo en la suya y consolidado en la principal con el tipo de hoy', () => {
  const f = fin({ rates: { USD: { rate: 4 * RATE_SCALE, at: 1 } } })
  const debts = make({ currency: 'USD', fxRate: 3 * RATE_SCALE, principal: 12000 }, { finance: f })
  const d = debts.items[0]
  const x = { ...paymentExpense(d, { amount: 1000, date: today, rate: 3.5 * RATE_SCALE }, f), id: 'p' }
  const g = fin({ rates: f.rates, expenses: [{ ...x, amount: 3500 }] })
  assert.equal(g.expenses[0].fx.amount, 1000)
  const s = debtStatus(d, g, today)
  assert.deepEqual([s.installmentsPaid, s.remaining, s.base.remaining, s.base.paid], [1, 11000, 44000, 3500])
  assert.equal(debtStatus(d, fin(), today).base.remaining, 36000) // sin tipo en Finanzas, el del registro
  assert.match(paymentError(null, pay(3500), debts, f, today), /está en USD/)
})

// ---------- Estado vacío ----------

test('sin deudas activas: «Sin deudas por el momento.»', () => {
  assert.equal(NO_DEBTS, 'Sin deudas por el momento.')
  assert.equal(debtTotals(defaultDebts(), fin(), today).count, 0)
  const paid = settleDebt(make(), 'd1', { finance: fin(), today, now: 20 })
  assert.equal(debtTotals(paid, fin(), today).count, 0)
  assert.equal(debtTotals(reopenDebt(paid, 'd1', 30), fin(), today).count, 1)
  assert.deepEqual([debtAlerts(defaultDebts(), fin(), today), dueBetween(defaultDebts(), fin(), '', '2030-01-01', today)], [[], []])
})

// ---------- Deuda buena ----------

const inv = { items: [{ id: 'taller', name: 'Taller', status: 'active' }] }
test('deuda buena: cuánto falta para pagarla frente al retorno de su inversión', () => {
  const debts = make({ debtType: 'good', investmentId: 'taller' }, { investments: inv })
  const d = debts.items[0]
  assert.equal(d.block, 'savings')
  const f = fin({ expenses: [pay(30000, '2026-12-20', { block: 'savings' })], extras: [{ id: 'r', amount: 45000, date: '2026-12-21', description: 'Venta', investmentId: 'taller' }] })
  const s = debtStatus(d, f, today)
  assert.match(leftText(s), /^Te faltan .*900.* para terminar de pagar la deuda$/)
  const r = debtReturn(d, s, f, inv)
  assert.deepEqual([r.returned, r.returnPct, r.debtPct, r.gap], [45000, 37, 25, 15000])
  assert.match(returnText(r, 'PEN'), /el retorno cubre lo que has pagado/)
  assert.match(returnText({ ...r, gap: -5000 }, 'PEN'), /por detrás/)
  assert.equal(debtsOfInvestment('taller', debts, f, today).length, 1)
  assert.equal(debtsOfInvestment('taller', settleDebt(debts, 'd1', { finance: f, today }), f, today).length, 0) // pagada: vuelve lo de siempre
  assert.equal(debtReturn(d, s, f, { items: [] }), null) // inversión eliminada
  assert.throws(() => make({ debtType: 'good', investmentId: 'nada' }, { investments: inv }), /ya no existe/)
  assert.equal(make({ debtType: 'bad', investmentId: 'taller' }, { investments: inv }).items[0].investmentId, undefined)
})

test('deuda buena: pagarla no cuenta como ahorro para una meta', () => {
  const f = fin({ expenses: [pay(30000, today, { block: 'savings' }), { id: 'a', amount: 500, date: today, block: 'savings', tag: 'Viaje' }] })
  assert.deepEqual(savingsOf(f).map((x) => x.id), ['a'])
})

// ---------- Deuda mala ----------

const income = { id: 'i', amount: 200000, date: '2026-12-01', description: 'Sueldo' }
test('deuda mala: ocupa Gustos una sola vez y descuenta la cuota que falta', () => {
  const debts = make({ nextDueDate: '2026-12-28' })
  const f = fin({ extras: [income], expenses: [pay(4000)] })
  const period = periodOf('monthly', fromKey(today))
  const summary = periodSummary(f, period, today)
  const wants = summary.blocks.find((b) => b.id === 'wants')
  assert.equal(wants.spent, 4000)
  const w = wantsImpact(debts, f, summary, period, today)
  assert.deepEqual([w.spent, w.due, w.left], [4000, 6000, wants.free - 6000])
  assert.match(wantsText(w, 'PEN'), /ya se fue en deudas.*primero la cuota/)
  assert.equal(wantsText({ spent: 0, due: 0, left: 1 }, 'PEN'), '')
  assert.match(wantsText({ spent: 0, due: 10, left: -1 }, 'PEN'), /no queda para gustos nuevos/)
  // En Necesidades no toca Gustos.
  assert.equal(wantsImpact(make({ block: 'needs', nextDueDate: '2026-12-28' }), fin(), summary, period, today).due, 0)
})

test('deuda mala: veredicto mensual, plan, cierre y resumen anual', () => {
  const f = fin({ extras: [{ ...income, date: '2026-11-02' }], expenses: [pay(20000, '2026-11-10')] })
  const c = cycleStats(f, periodOf2('2026-11'), today)
  assert.equal(c.debt, 20000)
  assert.equal(improvementPlan('finance', c).areas[0].name, 'Deudas de consumo')
  assert.match(financeAdvice(c)[0], /consumo pasado.*dejarla en cero/)
  const stats = closeFinanceMonth(defaultStats(), { finance: f, today }, '2026-11')
  assert.equal(stats.financeClosings['2026-11'].debt, 20000)
  assert.equal(stats.financeClosings['2026-11'].advice[0].name, 'Deudas de consumo')
  const s = buildSummary({ habits: { habits: [], completions: {} }, finance: f, stats, goals: { items: [] } }, 2026, today)
  assert.deepEqual(s.finance.debt, { paid: 20000, wants: 20000 })
  assert.equal(s.finance.spent, 20000) // no se suma otra vez
  assert.ok(yearVerdict(s).tips.some((t) => /consumo pasado/.test(t)))
  assert.match(yearReport(s), /Abonado a deudas/)
})
const periodOf2 = (month) => ({ month, start: `${month}-01`, end: `${month}-30`, type: 'monthly' })

test('sin deudas, nada cambia en el veredicto', () => {
  const f = fin({ extras: [{ ...income, date: '2026-11-02' }], expenses: [{ id: 'x', amount: 20000, date: '2026-11-10', block: 'wants', tag: '' }] })
  const c = cycleStats(f, periodOf2('2026-11'), today)
  assert.equal(c.debt, 0)
  assert.ok(!improvementPlan('finance', c).areas.some((a) => a.name === 'Deudas de consumo'))
  assert.ok(!('debt' in closeFinanceMonth(defaultStats(), { finance: f, today }, '2026-11').financeClosings['2026-11']))
})

// ---------- Avisos, Calendario y total comprometido ----------

test('avisos y Calendario: la cuota aparece por pagar y desaparece al abonarla', () => {
  const debts = make({ nextDueDate: '2026-12-26' })
  assert.deepEqual(debtAlerts(debts, fin(), today).map((a) => [a.days, a.amount]), [[2, 10000]])
  const items = (f) => [...financeByDay(f, { from: '2026-12-01', to: '2027-01-31', today, debts }).values()].flat().filter((x) => x.source === 'debt').map((x) => [x.date, x.amount, x.scheduled, x.targetId])
  assert.deepEqual(items(fin()), [['2026-12-26', 10000, true, 'd1'], ['2027-01-26', 10000, true, 'd1']])
  assert.deepEqual(items(fin({ expenses: [pay(10000)] })), [['2027-01-26', 10000, true, 'd1']])
  assert.equal(debtAlerts(make({ nextDueDate: '2026-12-01' }), fin(), today)[0].days, -23)
})

test('pagos recurrentes: tipo deducido, filtros y subtotales; las cuotas van aparte', () => {
  const rule = (id, amount, x = {}) => ({ id, name: id, amount, day: 5, block: 'needs', tag: '', startDate: '2026-01-01', active: true, createdAt: 1, lastProcessed: '', ...x })
  const f = fin({ fixedExpenses: [rule('luz', 8000), rule('spotify', 2000, { block: 'wants', sub: { cycle: 'monthly' } }), rule('nube', 12000, { sub: { cycle: 'yearly', month: 3 } }), rule('gym', 5000, { active: false })] })
  const ids = (k) => recurringList(f, today, k).map((r) => r.id).sort()
  assert.deepEqual([ids('all'), ids('fixed'), ids('sub')], [['gym', 'luz', 'nube', 'spotify'], ['gym', 'luz'], ['nube', 'spotify']])
  const t = fixedPayments(f, today)
  assert.deepEqual([t.fixed, t.subs, t.monthly, t.subsYearly], [8000, 3000, 11000, 36000])
  const c = debtCommitment(make(), f, today)
  assert.deepEqual([c.monthly, c.byBlock.wants, c.count], [10000, 10000, 1])
  assert.equal(debtCommitment(make({ installmentsTotal: 1 }), f, today).count, 0) // un pago único no es mensual
})

test('avisa de lo que se contaría dos veces', () => {
  const f = fin({ expenses: [{ id: 'c', amount: 120000, date: today, block: 'wants', description: 'Compra', tag: '' }], fixedExpenses: [{ id: 'r', name: 'Cuota laptop', amount: 10000, day: 5, block: 'wants', tag: '', startDate: '2026-01-01', active: true }] })
  const n = doubleCountNotes({ ...base, fxRate: RATE_SCALE }, f)
  assert.equal(n.length, 2)
  assert.match(doubleCountNotes({ ...base, name: 'X', fxRate: RATE_SCALE }, fin({ extras: [{ id: 'l', amount: 120000, date: today, description: 'Préstamo de Ana' }] }))[0], /ingreso extra/)
  assert.deepEqual(doubleCountNotes({ ...base, fxRate: RATE_SCALE }, fin()), [])
})

// ---------- Guardado, sincronización y años ----------

test('documento: viaja con respaldo y nube; uno antiguo sin deudas se lee vacío', () => {
  const doc = buildDoc({ finance: fin({ expenses: [pay(10000)] }), debts: make() })
  const back = parseRow(JSON.parse(JSON.stringify(toRow(doc))))
  assert.deepEqual([back.debts, back.finance.expenses[0].debtId], [doc.debts, 'd1'])
  assert.equal(isEmptyDoc(buildDoc({ debts: make() })), false)
  const { debts: _d, ...old } = toRow(doc)
  assert.deepEqual(parseRow(old).debts, defaultDebts())
  assert.equal(SCHEMA, 23)
})

test('datos dañados: lo que no vale se descarta y lo demás queda', () => {
  const good = make().items[0]
  assert.equal(validateDebts({ items: [good, { ...good, id: 'x', principal: 'mucho' }, null, { ...good, id: 'y', installmentsPaid: 12 }] }).items.length, 1)
  assert.throws(() => validateDebts([]), /formato/)
})

test('unión: cambios de los dos lados, sin resucitar lo borrado y sin depender del orden', () => {
  const start = make()
  const stamps = { d1: start.items[0].at }
  const env = { finance: fin(), today }
  const a = editDebt(start, 'd1', { name: 'Laptop nueva' }, { ...env, now: 20 })
  const b = settleDebt(start, 'd1', { ...env, now: 30 })
  const m = mergeDebts(a, b, stamps)
  assert.deepEqual(m, mergeDebts(b, a, stamps))
  assert.deepEqual([m.items[0].name, m.items[0].settledAt], ['Laptop nueva', today])
  assert.equal(mergeDebts(start, removeDebt(start, 'd1'), stamps).items.length, 0)
  assert.equal(mergeDebts(start, make({}, { id: 'd2' }), {}).items.length, 2)
  assert.equal(importDebts(start, defaultDebts()).items.length, 1)
})

test('borrar un año: lo abonado queda en la marca y la deuda no cambia', () => {
  const debts = make()
  const f = fin({ expenses: [pay(4000, '2026-03-01'), pay(6000, '2026-03-01'), pay(10000, '2027-01-02')] })
  const mark = cleanMark({ to: '2026-12-31', at: 1, digest: 'x', payments: paymentsUpTo(f, '2026-12-31') })
  assert.deepEqual(mark.payments, [{ id: 'd1', date: '2026-03-01', amount: 10000 }])
  const g = { ...f, purged: mark, expenses: f.expenses.filter((x) => x.date > '2026-12-31') }
  const pick = ({ installmentsPaid, remaining, next }) => ({ installmentsPaid, remaining, next })
  assert.deepEqual(pick(debtStatus(debts.items[0], g, '2027-01-10')), pick(debtStatus(debts.items[0], f, '2027-01-10')))
})
