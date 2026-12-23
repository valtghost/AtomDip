// Hora opcional: orden, lectura de notas antiguas, historial, duraciones al temporizador y horarios desde Dipas.
import test from 'node:test'
import assert from 'node:assert/strict'
import { fmtSpan, fmtTime, nextUp, padTime, sortByTime, sortItems, splitItem, splitNote, timeline, timeOf } from '../src/lib/times.js'
import { scheduledOn } from '../src/lib/timeline.js'
import { applySave, buildBackup, validateData } from '../src/lib/useStore.js'
import { sanitizeDipas } from '../src/lib/dipas/history.js'
import { folderOps, moveOps, proposalOps } from '../src/lib/dipas/tools.js'
import { validateEvents, validateFolders, validateHabits } from '../src/lib/dipas/schemas.js'
import { amendProposal } from '../src/lib/dipas/local/amend.js'
import { chat, daily, habit, once, runner, TODAY, weekly } from './helpers.js'
import { fromKey } from '../src/lib/dates.js'

const at = (h, time) => ({ ...h, time })
const names = (l) => l.map((x) => x.name)
const folder = (id, name, freq, items, time) => ({ ...habit(id, name, freq), items, ...(time ? { time } : {}) })
const last = (habits, ...turns) => { const c = chat(habits); let r; for (const t of turns) r = c.say(t); return r }

test('orden: con hora ascendente, sin hora al final y empates estables', () => {
  const list = [habit('a', 'Leer', daily), at(habit('b', 'Tenis', daily), '15:00'), habit('c', 'Nota', daily, '9:30 · con Ana'), at(habit('d', 'Correr', daily), '06:00'), habit('e', 'Agua', daily), at(habit('f', 'Otro', daily), '15:00')]
  const want = ['Correr', 'Nota', 'Tenis', 'Otro', 'Leer', 'Agua']
  assert.deepEqual(names(sortByTime(list)), want)
  assert.deepEqual(names(scheduledOn(list, [], fromKey(TODAY), TODAY)), want)
  assert.deepEqual(names(list)[0], 'Leer', 'no muta la lista')
  // Una carpeta sin hora va donde empieza su primera subtarea; con hora propia, manda la suya.
  const f = folder('g', 'Clases', daily, [{ id: '1', name: 'Física' }, { id: '2', name: 'Cálculo', time: '08:00' }, { id: '3', name: 'Química', time: '07:00' }])
  assert.deepEqual(names(sortByTime([list[1], f, list[3]])), ['Correr', 'Clases', 'Tenis'])
  assert.deepEqual(names(sortByTime([list[1], { ...f, time: '20:00' }])), ['Tenis', 'Clases'])
  assert.deepEqual(names(sortItems(f.items)), ['Química', 'Cálculo', 'Física'])
})

test('hora: validación estricta, formato y notas antiguas', () => {
  assert.deepEqual(['9:05', '23:59', '24:00', '12:60', '3pm', '', null].map(padTime), ['09:05', '23:59', '', '', '', '', ''])
  assert.deepEqual([fmtTime('15:00'), fmtTime('15:00', '12'), fmtTime('00:05', '12')], ['15:00', '3:00 p. m.', '12:05 a. m.'])
  assert.deepEqual(splitNote('18:00–20:00'), { time: '18:00', note: 'hasta las 20:00' })
  assert.deepEqual(splitNote('Lun 18:00 · Mié 7:00'), { time: '', note: 'Lun 18:00 · Mié 7:00' })
  assert.deepEqual(splitNote('20 páginas'), { time: '', note: '20 páginas' })
  assert.deepEqual(splitItem('Cálculo 8:00-10:00'), { name: 'Cálculo (hasta las 10:00)', time: '08:00' })
  assert.deepEqual(splitItem('Press 4 a 6 repeticiones'), { name: 'Press 4 a 6 repeticiones', time: '' })
})

test('línea de tiempo: lo que falta, lo pasado y el siguiente', () => {
  const now = new Date(2026, 11, 21, 14, 20)
  const list = [at(habit('a', 'Tenis', daily), '15:00'), at(habit('b', 'Correr', daily), '06:00'), folder('c', 'ISIL', daily, [{ id: 'x', name: 'Física', time: '18:30' }]), habit('d', 'Leer', daily)]
  const rows = timeline(list, () => false, now)
  assert.deepEqual(rows.map((r) => [r.name, r.left, r.past]), [['Correr', -500, true], ['Tenis', 40, false], ['Física', 250, false]])
  assert.equal(nextUp(rows).name, 'Tenis')
  assert.equal(nextUp(timeline(list, (id) => id === 'a', now)).name, 'Física')
  assert.equal(nextUp(timeline(list, () => true, now)), null)
  assert.deepEqual([fmtSpan(95), fmtSpan(60), fmtSpan(0)], ['1 h 35 min', '1 h', '0 min'])
})

