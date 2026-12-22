// Temporizadores: duraciones, cuenta por hora de fin, persistencia y diálogo de Dipas.
import test from 'node:test'
import assert from 'node:assert/strict'
import { applySave, buildBackup, validateData } from '../src/lib/useStore.js'
import { fmtClock, fmtDuration, leftMs, MAX_TIMER, pauseRun, sanitizeRuns, settle, startRun } from '../src/lib/timers.js'
import { timerOps } from '../src/lib/dipas/tools.js'
import { sanitizeDipas } from '../src/lib/dipas/history.js'
import { parseDuration, parseReply } from '../src/lib/dipas/local/duration.js'
import { chat, daily, habit, once, runner, TODAY, weekly } from './helpers.js'

test('duraciones en español', () => {
  const cases = { 'una hora': 3600, 'hora y media': 5400, 'una hora y media': 5400, '45 min': 2700, '1h30': 5400, '1 h 30 min': 5400, 'media hora': 1800, '90 segundos': 90, 'dos horas y cuarto': 8100, 'tres cuartos de hora': 2700, '1,5 horas': 5400, 'cuarenta y cinco minutos': 2700, 'un minuto y medio': 90, '1:30:00': 5400 }
  for (const [t, s] of Object.entries(cases)) assert.equal(parseDuration(t)?.seconds, s, t)
  for (const t of ['en una hora', 'a las 9 h', 'de 7 a 9 horas', 'leer 20 páginas', 'dentro de 20 min']) assert.equal(parseDuration(t), null, t)
  for (const t of ['30 horas', '0 minutos']) assert.ok(parseDuration(t).error, t)
  assert.equal(parseReply('45').seconds, 2700) // respuesta a «¿cuánto tiempo?»: minutos
  assert.equal(fmtClock(5400), '1:30:00')
  assert.equal(fmtDuration(5405), '1 h 30 min 5 s')
})

const NOW = new Date(2026, 11, 21, 10).getTime()
const yes = () => true

test('la cuenta va por hora de fin: pausar, reanudar y recargar no la alteran', () => {
  const run = startRun(undefined, 600, TODAY, NOW)
  assert.equal(leftMs(run, NOW + 60_000), 540_000)
  const paused = pauseRun(run, NOW + 60_000)
  assert.equal(leftMs(paused, NOW + 999_000), 540_000)
  assert.equal(startRun(paused, 600, TODAY, NOW + 100_000).endsAt, NOW + 640_000)
  assert.deepEqual(sanitizeRuns(JSON.parse(JSON.stringify({ a: run, b: paused }))), { a: run, b: paused })
  assert.deepEqual(sanitizeRuns({ x: { status: 'running', duration: 0, day: TODAY, endsAt: 1 }, y: null, z: { status: 'paused', duration: 5, day: TODAY, left: 9e9 } }), {})
})

test('al vencer suena una vez; con la app cerrada o suspendida queda terminado sin alarma', () => {
  const runs = { a: startRun(undefined, 60, TODAY, NOW) }
  assert.equal(settle(runs, yes, NOW + 59_000).changed, false)
  const r = settle(runs, yes, NOW + 60_500)
  assert.deepEqual(r.fired, ['a'])
  assert.deepEqual(settle(r.runs, yes, NOW + 61_000).fired, [])
  for (const late of [settle(runs, yes, NOW + 70_000, { closed: true }), settle(runs, yes, NOW + 3_600_000)]) {
    assert.deepEqual(late.fired, [])
    assert.deepEqual([late.runs.a.status, late.runs.a.late, late.runs.a.endedAt], ['done', true, NOW + 60_000])
  }
  assert.deepEqual(settle(runs, yes, NOW + 26 * 3_600_000, { closed: true }).runs, {}) // de otro día
  assert.deepEqual(settle(runs, () => false, NOW + 60_500).fired, []) // se eliminó el hábito
})

test('persistencia de la duración: respaldo, valores inválidos y apagar «Tiempo»', () => {
  const data = { habits: [{ ...habit('L', 'Leer', daily), timer: 1800 }], completions: {} }
  assert.deepEqual(validateData(JSON.parse(JSON.stringify(buildBackup(data)))), data)
  for (const timer of [0, -5, 1.5, '60', MAX_TIMER + 1, null]) assert.equal('timer' in validateData({ habits: [{ ...habit('L', 'Leer', daily), timer }] }).habits[0], false)
  assert.equal(applySave(data, [{ id: 'L', name: 'Leer más' }], TODAY).habits[0].timer, 1800)
  assert.equal('timer' in applySave(data, [{ id: 'L', timer: 0 }], TODAY).habits[0], false)
})

