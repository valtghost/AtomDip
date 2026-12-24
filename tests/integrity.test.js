// Integridad temporal: solo se marca hoy; lo pasado no cambia al marcar, editar, eliminar ni desde Dipas.
import test from 'node:test'
import assert from 'node:assert/strict'
import { addDays, dayState, fromKey, isToday, toKey } from '../src/lib/dates.js'
import { scheduledOn } from '../src/lib/timeline.js'
import { applyDelete, applySave, applyToggle, buildBackup, validateData } from '../src/lib/useStore.js'
import { closeMonth, defaultStats, monthStats, periodStats, streaks } from '../src/lib/stats.js'
import { advice } from '../src/lib/advice.js'
import { baseOf, buildDoc, changedSections, checkedRow, isEmptyDoc, parseRow, toRow } from '../src/lib/cloud/document.js'
import { getSchedule, moveOps, proposalOps, renameOps } from '../src/lib/dipas/tools.js'
import { amendProposal } from '../src/lib/dipas/local/amend.js'
import { parseMark } from '../src/lib/dipas/local/mark.js'
import { buildSystemPrompt } from '../src/lib/dipas/prompt.js'
import { chat, daily, habit, once, runner, TODAY, weekly } from './helpers.js'

const YESTERDAY = '2026-12-20'
const TOMORROW = '2026-12-22'
const folder = { ...habit('F', 'Brazo', daily), items: [{ id: 'a', name: 'Curl' }, { id: 'b', name: 'Fondos' }] }
const base = () => validateData({ habits: [habit('L', 'Leer', daily, '10 páginas'), folder, habit('E', 'Dentista', once(YESTERDAY))], completions: { '2026-12-19': ['L', 'a', 'b', 'F'], [YESTERDAY]: ['L', 'a'], [TODAY]: ['a'] } })
const freeze = (x) => { if (x && typeof x === 'object') { Object.values(x).forEach(freeze); Object.freeze(x) } return x }
// Lo que se ve de un día: actividades, subtareas y qué quedó hecho.
const seen = (s, k) => scheduledOn(s.habits, s.archive || [], fromKey(k), TODAY).map((h) => {
  const has = (id) => (s.completions[k] || []).includes(id)
  return [h.name, h.goal, has(h.id), ...(h.items || []).map((i) => [i.name, has(i.id)])]
}).sort((x, y) => (x[0] < y[0] ? -1 : 1)) // lo eliminado sale al final de la lista
const PAST_DAYS = Array.from({ length: 60 }, (_, i) => toKey(addDays(fromKey(TODAY), -1 - i)))
const past = (s) => JSON.stringify(PAST_DAYS.map((k) => seen(s, k)))
const DEC = { start: '2026-12-01', end: '2026-12-20' }
const grade = (s) => { const p = periodStats(s.habits, s.completions, DEC, TODAY, s.archive); return [p.done, p.total, p.pct] }
const run = (s) => streaks(s.habits, s.completions, YESTERDAY, TODAY, s.archive)

// ---------- Marcar ----------

test('isToday usa la fecha local y cambia justo a medianoche', () => {
  assert.equal(isToday('2026-12-21', new Date(2026, 11, 21, 23, 59, 59)), true)
  assert.equal(isToday('2026-12-21', new Date(2026, 11, 22, 0, 0, 0)), false)
  assert.equal(isToday('2026-12-21', new Date(2026, 11, 21, 0, 0, 0)), true)
  for (const k of ['', null, undefined, '2026-12-1']) assert.equal(isToday(k), false)
  assert.deepEqual([YESTERDAY, TODAY, TOMORROW].map((k) => dayState(k, TODAY)), ['past', 'today', 'future'])
})

test('hoy se marca y desmarca con normalidad: hábito, subtarea y carpeta', () => {
  const s = freeze(base())
  const on = applyToggle(s, 'L', TODAY, TODAY)
  assert.ok(on.completions[TODAY].includes('L'))
  assert.deepEqual(applyToggle(on, 'L', TODAY, TODAY).completions, s.completions)
  const full = applyToggle(s, 'b', TODAY, TODAY)
  assert.deepEqual([...full.completions[TODAY]].sort(), ['F', 'a', 'b'])
  assert.equal(applyToggle(full, 'F', TODAY, TODAY).completions[TODAY], undefined)
})

