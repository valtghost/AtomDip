// Finanzas en el Calendario: qué ítems salen en cada día, calculados desde el estado de Finanzas.
import test from 'node:test'
import assert from 'node:assert/strict'
import { compactOrder, dayBalance, financeByDay, normalizeFilter, showsFinance, showsHabits } from '../src/lib/calendarFinance.js'
import { formatMoney, validateFinance } from '../src/lib/finance.js'
import { editRule, processRecurring } from '../src/lib/recurrence.js'
import { TODAY } from './helpers.js'

const rule = (id, name, amount, day, extra = {}) => ({ id, name, amount, day, active: true, startDate: '2026-01-01', lastProcessed: TODAY, createdAt: 0, ...extra })
const load = (extra = {}) => validateFinance({
  currency: 'PEN', categories: [{ id: 'c', name: 'Comida', color: 'sky', block: 'needs' }],
  fixedIncomes: [], fixedExpenses: [], incomes: [], expenses: [], extras: [], ...extra,
}, TODAY)
const show = (state, from, to, today = TODAY) =>
  [...financeByDay(state, { from, to, today }).values()].flat().map((x) => `${x.date} ${x.name} ${x.amount} ${x.scheduled ? 'prog' : 'reg'}`).sort()

test('día 30 y 31: último día en febrero normal y bisiesto, y en meses de 30', () => {
  const s = load({ fixedExpenses: [rule('a', 'Alquiler', 90000, 30, { categoryId: 'c' })], fixedIncomes: [rule('b', 'Sueldo', 200000, 31)] })
  assert.deepEqual(show(s, '2027-02-01', '2027-02-28'), ['2027-02-28 Alquiler 90000 prog', '2027-02-28 Sueldo 200000 prog'])
  assert.deepEqual(show(s, '2028-02-01', '2028-02-29'), ['2028-02-29 Alquiler 90000 prog', '2028-02-29 Sueldo 200000 prog'])
  assert.deepEqual(show(s, '2027-04-01', '2027-04-30'), ['2027-04-30 Alquiler 90000 prog', '2027-04-30 Sueldo 200000 prog'])
  assert.deepEqual(show(s, '2041-05-01', '2041-05-31'), ['2041-05-30 Alquiler 90000 prog', '2041-05-31 Sueldo 200000 prog']) // mes lejano
})

test('pasado y hoy: solo lo registrado; después de hoy: lo programado', () => {
  const s = load({
    fixedIncomes: [rule('a', 'Abono', 100000, 5), rule('b', 'Sueldo', 200000, 21), rule('d', 'Bono', 5000, 22)],
    incomes: [{ id: 'm1', description: 'Abono', amount: 95000, date: '2026-12-05', ruleId: 'a', occurrence: '2026-12-05' }],
  })
  assert.deepEqual(show(s, '2026-11-01', '2026-11-30'), [])
  assert.deepEqual(show(s, '2026-12-01', '2026-12-31'), ['2026-12-05 Abono 95000 reg', '2026-12-22 Bono 5000 prog'])
  assert.deepEqual(show(s, '2027-01-05', '2027-01-05'), ['2027-01-05 Abono 100000 prog'])
})

test('sin duplicados: una ocurrencia registrada no sale además como programada', () => {
  // Movimiento de una ocurrencia futura (p. ej. reloj atrasado), movido a otra fecha por el usuario.
  const s = load({
    fixedExpenses: [rule('a', 'Luz', 8000, 28, { categoryId: 'c', lastProcessed: '' })],
    expenses: [{ id: 'm', description: 'Luz', amount: 7500, date: '2026-12-26', categoryId: 'c', ruleId: 'a', occurrence: '2026-12-28' }],
  })
  assert.deepEqual(show(s, '2026-12-01', '2026-12-31'), ['2026-12-26 Luz 7500 reg'])
  // Rejilla que no incluye la fecha a la que se movió: tampoco reaparece.
  assert.deepEqual(show(s, '2026-12-28', '2027-01-03'), [])
})

test('del registro automático al calendario; borrar el movimiento no lo hace reaparecer', () => {
  const s0 = load({ fixedExpenses: [rule('a', 'Alquiler', 90000, 21, { categoryId: 'c', lastProcessed: '2026-12-20' })] })
  assert.deepEqual(show(s0, '2026-12-21', '2027-01-21', '2026-12-20'), ['2026-12-21 Alquiler 90000 prog', '2027-01-21 Alquiler 90000 prog'])
  const s1 = processRecurring(s0, TODAY)
  assert.deepEqual(show(s1, '2026-12-21', '2027-01-21'), ['2026-12-21 Alquiler 90000 reg', '2027-01-21 Alquiler 90000 prog'])
  const s2 = processRecurring({ ...s1, expenses: [] }, TODAY)
  assert.deepEqual(show(s2, '2026-12-21', '2027-01-21'), ['2027-01-21 Alquiler 90000 prog'])
})