test('«voy a leer un libro hoy»: pregunta, pide la duración y propone', () => {
  const c = chat()
  assert.match(c.say('voy a leer un libro hoy').text, /¿Quieres un temporizador/)
  assert.match(c.say('sí').text, /¿Cuánto tiempo/)
  const { call, proposal } = c.say('una hora')
  assert.equal(call.name, 'propose_timer')
  const { ops, start } = timerOps(proposal, [], TODAY)
  assert.deepEqual([ops[0].name, ops[0].freq, ops[0].timer], ['Leer un libro', once(TODAY), 3600])
  assert.deepEqual(start, { id: ops[0].newId, seconds: 3600 })
  const saved = applySave({ habits: [], completions: {} }, ops, TODAY).habits[0]
  assert.deepEqual([saved.id, saved.timer], [start.id, 3600])
})

test('con la duración ya dicha no hay preguntas', () => {
  for (const [t, s, name] of [['establece un temporizador de una hora, voy a leer', 3600, 'Leer'], ['voy a estudiar inglés hora y media', 5400, 'Estudiar inglés'], ['temporizador de 10 minutos', 600, 'Temporizador']]) {
    const [i] = chat().say(t).proposal.items
    assert.deepEqual([i.name, i.seconds], [name, s], t)
  }
  assert.match(chat().say('pon un temporizador para leer').text, /¿Cuánto tiempo/)
})

test('«no», cancelar, y responder directamente la duración', () => {
  const say = (reply, habits) => { const c = chat(habits); c.say('voy a leer un libro hoy'); return c.say(reply) }
  assert.deepEqual(say('no').call.input.events, [{ title: 'Leer un libro', date: TODAY }])
  assert.equal(say('olvídalo').call, undefined)
  assert.equal(say('45 min').proposal.items[0].seconds, 2700)
  // Con el hábito ya creado, «no» no lo duplica.
  assert.equal(say('no', [habit('L', 'Leer un libro', daily)]).call, undefined)
  // Tras recargar, o si preguntó otro motor.
  const log = [{ role: 'user', text: 'voy a leer un libro hoy' }, { role: 'assistant', text: '¿Quieres un temporizador?' }]
  assert.match(chat([], log).say('sí').text, /¿Cuánto tiempo/)
})

test('usa el hábito existente en lugar de duplicarlo', () => {
  const habits = [{ ...habit('L', 'Leer', daily), timer: 600 }]
  const { proposal } = chat(habits).say('temporizador de una hora, voy a leer un libro')
  assert.deepEqual([proposal.items[0].id, proposal.items[0].prev], ['L', 600])
  assert.deepEqual(timerOps(proposal, habits, TODAY).ops, [{ id: 'L', timer: 3600 }])
  assert.throws(() => timerOps(proposal, [], TODAY), /ya no existe/)
  // El de otros días no sirve para hoy.
  assert.equal(chat([habit('L', 'Leer', weekly(3))]).say('temporizador de una hora para leer').proposal.items[0].id, '')
})

test('no pregunta por temporizador en lo que no es una actividad de hoy', () => {
  for (const t of ['voy a pagar 50 soles hoy', 'voy a comprar un libro', 'voy a leer mañana', 'voy a leer a las 5', 'voy a estudiar los lunes', 'voy a leer y estudiar hoy', 'voy a cobrar mi sueldo el lunes', 'voy a devolver 135 el 22 de enero', 'no voy a leer hoy', 'hoy tengo que leer un libro', 'me han prestado 135 y los tengo que devolver el 22 de enero']) {
    assert.doesNotMatch(chat().say(t).text, /temporizador/i, t)
  }
})

test('crear un hábito con temporizador, y salvaguarda para los modelos', () => {
  assert.equal(chat().say('crea un hábito de leer con temporizador de 30 min todos los días').proposal.items[0].timer, 1800)
  const t = 'voy a leer un libro hoy'
  assert.match(runner([], t)('propose_timer', { name: 'Leer', hours: 1 }).content.error, /pregúntale/)
  assert.match(runner([], t)('propose_events', { events: [{ title: 'Leer un libro', date: TODAY }] }).content.error, /pregúntale/)
  assert.match(runner([], `${t}\nsí`, undefined, 'sí')('propose_timer', { name: 'Leer', hours: 1 }).content.error, /no dijo la duración/)
  assert.equal(runner([], `${t}\nsí\nuna hora`, undefined, 'una hora')('propose_timer', { name: 'Leer un libro', hours: 1 }).type, 'proposal')
})

test('la tarjeta de temporizador sobrevive a recargar', () => {
  const { proposal } = chat().say('temporizador de una hora para leer')
  const load = (item) => sanitizeDipas(JSON.parse(JSON.stringify({ messages: [{ id: 'm', role: 'proposal', status: 'pending', kind: 'timer', items: [item] }] }))).messages
  assert.equal(timerOps(load(proposal.items[0])[0], [], TODAY).start.seconds, 3600)
  assert.deepEqual(load({ ...proposal.items[0], seconds: 0 }), [])
})
