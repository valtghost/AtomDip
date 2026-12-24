// Metas: fecha inmutable, puntos, penalización por ciclo y su efecto en la nota.
import test from 'node:test'
import assert from 'node:assert/strict'
import { canRemove, createGoal, defaultGoals, fixedOf, goalError, goalScore, goalStats, importGoals, mergeGoals, removeGoal, reopenGoal, settleGoal, validateGoals } from '../src/lib/goals.js'
import { closeMonth, defaultStats, monthStats, validateStats } from '../src/lib/stats.js'

const make = (over = {}, today = '2026-12-10', now = 1) => createGoal(defaultGoals(), { title: 'Leer 3 libros', points: 5, targetDate: '2027-01-20', ...over }, today, now)
const id = (s) => s.items[0].id
const s0 = make()
const DEC = { month: '2026-12', start: '2026-12-01', end: '2026-12-31' }
const JAN = { month: '2027-01', start: '2027-01-01', end: '2027-01-31' }
const FEB = { month: '2027-02', start: '2027-02-01', end: '2027-02-28' }
const state = (s, p, today) => goalStats(s, p, today).rows[0]?.state ?? null

test('la fecha, los puntos y la creación salen del id: ninguna vía los cambia', () => {
  const s = make()
  const g = s.items[0]
  assert.deepEqual(fixedOf(g.id), { targetDate: '2027-01-20', createdAt: '2026-12-10', points: 5 })
  const forged = validateGoals({ items: [{ ...g, targetDate: '2030-01-01', points: 1, createdAt: '2020-01-01' }] })
  assert.deepEqual(forged, s)
  for (const r of [mergeGoals(s, { items: [{ ...g, targetDate: '2030-01-01', at: 99 }] }, {}), importGoals(s, { items: [{ ...g, targetDate: '2030-01-01', at: 99 }] })]) assert.equal(r.items[0].targetDate, '2027-01-20')
  for (const bad of ['x', 'meta.2027-02-30.2026-12-10.5.abcdef', 'meta.2026-12-10.2026-12-10.5.abcdef', 'meta.2027-01-20.2026-12-10.11.abcdef', '__proto__']) assert.equal(validateGoals({ items: [{ ...g, id: bad }] }).items.length, 0)
  assert.throws(() => validateGoals([]))
})

test('crear: desde mañana, puntos de 1 a 10 y un máximo de abiertas', () => {
  const e = (x) => goalError({ title: 'A', points: 5, targetDate: '2026-12-11', ...x }, defaultGoals(), '2026-12-10')
  assert.equal(e({}), '')
  for (const x of [{ title: '  ' }, { points: 0 }, { points: 11 }, { points: 2.5 }, { targetDate: '2026-12-10' }, { targetDate: '2026-02-30' }, { targetDate: '2040-01-01' }]) assert.ok(e(x))
  let s = defaultGoals()
  for (let i = 0; i < 30; i++) s = createGoal(s, { title: `M${i}`, points: 1, targetDate: '2027-01-01' }, '2026-12-10')
  assert.throws(() => createGoal(s, { title: 'otra', points: 1, targetDate: '2027-01-01' }, '2026-12-10'), /30 metas/)
})

test('cumplida a tiempo suma una vez y nunca resta; el mismo día límite vale', () => {
  const s = settleGoal(s0, id(s0), 'done', '2027-01-20')
  assert.equal(state(s, DEC, '2027-02-10'), null)
  assert.deepEqual([goalStats(s, JAN, '2027-02-10').earned, goalStats(s, JAN, '2027-02-10').penalty], [5, 0])
  assert.equal(state(s, FEB, '2027-02-10'), null)
  assert.deepEqual(goalScore(s, defaultStats(), '2027-05-01'), { earned: 5, lost: 0, total: 5 })
})

test('vencida: resta cada ciclo hasta cumplirla; tarde no suma', () => {
  assert.equal(state(s0, JAN, '2027-01-20'), null) // el día límite aún se puede cumplir
  assert.equal(state(s0, JAN, '2027-01-21'), 'overdue')
  assert.equal(state(s0, DEC, '2027-03-05'), null)
  assert.deepEqual([JAN, FEB].map((p) => goalStats(s0, p, '2027-03-05').penalty), [5, 5])
  const late = settleGoal(s0, id(s0), 'done', '2027-02-03')
  assert.deepEqual([JAN, FEB].map((p) => state(late, p, '2027-03-05')), ['overdue', 'late'])
  assert.deepEqual(goalScore(late, defaultStats(), '2027-03-05'), { earned: 0, lost: 5, total: -5 })
  assert.deepEqual(goalScore(s0, defaultStats(), '2027-03-05'), { earned: 0, lost: 15, total: -15 })
  const same = settleGoal(s0, id(s0), 'done', '2027-01-25') // tarde pero en el mismo ciclo: ni suma ni resta
  assert.deepEqual(goalScore(same, defaultStats(), '2027-03-05'), { earned: 0, lost: 0, total: 0 })
})