test('regla pausada, eliminada o con fecha de inicio futura', () => {
  const r = rule('a', 'Netflix', 4500, 10, { categoryId: 'c' })
  const past = [{ id: 'm', description: 'Netflix', amount: 4500, date: '2026-12-10', categoryId: 'c', ruleId: 'a', occurrence: '2026-12-10' }]
  const range = ['2026-12-01', '2027-02-28']
  assert.deepEqual(show(load({ fixedExpenses: [{ ...r, active: false }], expenses: past }), ...range), ['2026-12-10 Netflix 4500 reg'])
  assert.deepEqual(show(load({ expenses: past }), ...range), ['2026-12-10 Netflix 4500 reg'])
  assert.deepEqual(show(load({ fixedExpenses: [{ ...r, startDate: '2027-01-11' }] }), ...range), ['2027-02-10 Netflix 4500 prog'])
})

test('editar una regla solo cambia lo futuro', () => {
  const r = rule('a', 'Sueldo', 200000, 5)
  const incomes = [{ id: 'm', description: 'Sueldo', amount: 200000, date: '2026-12-05', ruleId: 'a', occurrence: '2026-12-05' }]
  const s = load({ incomes, fixedIncomes: [editRule(r, { name: 'Sueldo nuevo', amount: 250000, day: 7 }, TODAY)] })
  assert.deepEqual(show(s, '2026-12-01', '2027-01-31'), ['2026-12-05 Sueldo 200000 reg', '2027-01-07 Sueldo nuevo 250000 prog'])
})

test('nombres exactos, tipo y destino de cada ítem; sin descripción, el título de Finanzas', () => {
  const s = load({
    extras: [{ id: 'x1', description: 'Venta  de BICI (Ana)', amount: 30000, date: '2026-12-30' }, { id: 'x2', description: '', amount: 100, date: '2026-12-30' }],
    expenses: [{ id: 'e1', description: '', amount: 2550, date: '2026-12-30', categoryId: 'c' }],
    fixedExpenses: [rule('r', 'Alquiler depto. 4B', 90000, 30, { categoryId: 'c' })],
  })
  const day = financeByDay(s, { from: '2026-12-30', to: '2026-12-30', today: TODAY }).get('2026-12-30')
  assert.deepEqual(day.map((x) => [x.name, x.kind, x.source, x.targetId]), [
    ['Venta  de BICI (Ana)', 'income', 'extra', 'x1'],
    ['Ingreso extra', 'income', 'extra', 'x2'],
    ['Comida', 'expense', 'expense', 'e1'],
    ['Alquiler depto. 4B', 'expense', 'fixed', 'r'],
  ])
  assert.equal(dayBalance(day), 30100 - 92550)
  assert.deepEqual(compactOrder(day).map((x) => x.targetId), ['x1', 'e1', 'x2', 'r']) // se ven los dos tipos
  assert.equal(new Set(day.map((x) => x.key)).size, 4)
})

test('es de solo lectura: no modifica el estado de Finanzas', () => {
  const s = load({ fixedIncomes: [rule('a', 'Sueldo', 200000, 5)], extras: [{ id: 'x', description: 'Extra', amount: 1, date: '2026-12-24' }] })
  const before = JSON.stringify(s)
  financeByDay(s, { from: '2026-12-01', to: '2027-12-31', today: TODAY })
  assert.equal(JSON.stringify(s), before)
})

test('filtro Todo / Hábitos / Finanzas', () => {
  const shows = (f) => [showsHabits(f), showsFinance(f)]
  assert.deepEqual(shows('all'), [true, true])
  assert.deepEqual(shows('habits'), [true, false])
  assert.deepEqual(shows('finance'), [false, true])
  assert.equal(normalizeFilter('finance'), 'finance')
  assert.equal(normalizeFilter(null), 'all')
  assert.equal(normalizeFilter('otro'), 'all')
})

test('monto compacto: sin decimales solo si es entero', () => {
  assert.match(formatMoney(150000, 'PEN', true), /1,500$/)
  assert.match(formatMoney(150050, 'PEN', true), /1,500\.50$/)
  assert.match(formatMoney(150000, 'PEN'), /1,500\.00$/)
})