test('pasado y futuro: ni marcar ni desmarcar cambia el estado', () => {
  const s = freeze(base())
  for (const day of [YESTERDAY, '2026-12-19', '2025-01-01', TOMORROW, '2027-03-01', '', 'x']) {
    for (const id of ['L', 'F', 'a', 'b', 'E']) assert.equal(applyToggle(s, id, day, TODAY), s, `${id} ${day}`)
  }
  assert.equal(applyToggle(s, 'inventado', TODAY, TODAY), s)
  assert.equal(applyToggle(s, 'L', TODAY, TOMORROW), s) // pasó la medianoche con la vista abierta
})

// ---------- Editar y eliminar ----------

test('editar o eliminar no cambia lo que se ve, la nota ni la racha de los días pasados', () => {
  const s = freeze(base())
  const steps = {
    renombrar: (x) => applySave(x, [{ id: 'L', name: 'Leer novela' }], TODAY),
    meta: (x) => applySave(x, [{ id: 'L', goal: '30 páginas' }], TODAY),
    frecuencia: (x) => applySave(x, [{ id: 'L', freq: weekly(2) }], TODAY),
    'pasar a un solo día': (x) => applySave(x, [{ id: 'L', freq: once(TOMORROW) }], TODAY),
    'quitar subtarea': (x) => applySave(x, [{ id: 'F', items: [{ id: 'a', name: 'Curl' }] }], TODAY),
    'añadir subtarea': (x) => applySave(x, [{ id: 'F', items: [...folder.items, { name: 'Press' }] }], TODAY),
    'mover un evento': (x) => applySave(x, [{ id: 'E', freq: once(TOMORROW) }], TODAY),
    'eliminar hábito': (x) => applyDelete(x, 'L', TODAY),
    'eliminar carpeta': (x) => applyDelete(x, 'F', TODAY),
    'eliminar evento': (x) => applyDelete(x, 'E', TODAY),
  }
  const check = (x, name) => {
    const again = validateData(JSON.parse(JSON.stringify(x))) // también tras guardar y volver a leer
    assert.deepEqual(again, x, name)
    for (const y of [x, again]) {
      assert.equal(past(y), past(s), name)
      assert.deepEqual([grade(y), run(y)], [grade(s), run(s)], name)
      for (const k of ['2026-12-19', YESTERDAY]) assert.deepEqual(y.completions[k], s.completions[k], name)
    }
  }
  for (const [name, fn] of Object.entries(steps)) check(freeze(fn(s)), name)
  let all = s
  for (const [name, fn] of Object.entries(steps)) { all = freeze(fn(all)); check(all, `todo hasta ${name}`) }
  assert.deepEqual(all.habits, [])
})

test('desde hoy sí vale el cambio', () => {
  const s = freeze(base())
  const cut = applySave(s, [{ id: 'F', items: [{ id: 'a', name: 'Curl' }] }], TODAY)
  assert.deepEqual([...cut.completions[TODAY]].sort(), ['F', 'a'])
  assert.deepEqual(seen(cut, TODAY).find(([n]) => n === 'Brazo'), ['Brazo', '', true, ['Curl', true]])
  const gone = applyDelete(s, 'F', TODAY)
  assert.equal(gone.completions[TODAY], undefined)
  assert.deepEqual(seen(gone, TODAY).map(([n]) => n), ['Leer'])
  // Se crea y se borra el mismo día: no deja rastro. Color y temporizador no archivan nada.
  const fresh = applySave(s, [{ newId: 'N', name: 'Nuevo', freq: daily }], TODAY)
  assert.deepEqual(applyDelete(fresh, 'N', TODAY), s)
  const tint = applySave(s, [{ id: 'L', color: 'rose', timer: 60 }], TODAY)
  assert.equal(tint.archive, undefined)
  // Varias ediciones el mismo día: una sola versión.
  const twice = applySave(applySave(s, [{ id: 'L', name: 'X' }], TODAY), [{ id: 'L', name: 'Y' }], TODAY)
  assert.deepEqual(twice.archive.map((a) => [a.name, a.to]), [['Leer', YESTERDAY]])
  assert.equal(twice.habits[0].since, TODAY)
  // Al día siguiente, otra: cada tramo con su nombre.
  const later = applySave(twice, [{ id: 'L', name: 'Z' }], TOMORROW)
  const at = (k) => scheduledOn(later.habits, later.archive, fromKey(k), '2026-12-23').find((h) => h.id === 'L').name
  assert.deepEqual([YESTERDAY, TODAY, TOMORROW].map(at), ['Leer', 'Y', 'Z'])
  // Un evento futuro que pasa a diario no aparece en días que ya pasaron.
  const plan = applySave({ habits: [habit('P', 'Plan', once('2027-01-05'))], completions: {} }, [{ id: 'P', freq: daily }], TODAY)
  assert.deepEqual([seen(plan, YESTERDAY), seen(plan, TODAY).length], [[], 1])
})

