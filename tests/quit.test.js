// Hábitos a dejar (quit_strict) o moderar (quit_limit): registro solo hoy, puntos, rachas, límite, cierre y nube.
import test from 'node:test'
import assert from 'node:assert/strict'
import { applyDelete, applySave, applySlip, applyToggle, buildBackup, validateData } from '../src/lib/useStore.js'
import { closeMonth, defaultStats, monthStats, periodStats, validateStats } from '../src/lib/stats.js'
import { failedDays, prorated, quitsOn, quitStats } from '../src/lib/quit.js'
import { isScheduled } from '../src/lib/habits.js'
import { scheduledOn } from '../src/lib/timeline.js'
import { fromKey } from '../src/lib/dates.js'
import { advice } from '../src/lib/advice.js'
import { baseOf, buildDoc, changedSections, checkedRow, parseRow, toRow } from '../src/lib/cloud/document.js'
import { daily, habit, TODAY } from './helpers.js'

const YESTERDAY = '2026-12-20'
const DEC = { month: '2026-12', start: '2026-12-01', end: '2026-12-31' }
const NOV = { month: '2026-11', start: '2026-11-01', end: '2026-11-30' }
const smoke = (extra = {}) => ({ ...habit('S', 'Fumar', daily), habitKind: 'quit_strict', ...extra })
const drink = (extra = {}) => ({ ...habit('D', 'Alcohol', daily), habitKind: 'quit_limit', monthlyLimit: 4, maxMonthlyLimit: 8, ...extra })
const state = (habits, slips = {}, completions = {}, archive) => validateData({ habits, completions, slips, archive })
const month = (s, p = DEC, today = TODAY) => periodStats(s.habits, s.completions, p, today, s.archive, s.slips)
const freeze = (x) => { if (x && typeof x === 'object') { Object.values(x).forEach(freeze); Object.freeze(x) } return x }
const every = (id, from, to) => Object.fromEntries(Array.from({ length: 31 }, (_, i) => `2026-12-${String(i + 1).padStart(2, '0')}`).filter((k) => k >= from && k <= to).map((k) => [k, [id]]))

test('recaída: se anota y se deshace hoy, una por día', () => {
  const s = freeze(state([smoke()]))
  const on = applySlip(s, 'S', TODAY, TODAY, 1)
  assert.deepEqual(on.slips, { [TODAY]: { S: 1 } })
  assert.equal(applySlip(on, 'S', TODAY, TODAY, 1), on)
  assert.equal(applySlip(on, 'S', TODAY, TODAY, -1).slips, undefined)
  assert.equal(applySlip(s, 'S', TODAY, TODAY, -1), s)
})

test('ocurrencias: contador reversible hoy', () => {
  let s = state([drink()])
  for (let i = 0; i < 3; i++) s = applySlip(s, 'D', TODAY, TODAY, 1)
  assert.equal(s.slips[TODAY].D, 3)
  assert.equal(applySlip(s, 'D', TODAY, TODAY, -1).slips[TODAY].D, 2)
})

test('pasado y futuro: ni anotar ni deshacer cambia nada', () => {
  const s = freeze(state([smoke(), drink(), habit('L', 'Leer', daily)], { [YESTERDAY]: { S: 1, D: 2 } }))
  for (const day of [YESTERDAY, '2026-12-01', '2026-12-22', '', 'x']) for (const id of ['S', 'D']) for (const d of [1, -1]) assert.equal(applySlip(s, id, day, TODAY, d), s, `${id} ${day} ${d}`)
  assert.equal(applySlip(s, 'L', TODAY, TODAY, 1), s) // uno por construir no tiene recaídas
  assert.equal(applySlip(s, 'nadie', TODAY, TODAY, 1), s)
  assert.equal(applySlip(s, 'S', TODAY, TODAY, 5), s)
  assert.equal(applyToggle(s, 'S', TODAY, TODAY), s) // y uno a dejar no se «completa»
})

test('no aparecen como algo por cumplir', () => {
  const s = state([smoke(), habit('L', 'Leer', daily)])
  assert.equal(isScheduled(s.habits[0], fromKey(TODAY)), false)
  assert.deepEqual(scheduledOn(s.habits, [], fromKey(YESTERDAY), TODAY).map((h) => h.id), ['L'])
  assert.deepEqual(quitsOn(s.habits, [], {}, YESTERDAY, TODAY).map((x) => x.h.id), ['S'])
})

test('quit_strict: cada día con recaída resta 10, reinicia su racha y rompe la general', () => {
  const base = state([habit('L', 'Leer', daily), smoke()], {}, every('L', '2026-12-01', YESTERDAY))
  assert.equal(month(base).pct, 100)
  assert.equal(month(base).quits[0].streak, 354) // del 1 de enero al 20 de diciembre
  const s = { ...base, slips: { '2026-12-10': { S: 1 }, '2026-12-15': { S: 1 } } }
  const m = month(s)
  assert.deepEqual([m.pct, m.penalty, m.done, m.total], [80, 20, 20, 20])
  assert.deepEqual([m.quits[0].used, m.quits[0].days, m.quits[0].clean, m.quits[0].streak], [2, 20, 18, 5])
  assert.equal(monthStats(s.habits, s.completions, defaultStats(), TODAY, [], s.slips).streak, 5)
  assert.equal(monthStats(base.habits, base.completions, defaultStats(), TODAY, [], {}).streak, 20)
  const today = applySlip(s, 'S', TODAY, TODAY, 1)
  assert.equal(month(today).quits[0].streak, 0)
  assert.equal(month(today).pct, 70)
  assert.equal(monthStats(today.habits, today.completions, defaultStats(), TODAY, [], today.slips).streak, 0)
})

