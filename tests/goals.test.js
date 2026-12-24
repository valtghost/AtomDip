// Metas: fecha inmutable, vínculos, puntos, penalización solo en el mes de la fecha límite, ahorro y constancia.
import test from 'node:test'
import assert from 'node:assert/strict'
import { canRemove, constancy, createGoal, defaultGoals, fixedOf, goalError, goalScore, goalStats, importGoals, linkable, mergeGoals, removeGoal, reopenGoal, resolveGoals, savingProgress, settleGoal, validateGoals } from '../src/lib/goals.js'
import { activeGoals, goalAlerts, goalProgress, profile } from '../src/lib/goalLinks.js'
import { closeMonth, defaultStats, monthStats, validateStats } from '../src/lib/stats.js'
import { closeFinanceMonth, financeStats } from '../src/lib/financeStats.js'
import { defaultFinance, validateFinance } from '../src/lib/finance.js'
import { buildDoc } from '../src/lib/cloud/document.js'

const daily = { type: 'daily' }
const HABITS = [{ id: 'h', name: 'Leer', freq: daily, createdAt: '2026-12-01' }, { id: 'k', name: 'Correr', freq: daily, createdAt: '2026-12-01' }]
const add = (goals, over = {}, today = '2026-12-10', now = 1) => createGoal(goals, { title: 'Leer 3 libros', type: 'habits', habitIds: ['h'], targetDate: '2027-01-20', ...over }, { habits: HABITS, today, now })
const make = (over, today, now) => add(defaultGoals(), over, today, now)
const saving = (over = {}, today = '2026-12-10') => make({ title: 'Viaje', type: 'saving', amount: 10000, ...over }, today)
const id = (s) => s.items[0].id
const s0 = make()
const DEC = { month: '2026-12', start: '2026-12-01', end: '2026-12-31' }
const JAN = { month: '2027-01', start: '2027-01-01', end: '2027-01-31' }
const FEB = { month: '2027-02', start: '2027-02-01', end: '2027-02-28' }
const penalties = (s, today) => [DEC, JAN, FEB].map((p) => goalStats(s, p, today).penalty)
const range = (from, to) => { const out = []; for (let d = new Date(`${from}T12:00Z`); d.toISOString().slice(0, 10) <= to; d.setUTCDate(d.getUTCDate() + 1)) out.push(d.toISOString().slice(0, 10)); return out }
const allDone = (from, to) => Object.fromEntries(range(from, to).map((d) => [d, ['h', 'k']]))

test('targetDate es inmutable: sale del id y ni la app, ni un respaldo, ni la nube, ni una unión la cambian', () => {
  const g = s0.items[0]
  assert.deepEqual(fixedOf(g.id), { targetDate: '2027-01-20', createdAt: '2026-12-10' })
  const forged = { ...g, targetDate: '2030-01-01', createdAt: '2020-01-01', at: 99 }
  for (const r of [validateGoals({ items: [forged] }), mergeGoals(s0, { items: [forged] }, {}), importGoals(s0, { items: [forged] }), buildDoc({ goals: { items: [forged] } }).goals]) {
    assert.deepEqual([r.items[0].targetDate, r.items[0].createdAt], ['2027-01-20', '2026-12-10'])
  }
  for (const next of [settleGoal(s0, g.id, 'done', '2026-12-12'), settleGoal(s0, g.id, 'dropped', '2026-12-12')]) assert.equal(next.items[0].targetDate, '2027-01-20')
  for (const bad of ['x', 'meta.2027-02-30.2026-12-10.abcdef', 'meta.2026-12-10.2026-12-10.abcdef', '__proto__']) assert.equal(validateGoals({ items: [{ ...g, id: bad }] }).items.length, 0)
  assert.throws(() => validateGoals([]))
})