test('no se crea ni se edita nada en un día cerrado; un evento pasado se puede reprogramar', () => {
  const s = freeze(base())
  for (const op of [{ name: 'X', freq: once(YESTERDAY) }, { id: 'E', name: 'Otro' }, { id: 'L', freq: once(YESTERDAY) }]) assert.throws(() => applySave(s, [op], TODAY), /lo pasado no se reescribe/)
  assert.equal(applySave(s, [{ id: 'E', freq: once(TODAY) }], TODAY).habits[2].freq.date, TODAY)
  assert.equal(applySave(s, [{ id: 'L', createdAt: '2020-01-01', since: '2020-01-02' }], TODAY).habits[0].createdAt, '2026-01-01')
})

test('estadísticas: lo eliminado sigue contando, marcado, y no recibe consejos', () => {
  const s = applyDelete(base(), 'L', TODAY)
  const p = periodStats(s.habits, s.completions, DEC, TODAY, s.archive)
  assert.equal(p.items.find((i) => i.name === 'Leer').gone, true)
  assert.ok(!advice(p).some((t) => t.includes('Leer')))
  const renamed = applySave(base(), [{ id: 'L', name: 'Leer novela' }], TODAY)
  const row = periodStats(renamed.habits, renamed.completions, DEC, TODAY, renamed.archive).items.filter((i) => i.id === 'L')
  assert.deepEqual(row.map((i) => [i.name, i.total]), [['Leer novela', 20]]) // una sola fila
  // Cerrar o recalcular da lo mismo aunque después se elimine todo.
  const before = closeMonth(defaultStats(), { ...base(), today: '2027-01-02' }, '2026-11', { now: 1 })
  const wiped = ['L', 'F', 'E'].reduce((x, id) => applyDelete(x, id, TODAY), base())
  const after = closeMonth(defaultStats(), { ...wiped, today: '2027-01-02' }, '2026-11', { now: 1 })
  const bare = (x) => { const { advice: _a, ...c } = x.closings['2026-11']; return c }
  assert.deepEqual(bare(after), bare(before))
  assert.deepEqual(after.closings['2026-11'].advice, []) // sin consejos para lo que ya no existe
  assert.equal(monthStats(wiped.habits, wiped.completions, defaultStats(), TODAY, wiped.archive).pct, grade(base())[2])
})

// ---------- Respaldo y nube ----------

test('respaldo y nube llevan las versiones pasadas; lo antiguo y lo dañado no rompen', () => {
  const s = applyDelete(applySave(base(), [{ id: 'F', items: [{ id: 'a', name: 'Curl' }] }], TODAY), 'L', TODAY)
  assert.deepEqual(validateData(JSON.parse(JSON.stringify(buildBackup(s)))), s)
  const doc = buildDoc({ habits: s })
  assert.deepEqual(parseRow(JSON.parse(JSON.stringify(checkedRow(doc)))).habits, s)
  const old = buildDoc({ habits: base() })
  assert.equal('archive' in toRow(old).habits, false)
  assert.deepEqual(changedSections(old, baseOf(old)), [])
  // Sin hábitos vivos pero con historial, no es un documento vacío que se pueda pisar sin preguntar.
  const wiped = ['L', 'F', 'E'].reduce((x, id) => applyDelete(x, id, TODAY), base())
  assert.equal(isEmptyDoc(buildDoc({ habits: wiped })), false)
  const odd = validateData({ ...base(), archive: [null, 3, { id: 'x' }, { ...habit('V', 'Viejo', daily), to: 'x' }, { ...habit('V', 'Viejo', daily), to: YESTERDAY }] })
  assert.deepEqual(odd.archive.map((a) => a.name), ['Viejo'])
  assert.equal(validateData({ ...base(), archive: 'roto' }).archive, undefined)
})

// ---------- Dipas ----------

test('Dipas Local: pedir marcar o corregir otro día no propone nada y responde firme', () => {
  const s = freeze(base())
  const c = () => chat(s.habits)
  for (const t of ['márcame leer de ayer', 'marca leer como hecho ayer', 'desmarca leer de ayer', 'corrige el hábito de ayer', 'corrige lo de ayer', 'olvidé marcar leer ayer', 'pon leer como completado el lunes pasado', 'ayer sí leí, márcalo', 'quita la marca de ayer en leer', 'marca curl de anteayer']) {
    const r = c().say(t)
    assert.equal(r.call, undefined, t)
    assert.match(r.text, /^El día cerrado no se reescribe; la nota y la racha se construyen hoy\./, t)
  }
  assert.match(c().say('marca leer mañana').text, /aún no llega/)
  assert.match(c().say('marca leer como hecho').text, /un toque en Hoy/)
  assert.match(c().say('marca leer el viernes').text, /Solo se marca el día en curso/)
})