test('tope de 50 puntos por hábito y nunca menos de 0', () => {
  const slips = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`2026-12-${String(i + 1).padStart(2, '0')}`, { S: 1, D: 9 }]))
  const s = state([smoke(), drink()], slips)
  assert.deepEqual(month(s).quits.map((q) => q.penalty), [50, 50])
  assert.equal(month(s).pct, 0)
})

test('quit_limit: dentro del límite no resta; cada ocurrencia de más, 5', () => {
  const at = (n) => month(state([drink()], { '2026-12-05': { D: 3 }, '2026-12-12': { D: n } }))
  assert.deepEqual([at(1).pct, at(1).quits[0].used, at(1).quits[0].over], [100, 4, 0])
  assert.deepEqual([at(3).pct, at(3).quits[0].over, at(3).penalty], [90, 2, 10])
  const s = state([drink()], { '2026-12-05': { D: 3 }, '2026-12-12': { D: 1 }, '2026-12-13': { D: 1 } })
  assert.deepEqual(failedDays(s.habits, s.slips, () => DEC, TODAY), ['2026-12-13']) // solo la que pasa del límite
  assert.equal(month(state([drink({ monthlyLimit: 0 })], { '2026-12-05': { D: 1 } })).pct, 95)
})

test('los hábitos a dejar no inflan la nota ni alargan la racha general', () => {
  const done = every('L', '2026-12-01', '2026-12-10') // 10 de 20
  const alone = month(state([habit('L', 'Leer', daily)], {}, done)).pct
  assert.equal(alone, 50)
  assert.equal(month(state([habit('L', 'Leer', daily), smoke(), drink()], {}, done)).pct, 50)
  const only = state([smoke()])
  assert.equal(month(only).pct, 100)
  assert.equal(monthStats(only.habits, {}, defaultStats(), TODAY, [], {}).streak, 0)
})

test('creado hoy: sin nota hasta que termine el día, salvo que haya un registro', () => {
  const s = state([smoke({ createdAt: TODAY })])
  assert.equal(month(s).pct, null)
  assert.equal(month(applySlip(s, 'S', TODAY, TODAY, 1)).pct, 90)
})

test('nada cuenta antes de crearse y el límite se prorratea hacia arriba', () => {
  assert.equal(prorated(4, '2026-12-01', DEC), 4)
  assert.equal(prorated(4, '2026-12-17', DEC), 2) // 15 de 31 días
  assert.equal(prorated(4, '2026-12-31', DEC), 1)
  assert.equal(prorated(0, '2026-12-17', DEC), 0)
  const q = month(state([drink({ createdAt: '2026-12-17' })], { '2026-12-18': { D: 3 } })).quits[0]
  assert.deepEqual([q.limit, q.over, q.days], [2, 1, 4])
})

test('subir el límite a mitad de ciclo no tapa el exceso ni cambia meses pasados; vale desde el siguiente', () => {
  const s = state([drink()], { '2026-11-10': { D: 6 }, '2026-12-05': { D: 6 } })
  const before = [month(s, NOV).pct, month(s).pct]
  assert.deepEqual(before, [90, 90])
  const up = applySave(s, [{ id: 'D', monthlyLimit: 8 }], TODAY)
  assert.equal(up.habits[0].monthlyLimit, 8)
  assert.deepEqual([month(up, NOV).pct, month(up).pct], before)
  assert.equal(month(up).quits[0].next, 8)
  const JAN = { month: '2027-01', start: '2027-01-01', end: '2027-01-31' }
  assert.equal(month(up, JAN, '2027-01-10').quits[0].limit, 8)
  // El primer día del ciclo sí vale ya.
  const first = applySave(state([drink()]), [{ id: 'D', monthlyLimit: 2 }], '2026-12-01')
  assert.equal(month(first).quits[0].limit, 2)
})