test('crear: con hábitos que existen o con un monto, y un máximo de abiertas', () => {
  const e = (x) => goalError({ title: 'A', type: 'habits', habitIds: ['h'], targetDate: '2026-12-11', ...x }, defaultGoals(), { habits: HABITS, today: '2026-12-10' })
  assert.equal(e({}), '')
  assert.equal(e({ type: 'saving', amount: 100 }), '')
  for (const x of [{ title: '  ' }, { type: undefined }, { habitIds: [] }, { habitIds: ['zz'] }, { habitIds: ['1', '2', '3', '4', '5', '6'] }, { type: 'saving' }, { type: 'saving', amount: 0 }, { type: 'saving', amount: 1.5 }]) assert.ok(e(x), JSON.stringify(x))
  assert.deepEqual(linkable([...HABITS, { id: 'o', name: 'Cita', freq: { type: 'once', date: '2026-12-20' } }]).map((h) => h.id), ['h', 'k'])
  assert.deepEqual(s0.items[0].links, [{ id: 'h', name: 'Leer' }])
  let s = defaultGoals()
  for (let i = 0; i < 30; i++) s = add(s, { title: `M${i}` })
  assert.throws(() => add(s), /30 metas/)
})

test('a tiempo: +100 una sola vez, el día límite incluido, y nunca resta', () => {
  const s = settleGoal(s0, id(s0), 'done', '2027-01-20')
  assert.deepEqual([DEC, JAN, FEB].map((p) => goalStats(s, p, '2027-03-05').earned), [0, 100, 0])
  assert.deepEqual(penalties(s, '2027-03-05'), [0, 0, 0])
  assert.deepEqual(goalScore(s, '2027-05-01'), { points: 100, met: 1, failed: 0, open: 0 })
})

test('vencida: −10 solo en el mes de su fecha límite, aunque siga pendiente o se cumpla tarde', () => {
  assert.deepEqual(penalties(s0, '2027-01-20'), [0, 0, 0]) // el día límite aún se puede cumplir
  assert.deepEqual(penalties(s0, '2027-01-21'), [0, 10, 0])
  assert.deepEqual(penalties(s0, '2027-06-05'), [0, 10, 0])
  const late = settleGoal(s0, id(s0), 'done', '2027-02-03')
  assert.deepEqual(penalties(late, '2027-06-05'), [0, 10, 0])
  assert.equal(goalStats(late, JAN, '2027-06-05').rows[0].state, 'late')
  assert.deepEqual(goalScore(late, '2027-06-05'), { points: 0, met: 0, failed: 1, open: 0 })
})