test('abandonar o borrar no esquiva: penaliza una vez y solo se elimina el día en que se creó', () => {
  const gone = settleGoal(s0, id(s0), 'dropped', '2026-12-20')
  assert.deepEqual([DEC, JAN, FEB].map((p) => goalStats(gone, p, '2027-03-05').penalty), [5, 0, 0])
  assert.equal(goalScore(gone, defaultStats(), '2027-03-05').total, -5)
  const after = settleGoal(s0, id(s0), 'dropped', '2027-02-10')
  assert.deepEqual([JAN, FEB].map((p) => state(after, p, '2027-03-05')), ['overdue', 'dropped'])
  assert.equal(canRemove(s0.items[0], '2026-12-10'), true)
  assert.equal(removeGoal(s0, id(s0), '2026-12-10').items.length, 0)
  assert.throws(() => removeGoal(s0, id(s0), '2026-12-11'), /abandonarla/)
  assert.throws(() => settleGoal(gone, id(gone), 'done', '2026-12-21'), /cerrada/)
})

test('deshacer solo el mismo día', () => {
  const done = settleGoal(s0, id(s0), 'done', '2026-12-15', 10)
  assert.equal(reopenGoal(done, id(done), '2026-12-15', 11).items[0].state, 'open')
  assert.throws(() => reopenGoal(done, id(done), '2026-12-16'), /mismo día/)
})

test('nota: resta con un tope de 30, no sube por metas cumplidas, y sin hábitos no hay nota', () => {
  const habits = [{ id: 'h', name: 'Leer', freq: { type: 'daily' }, createdAt: '2027-01-01' }]
  const completions = Object.fromEntries(Array.from({ length: 31 }, (_, i) => [`2027-01-${String(i + 1).padStart(2, '0')}`, ['h']]))
  let goals = s0
  const pct = (g, today = '2027-02-01') => closeMonth(defaultStats(), { habits, completions, today, goals: g }, '2027-01', { now: 1 }).closings['2027-01'].pct
  assert.equal(pct(undefined), 100)
  assert.equal(pct(s0), 95)
  assert.equal(pct(settleGoal(s0, id(s0), 'done', '2027-01-10')), 100)
  for (let i = 0; i < 5; i++) goals = createGoal(goals, { title: `M${i}`, points: 10, targetDate: '2027-01-05' }, '2026-12-12')
  assert.equal(pct(goals), 70)
  assert.equal(monthStats([], {}, defaultStats(), '2027-01-25', [], {}, { goals }).pct, null)
  assert.equal(monthStats(habits, completions, defaultStats(), '2027-01-25', [], {}, { goals: s0 }).goalPenalty, 5)
})

test('un cierre guardado no cambia al cumplir después, y su nota siempre cuadra con lo que guarda', () => {
  const habits = [{ id: 'h', name: 'Leer', freq: { type: 'daily' }, createdAt: '2027-01-31' }]
  const stats = closeMonth(defaultStats(), { habits, completions: { '2027-01-31': ['h'] }, today: '2027-02-01', goals: s0 }, '2027-01', { now: 1 })
  assert.deepEqual([stats.closings['2027-01'].pct, stats.closings['2027-01'].goals], [95, [{ title: 'Leer 3 libros', points: 5, state: 'overdue' }]])
  assert.deepEqual(validateStats(stats), stats)
  const forged = validateStats({ ...stats, closings: { '2027-01': { ...stats.closings['2027-01'], pct: 100 } } })
  assert.equal(forged.closings['2027-01'].pct, 95)
  assert.throws(() => closeMonth(stats, { habits, completions: {}, today: '2027-02-03', goals: settleGoal(s0, id(s0), 'done', '2027-02-02') }, '2027-01'), /ya está cerrado/)
})

test('día de cierre propio y cambio de año: cada ciclo, una vez', () => {
  const stats = { ...defaultStats(), closingDay: 15 }
  const s = make({ targetDate: '2026-12-20' }) // ciclo «enero»: del 16 dic al 15 ene
  assert.deepEqual(goalScore(s, stats, '2027-01-10'), { earned: 0, lost: 5, total: -5 })
  assert.deepEqual(goalScore(s, stats, '2027-01-17'), { earned: 0, lost: 10, total: -10 })
})

test('unión: da igual el orden; vale el primer cierre definitivo, y lo borrado al crearla no vuelve', () => {
  const done = settleGoal(s0, id(s0), 'done', '2026-12-15', 10)
  const dropped = settleGoal(s0, id(s0), 'dropped', '2026-12-18', 20)
  for (const [a, b] of [[done, dropped], [dropped, done]]) assert.equal(mergeGoals(a, b, {}).items[0].state, 'done')
  const undone = reopenGoal(done, id(done), '2026-12-15', 30)
  for (const [a, b] of [[done, undone], [undone, done]]) assert.equal(mergeGoals(a, b, {}).items[0].state, 'open')
  const base = { [id(s0)]: 1 }
  assert.equal(mergeGoals(s0, defaultGoals(), base).items.length, 0) // eliminada en el otro lado
  assert.equal(mergeGoals(done, defaultGoals(), base).items.length, 1) // pero cumplida aquí: se queda
  assert.equal(importGoals(dropped, s0).items[0].state, 'dropped') // un respaldo viejo no la reabre
})