test('parseMark: otras frases siguen su camino', () => {
  const day = fromKey(TODAY)
  for (const t of ['ayer gasté 20 en taxi', 'corrige el gasto de ayer', '¿qué marqué ayer?', '¿qué hice ayer?', 'marca en el calendario mañana dentista', 'mueve leer a mañana', 'elimina leer', 'hoy tengo que leer', 'corrige el nombre de leer a novela', 'agenda dentista el viernes', 'mañana completar informe']) assert.equal(parseMark(t, day, base().habits), null, t)
  assert.equal(parseMark('marca leer como hecho el 18 de diciembre', day, []), 'past')
  assert.equal(parseMark('marca leer como hecho el 30 de diciembre', fromKey('2027-01-03'), []), 'past')
  assert.equal(parseMark('marca leer como hecho por la mañana', day, []), 'today')
})

test('Dipas con IA: ninguna herramienta alcanza un día cerrado', () => {
  const hs = freeze(base()).habits
  const no = (name, input, text = '') => { const r = runner(hs, text)(name, input); assert.equal(r.isError, true, name); return r.content.error }
  assert.match(no('propose_events', { events: [{ title: 'Leer', date: TODAY }] }, 'márcame leer de ayer'), /El día cerrado no se reescribe/)
  assert.equal(runner(hs, 'ayer no marqué leer, agéndame leer para mañana')('propose_events', { events: [{ title: 'Leer más', date: TOMORROW }] }).type, 'proposal')
  for (const [name, input] of [
    ['propose_events', { events: [{ title: 'Correr', date: YESTERDAY }] }],
    ['propose_folders', { folders: [{ name: 'Pasta', date: YESTERDAY, items: ['Queso'] }] }],
    ['propose_move', { items: [{ id: 'E', date: '2026-12-19' }] }],
    ['propose_move', { items: [{ id: 'E', note: '5 pm' }] }],
    ['rename_habit', { id: 'E', new_name: 'Doctor' }],
  ]) assert.match(no(name, input), /no se reescribe/)
  assert.equal(runner(hs)('propose_move', { items: [{ id: 'E', date: TOMORROW }] }).type, 'proposal')
  assert.match(buildSystemPrompt(fromKey(TODAY)), /no tienes ninguna herramienta para marcar/)
})

test('Dipas: una tarjeta de ayer confirmada hoy no escribe en el día cerrado', () => {
  const hs = base().habits
  const card = runner(hs)('propose_events', { events: [{ title: 'Correr', date: TODAY }] }).proposal
  assert.throws(() => proposalOps(card, hs, TOMORROW), /un día cerrado no se reescribe/)
  const move = runner(hs)('propose_move', { items: [{ id: 'E', date: TODAY }] }).proposal
  assert.throws(() => moveOps(move, hs, TOMORROW), /no se reescribe/)
  const later = [habit('H', 'Cita', once(TODAY))]
  const ren = runner(later)('rename_habit', { id: 'H', new_name: 'Doctor' }).proposal
  assert.equal(renameOps(ren, later, TODAY).ops.length, 1)
  assert.throws(() => renameOps(ren, later, TOMORROW), /no se reescribe/)
  const fix = amendProposal({ ...card, id: 'p' }, 'pásalo para mañana', { today: TOMORROW, habits: hs }) // la tarjeta se puede corregir
  assert.equal(fix.items[0].date, '2026-12-23')
})

test('Dipas consulta los días pasados como fueron', () => {
  const s = applyDelete(applySave(base(), [{ id: 'F', items: [{ id: 'a', name: 'Curl' }] }], TODAY), 'L', TODAY)
  const done = (id, d) => (s.completions[toKey(d)] || []).includes(id)
  const [day] = getSchedule(s.habits, done, { from: YESTERDAY, to: YESTERDAY }, { archive: s.archive, today: TODAY }).days
  assert.deepEqual(day.items.map((i) => [i.name, i.done]), [['Brazo', false], ['Dentista', false], ['Leer', true]])
  assert.equal(day.items[0].subtasks.length, 2)
})