test('historial: cambiar la hora no reescribe los días pasados; el respaldo la conserva', () => {
  const old = at({ ...habit('a', 'Tenis', daily), since: '2026-01-01' }, '15:00')
  const next = applySave({ habits: [old], completions: {}, archive: [], slips: {} }, [{ id: 'a', time: '18:00' }], TODAY)
  assert.equal(next.habits[0].time, '18:00')
  assert.equal(timeOf(scheduledOn(next.habits, next.archive, fromKey('2026-12-20'), TODAY)[0]), '15:00')
  assert.equal(timeOf(scheduledOn(next.habits, next.archive, fromKey(TODAY), TODAY)[0]), '18:00')
  const f = folder('f', 'F', daily, [{ id: '1', name: 'A', time: '8:00' }])
  const saved = buildBackup({ ...next, habits: [...next.habits, f, { ...old, id: 'z', time: '25:00' }] })
  const back = validateData(typeof saved === 'string' ? JSON.parse(saved) : saved)
  assert.deepEqual([back.habits[0].time, back.archive[0].time, back.habits[1].items[0].time, back.habits[2].time], ['18:00', '15:00', '08:00', undefined])
})

test('duraciones: van al temporizador, sin rastro en nombre ni nota', () => {
  for (const [text, name, seconds] of [['voy a meditar 15 minutos', 'Meditar', 900], ['meditar 15 minutos', 'Meditar', 900], ['quiero leer media hora', 'Leer', 1800]]) {
    const { proposal } = last([], text)
    assert.deepEqual([proposal.kind, proposal.items[0].name, proposal.items[0].seconds], ['timer', name, seconds], text)
  }
  // El hábito que ya existe se usa, y la tarjeta enseña lo que tenía.
  const own = last([{ ...habit('m', 'Meditar', daily), timer: 600 }], 'voy a meditar 15 minutos').proposal.items[0]
  assert.deepEqual([own.id, own.prev, own.seconds], ['m', 600, 900])
  // Con hora: evento de hoy con su temporizador.
  const ev = last([], 'voy a meditar 15 minutos a las 7 de la noche').proposal.items[0]
  assert.deepEqual([ev.title, ev.date, ev.time, ev.timer, ev.note], ['Meditar', TODAY, '19:00', 900, ''])
  const h = last([], 'crea un hábito de meditar 15 minutos todos los días').proposal
  assert.deepEqual([h.items[0].name, h.items[0].timer, h.items[0].goal], ['Meditar', 900, ''])
  assert.deepEqual(proposalOps(h, [], TODAY).ops.map((o) => [o.name, o.goal, o.timer]), [['Meditar', '', 900]])
})

test('duraciones: lo que no lo es se queda, y la nota solo pierde la duración', () => {
  const one = (e) => validateEvents({ events: [{ date: TODAY, ...e }] }, TODAY).value[0]
  assert.deepEqual(one({ title: 'Meditar', note: '15 minutos · en el parque' }), { title: 'Meditar', date: TODAY, note: 'en el parque', color: 'amber', timer: 900 })
  assert.equal(one({ title: 'Reunión de 2 horas' }).title, 'Reunión')
  for (const title of ['Llamar 15 minutos antes de la cena', 'Correr 5 km', 'Dormir 8 horas', 'Plancha 3 series de 30 segundos']) {
    const e = one({ title })
    assert.deepEqual([e.title, e.timer], [title, undefined])
  }
  assert.equal(one({ title: 'Leer', note: '20 minutos', timer_minutes: 30 }).note, '20 minutos', 'si no coinciden, no se borra nada')
  const kept = runner([], 'crea el evento «Reto 30 minutos» hoy')('propose_events', { events: [{ title: 'Reto 30 minutos', date: TODAY }] }).proposal
  assert.equal(kept.items[0].title, 'Reto 30 minutos')
})

test('hábito recurrente con día y hora, y hora ambigua', () => {
  const p = last([], 'tengo tenis los lunes a las 3pm').proposal
  assert.deepEqual(proposalOps(p, [], TODAY).ops, [{ name: 'Tenis', goal: '', color: p.items[0].color, freq: weekly(0), time: '15:00' }])
  assert.equal(p.items[0].assumed, undefined)
  const guess = last([], 'tengo tenis los lunes a las 3').proposal.items[0]
  assert.deepEqual([guess.time, guess.assumed], ['15:00', true])
  const two = last([], 'tenis los lunes a las 3pm y los miércoles a las 5pm').proposal
  assert.deepEqual(two.items.map((i) => [i.freq.days, i.time]), [[[0], '15:00'], [[2], '17:00']])
  const range = last([], 'tengo gimnasio los martes de 8am a 10am').proposal.items[0]
  assert.deepEqual([range.time, range.goal], ['08:00', 'hasta las 10:00'])
  assert.equal(last([], 'clase de inglés martes y jueves al mediodía').proposal.items[0].time, '12:00')
  // Mismo nombre, otros días y otra hora: aparte. Otra hora los mismos días: se actualiza.
  const mine = [at(habit('t', 'Tenis', weekly(0)), '15:00')]
  assert.equal(last(mine, 'tengo tenis los miércoles a las 5pm').proposal.items[0].action, 'create')
  const up = last(mine, 'tengo tenis los lunes a las 6pm').proposal
  assert.deepEqual([up.items[0].action, proposalOps(up, mine, TODAY).ops[0].id, proposalOps(up, mine, TODAY).ops[0].time], ['update', 't', '18:00'])
})