test('maxMonthlyLimit: el límite nunca lo pasa y subirlo no sirve ese mismo día', () => {
  const s = state([drink()])
  assert.throws(() => applySave(s, [{ id: 'D', monthlyLimit: 9 }], TODAY), /no puede pasar de tu tope/)
  assert.throws(() => applySave(s, [{ id: 'D', monthlyLimit: 9, maxMonthlyLimit: 12 }], TODAY), /desde mañana/)
  const raised = applySave(s, [{ id: 'D', maxMonthlyLimit: 12 }], TODAY)
  assert.throws(() => applySave(raised, [{ id: 'D', monthlyLimit: 9 }], TODAY), /desde mañana/) // tampoco en dos pasos
  assert.equal(applySave(raised, [{ id: 'D', monthlyLimit: 9 }], '2026-12-22').habits[0].monthlyLimit, 9)
  for (const bad of [{ monthlyLimit: -1 }, { monthlyLimit: 1.5 }, { maxMonthlyLimit: 0 }, { maxMonthlyLimit: 61 }]) assert.throws(() => applySave(s, [{ name: 'X', freq: daily, habitKind: 'quit_limit', ...bad }], TODAY))
  const made = applySave(s, [{ name: 'Gaseosa', freq: daily, habitKind: 'quit_limit' }], TODAY).habits[1]
  assert.deepEqual([made.monthlyLimit, made.maxMonthlyLimit], [4, 8])
})

test('un hábito por construir no pasa a ser uno a dejar, ni al revés', () => {
  const s = state([habit('L', 'Leer', daily), smoke()])
  assert.throws(() => applySave(s, [{ id: 'L', habitKind: 'quit_strict' }], TODAY), /crea otro/)
  assert.throws(() => applySave(s, [{ id: 'S', habitKind: undefined }], TODAY), /crea otro/)
})

test('eliminar conserva lo pasado y quita lo de hoy', () => {
  const s = applySlip(state([smoke()], { [YESTERDAY]: { S: 1 } }), 'S', TODAY, TODAY, 1)
  const gone = applyDelete(s, 'S', TODAY)
  assert.deepEqual(gone.slips, { [YESTERDAY]: { S: 1 } })
  const q = quitStats(gone.habits, gone.slips, DEC, TODAY, gone.archive)[0]
  assert.deepEqual([q.gone, q.used, q.penalty], [true, 1, 10])
  assert.equal(quitsOn(gone.habits, gone.archive, gone.slips, YESTERDAY, TODAY)[0].n, 1)
})

test('cargar e importar: descarta lo que no vale y los datos antiguos quedan igual', () => {
  const s = state([drink({ monthlyLimit: 20, maxMonthlyLimit: 10 }), habit('L', 'Leer', daily), { ...smoke(), items: [{ id: 'x', name: 'x' }], timer: 60, freq: { type: 'weekly', days: [1] } }],
    { [YESTERDAY]: { D: 2, L: 1, nadie: 3, S: -1 }, '2026-02-30': { D: 1 }, '2026-12-19': { D: 1.5 }, '2026-12-18': { D: 999 } })
  assert.equal(s.habits[0].monthlyLimit, 10)
  assert.deepEqual([s.habits[2].freq, s.habits[2].items, s.habits[2].timer], [daily, undefined, undefined])
  assert.deepEqual(s.slips, { '2026-12-18': { D: 50 }, [YESTERDAY]: { D: 2 } })
  const old = { habits: [habit('L', 'Leer', daily)], completions: { [YESTERDAY]: ['L'] } }
  assert.deepEqual(validateData(old), old)
  assert.equal(validateData({ habits: [{ ...habit('L', 'Leer', daily), habitKind: 'otra' }] }).habits[0].habitKind, undefined)
  assert.deepEqual(validateData(JSON.parse(JSON.stringify(buildBackup(s)))), s)
})

test('nube: los registros viajan, pasan la lista blanca y cuentan como cambio', () => {
  const s = state([smoke()], { [YESTERDAY]: { S: 1 } })
  const doc = buildDoc({ habits: s })
  assert.deepEqual(parseRow(JSON.parse(JSON.stringify(checkedRow(doc)))).habits.slips, s.slips)
  assert.deepEqual(changedSections(buildDoc({ habits: applySlip(s, 'S', TODAY, TODAY, 1) }), baseOf(doc)), ['habits'])
  assert.equal(toRow(buildDoc({ habits: state([habit('L', 'Leer', daily)]) })).habits.slips, undefined)
})

test('cierre: guarda los puntos, no cambia después y no se puede falsear', () => {
  const s = { ...state([drink()], { '2026-11-10': { D: 6 } }), today: TODAY }
  const closed = closeMonth(defaultStats(), s, '2026-11', { now: 1 })
  const c = closed.closings['2026-11']
  assert.equal(c.pct, 90)
  assert.deepEqual(c.quits, [{ name: 'Alcohol', kind: 'quit_limit', used: 6, limit: 4, days: 30, penalty: 10 }])
  assert.deepEqual(validateStats(JSON.parse(JSON.stringify(closed))), closed)
  assert.equal(validateStats({ ...closed, closings: { '2026-11': { ...c, pct: 100, quits: [{ ...c.quits[0], penalty: 0 }] } } }).closings['2026-11'].pct, 90)
  assert.deepEqual(applySave(s, [{ id: 'D', monthlyLimit: 8 }], TODAY).slips, s.slips)
})

test('las frases nombran lo que falló', () => {
  const s = state([habit('L', 'Leer', daily), habit('M', 'Meditar', daily), smoke()], { '2026-12-10': { S: 1 } })
  const text = advice(month(s)).join(' ')
  for (const n of ['«Fumar»', '«Leer»', '«Meditar»']) assert.ok(text.includes(n), n)
})