test('abandonar o eliminar no esquiva la penalización', () => {
  const gone = settleGoal(s0, id(s0), 'dropped', '2026-12-20')
  assert.deepEqual(penalties(gone, '2027-01-10'), [0, 0, 0]) // aún no vence
  assert.deepEqual(penalties(gone, '2027-03-05'), [0, 10, 0])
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

test('nota: resta con tope de 30, cumplir no la sube, y sin hábitos no hay de dónde restar', () => {
  const completions = allDone('2027-01-01', '2027-01-31')
  const pct = (goals) => closeMonth(defaultStats(), { habits: HABITS, completions, today: '2027-02-01', goals }, '2027-01', { now: 1 }).closings['2027-01'].pct
  assert.equal(pct(undefined), 100)
  assert.equal(pct(s0), 90)
  assert.equal(pct(settleGoal(s0, id(s0), 'done', '2027-01-10')), 100)
  let many = s0
  for (let i = 0; i < 5; i++) many = add(many, { title: `M${i}`, targetDate: '2027-01-05' }, '2026-12-12')
  assert.equal(pct(many), 70)
  assert.equal(monthStats([], {}, defaultStats(), '2027-01-25', [], {}, { goals: s0 }).pct, null)
  assert.equal(monthStats(HABITS, completions, defaultStats(), '2027-01-25', [], {}, { goals: s0 }).goalPenalty, 10)
})

test('un cierre guardado no cambia al cumplir después, y guarda metas, áreas flojas y consejos', () => {
  const ctx = { habits: HABITS, completions: Object.fromEntries(range('2027-01-01', '2027-01-31').map((d) => [d, ['h']])), today: '2027-02-01', goals: s0 }
  const stats = closeMonth(defaultStats(), ctx, '2027-01', { now: 1 })
  const c = stats.closings['2027-01']
  assert.equal(c.pct, 40) // 50 de hábitos − 10
  assert.deepEqual(c.goals, [{ title: 'Leer 3 libros', state: 'overdue', points: 0 }])
  assert.equal(c.advice[0].name, 'Correr')
  assert.ok(c.advice[0].steps.length)
  assert.deepEqual(validateStats(JSON.parse(JSON.stringify(stats))), stats)
  assert.equal(validateStats({ ...stats, closings: { '2027-01': { ...c, pct: 100 } } }).closings['2027-01'].pct, 40)
  assert.throws(() => closeMonth(stats, { ...ctx, goals: settleGoal(s0, id(s0), 'done', '2027-02-02'), today: '2027-02-03' }, '2027-01'), /ya está cerrado/)
})

test('cierres anteriores sin metas ni consejos: se leen igual y no se inventa nada', () => {
  const old = { month: '2026-11', start: '2026-11-01', end: '2026-11-30', pct: 50, range: 'low', done: 15, total: 30, streak: 1, best: 3, items: [{ name: 'Leer', kind: 'hábito', done: 15, total: 30 }], events: { done: 0, total: 0 }, closedAt: 5 }
  const c = validateStats({ closings: { '2026-11': old } }).closings['2026-11']
  assert.deepEqual([c.pct, 'goals' in c, 'advice' in c], [50, false, false])
})

test('día de cierre propio: cuenta en el ciclo que contiene la fecha límite', () => {
  const s = make({ targetDate: '2026-12-20' }) // con cierre el 15, el ciclo «enero» va del 16 dic al 15 ene
  assert.equal(goalStats(s, { start: '2026-11-16', end: '2026-12-15' }, '2027-01-17').penalty, 0)
  assert.equal(goalStats(s, { start: '2026-12-16', end: '2027-01-15' }, '2027-01-17').penalty, 10)
})

// ---------- Ahorro ----------

const fin = (rows) => validateFinance({ ...defaultFinance(), extras: [{ id: 'i', amount: 100000, date: '2027-01-02', description: 's' }], expenses: rows.map(([amount, date, block = 'savings', tag = ''], i) => ({ id: `e${i}`, amount, date, block, tag })) })

test('ahorro: se cumple sola con lo registrado desde que se creó, y nadie la marca a mano', () => {
  const s = saving()
  const at = (rows, today = '2027-01-10') => resolveGoals(s, fin(rows), today).items[0]
  assert.equal(at([[9999, '2026-12-15']]).state, 'open')
  assert.equal(at([[50000, '2026-12-09'], [50000, '2026-12-15', 'wants']]).state, 'open') // antes de crearla, u otro bloque
  assert.deepEqual([at([[6000, '2026-12-15'], [4000, '2027-01-08']]).state, at([[6000, '2026-12-15'], [4000, '2027-01-08']]).on], ['done', '2027-01-08'])
  assert.equal(at([[10000, '2027-01-12']]).state, 'open') // futuro
  assert.equal(at([[10000, '2027-02-02']], '2027-02-03').on, '2027-02-02') // tarde
  assert.throws(() => settleGoal(s, id(s), 'done', '2026-12-12'), /se cumple sola/)
  assert.equal(validateGoals({ items: [{ ...s.items[0], state: 'done', on: '2026-12-12' }] }).items[0].state, 'open')
  const tagged = saving({ tag: 'Viaje' })
  assert.equal(savingProgress(tagged.items[0], fin([[4000, '2026-12-15', 'savings', 'viaje'], [5000, '2026-12-15', 'savings', 'otro']]), '2027-01-10').saved, 4000)
})

test('ahorro vencido: resta de la nota de Finanzas, no de la de Hábitos', () => {
  const s = saving()
  const f = fin([[50000, '2027-01-03', 'needs'], [30000, '2027-01-04', 'wants'], [20000, '2026-12-01']])
  const goals = resolveGoals(s, f, '2027-02-01')
  const base = financeStats(f, defaultStats(), '2027-01-31', defaultGoals()).pct
  const closed = closeFinanceMonth(defaultStats(), { finance: f, today: '2027-02-01', goals }, '2027-01', { now: 1 }).financeClosings['2027-01']
  const without = closeFinanceMonth(defaultStats(), { finance: f, today: '2027-02-01' }, '2027-01', { now: 1 }).financeClosings['2027-01']
  assert.ok(base != null)
  assert.equal(closed.pct, without.pct - 10)
  assert.equal(closed.goals[0].state, 'overdue')
  assert.equal(closeMonth(defaultStats(), { habits: HABITS, completions: allDone('2027-01-01', '2027-01-31'), today: '2027-02-01', goals }, '2027-01').closings['2027-01'].pct, 100)
})

// ---------- Constancia y vínculos ----------

test('constancia: promedio de los últimos 6 cierres más 5 por meta a tiempo, hasta 20 y con 100 de máximo', () => {
  const closings = Object.fromEntries([10, 60, 60, 60, 60, 60, 60].map((pct, i) => [`2026-${String(i + 1).padStart(2, '0')}`, { pct }]))
  assert.equal(constancy(defaultStats(), defaultGoals(), '2026-12-10'), null)
  assert.deepEqual(constancy(defaultStats(), defaultGoals(), '2026-12-10', 80), { score: 80, base: 80, bonus: 0, months: 0 })
  assert.deepEqual(constancy({ closings }, defaultGoals(), '2026-12-10'), { score: 60, base: 60, bonus: 0, months: 6 })
  let g = defaultGoals()
  for (let i = 0; i < 6; i++) g = add(g, { title: `M${i}` })
  const done = { items: g.items.map((x) => ({ ...x, state: 'done', on: '2026-12-20' })) }
  assert.deepEqual(constancy({ closings }, done, '2026-12-25'), { score: 80, base: 60, bonus: 20, months: 6 })
  assert.equal(constancy({ closings: { '2026-01': { pct: 95 } } }, done, '2026-12-25').score, 100)
  assert.equal(constancy({ closings }, done, '2028-01-25').bonus, 0) // de hace más de un año
})

const ctxOf = (goals, over = {}) => ({ habits: HABITS, completions: allDone('2026-12-01', '2026-12-16'), archive: [], slips: {}, finance: defaultFinance(), today: '2026-12-20', stats: defaultStats(), goals, ...over })

test('hábito vinculado que falla: el aviso nombra el hábito, la meta y lo que cuesta', () => {
  const [a] = goalAlerts(ctxOf(s0))
  assert.deepEqual(a.misses, [{ id: 'h', name: 'Leer', times: 3 }]) // 17, 18 y 19; hoy aún está pendiente
  assert.match(a.text, /Leer.*3 veces.*Leer 3 libros.*−10 puntos en la nota de enero.*\+100/)
  assert.equal(goalAlerts(ctxOf(s0, { completions: allDone('2026-12-01', '2026-12-20') })).length, 0)
  assert.equal(goalAlerts(ctxOf(settleGoal(s0, id(s0), 'done', '2026-12-20'))).length, 0)
  assert.equal(goalAlerts(ctxOf(s0, { today: '2027-01-25' })).length, 0) // ya venció
})

test('hábito vinculado renombrado o eliminado: la meta y su fecha siguen', () => {
  const renamed = goalProgress(s0.items[0], ctxOf(s0, { habits: [{ ...HABITS[0], name: 'Lectura' }] }))
  assert.deepEqual([renamed.links[0].name, renamed.links[0].gone], ['Lectura', false])
  const gone = ctxOf(s0, { habits: [HABITS[1]] })
  assert.deepEqual([goalProgress(s0.items[0], gone).links[0].name, goalProgress(s0.items[0], gone).links[0].gone], ['Leer', true])
  assert.equal(goalAlerts(gone).length, 0)
  assert.equal(goalStats(s0, JAN, '2027-02-01').penalty, 10)
})

test('contexto de Dipas: metas activas sin montos, 5 como mucho, y el perfil cuadra', () => {
  let g = saving({ amount: 987654 })
  for (let i = 0; i < 6; i++) g = add(g, { title: `M${i}`, targetDate: `2027-02-0${i + 1}` })
  const list = activeGoals(ctxOf(g))
  assert.equal(list.length, 5)
  assert.equal(list[0].tipo, 'ahorro')
  assert.ok(!/9876|987654/.test(JSON.stringify(list)))
  assert.equal(list[1].habitos[0].fallos_7_dias, 3)
  assert.deepEqual(profile(ctxOf(g), 70), { points: 0, met: 0, failed: 0, open: 7, constancy: { score: 70, base: 70, bonus: 0, months: 0 } })
})

// ---------- Unión ----------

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