test('carpeta con horario: pregunta los cursos y pone la hora de cada uno', () => {
  const c = chat([])
  const ask = c.say('crea una carpeta con mi horario de ISIL')
  assert.equal(ask.proposal, undefined)
  assert.match(ask.text, /cursos.*hora/)
  const p = c.say('Cálculo lunes y miércoles 8 a 10, Física martes 3pm').proposal
  assert.deepEqual(p.items.map((i) => [i.name, i.freq.days, i.subs.map((s) => [s.time, s.name])]), [
    ['Horario de ISIL', [0, 2], [['08:00', 'Cálculo (hasta las 10:00)']]],
    ['Horario de ISIL', [1], [['15:00', 'Física']]],
  ])
  assert.deepEqual(folderOps(p, [], TODAY).ops.map((o) => o.items.map((i) => i.time)), [['08:00'], ['15:00']])
  const c2 = chat([])
  c2.say('crea una carpeta con mi horario de ISIL')
  const [s] = c2.say('Física martes 3').proposal.items[0].subs
  assert.deepEqual([s.name, s.time, s.assumed], ['Física', '15:00', true])
  // Añadir o cambiar la hora de una subtarea que ya está conserva su id.
  const mine = [folder('f', 'ISIL', weekly(0), [{ id: 's', name: 'Cálculo' }])]
  const r = runner(mine)('propose_folders', { folders: [{ name: 'ISIL', days: [0], items: [{ name: 'Cálculo', time: '08:00' }, 'Física 10:00'] }] }).proposal
  const items = folderOps(r, mine, TODAY).ops[0].items
  assert.deepEqual(items.map((i) => [i.id, i.name, i.time]), [['s', 'Cálculo', '08:00'], [undefined, 'Física', '10:00']])
})

test('herramientas (modelos): hora estricta y elevada desde la nota; mover la cambia o la quita', () => {
  assert.equal(validateHabits({ habits: [{ name: 'X', daily: true, time: '25:00' }] }).ok, false)
  assert.equal(validateFolders({ folders: [{ name: 'X', daily: true, items: [{ name: 'A', time: 'tarde' }] }] }, TODAY).ok, false)
  const lifted = validateHabits({ habits: [{ name: 'Tenis', days: [0], goal: '15:00 · cancha 2' }] }).value[0]
  assert.deepEqual([lifted.time, lifted.goal], ['15:00', 'cancha 2'])
  const mine = [habit('d', 'Dentista', once('2026-12-24'), '10:30 · llevar DNI')]
  const p = last(mine, 'mueve el dentista a las 5pm').proposal
  assert.deepEqual(moveOps(p, mine, TODAY).ops, [{ id: 'd', freq: once('2026-12-24'), goal: 'llevar DNI', time: '17:00' }])
  const off = runner(mine)('propose_move', { items: [{ id: 'd', time: '' }] })
  assert.equal(moveOps(off.proposal, mine, TODAY).ops[0].time, '')
})

test('corregir la tarjeta pendiente cambia la hora, no la nota', () => {
  const c = chat([])
  c.say('mañana dentista a las 4')
  const fix = (text) => { const i = amendProposal(c.log.findLast((m) => m.role === 'proposal'), text, { today: TODAY, habits: [] }).items[0]; return [i.date, i.time, i.assumed, i.note] }
  assert.deepEqual(fix('pásalo a las 6pm'), ['2026-12-22', '18:00', undefined, ''])
  assert.deepEqual(fix('pásalo para el viernes'), ['2026-12-25', '16:00', true, ''])
})

test('tarjeta guardada: conserva hora, suposición y temporizador; descarta horas falsas', () => {
  const item = (o) => ({ key: 'k', title: 'Tenis', name: 'Tenis', date: TODAY, note: '', color: 'sky', include: true, ...o })
  const { messages: [m] } = sanitizeDipas({ messages: [{ id: 'm', role: 'proposal', kind: 'events', status: 'pending', ts: 1, items: [item({ time: '15:00', assumed: true, timer: 900 }), item({ key: 'j', time: '99:00' })] }] })
  assert.deepEqual([m.items[0].time, m.items[0].assumed, m.items[0].timer, m.items[1].time], ['15:00', true, 900, undefined])
})
