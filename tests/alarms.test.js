// Alarmas: cuándo toca cada una, sin sonar dos veces ni callar lo perdido; hábitos, zonas, posponer, calendario y quién suena.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { activeAlarms, canSnooze, cleanRun, GRACE, LIMIT, LOOK_BACK, nextCheck, nextRing, onceDate, RING_MAX, ringsOf, RUN_KEY, settle, snoozeRing, stopRing } from '../src/sleep/alarms.js'
import { defaultSleep, habitAlarm, linkHabit, patchAlarm, removeAlarm, saveAlarm, unlinkHabits } from '../src/sleep/sleep.js'
import { calendarFile } from '../src/sleep/ics.js'
import { toneSamples } from '../src/audio/tones.js'
import { createLocal } from '../src/lib/cloud/local.js'
import { instantOf } from '../src/sleep/zone.js'
import { habit, once, weekly } from './helpers.js'

const LIMA = 'America/Lima'
const MIN = 60000
const T = '2026-12-21' // lunes
const at = (time, key = T, zone = LIMA) => instantOf(key, time, zone)
const wake = (x = {}) => ({ id: 'w', kind: 'wake', label: '', time: '07:00', days: [0, 1, 2, 3, 4], tone: 'bells', snooze: 10, on: true, at: 1, ...x })
const list = (...a) => activeAlarms(a, [])
const from = (time) => ({ checked: at(time), done: {}, rings: {} })
const status = (run) => Object.values(run.rings).map((r) => r.status)

test('suena una vez a su hora, y no se repite aunque se mire de nuevo', () => {
  const l = list(wake())
  assert.deepEqual(settle(from('06:00'), l, at('06:59'), LIMA).started, [])
  const r = settle(from('06:00'), l, at('07:00') + 50, LIMA, 'tab')
  assert.deepEqual([r.started, r.run.rings[r.started[0]].by], [['w|2026-12-21|07:00'], 'tab'])
  assert.deepEqual(settle(r.run, l, at('07:01'), LIMA).started, [])
  const off = stopRing(r.run, r.started[0])
  assert.deepEqual([off.rings, settle(off, l, at('07:01'), LIMA).started], [{}, []])
  assert.equal(settle(off, l, at('07:00', '2026-12-22'), LIMA).started.length, 1) // mañana sí
  assert.deepEqual(settle({ ...off, checked: at('06:00', '2026-12-26') }, l, at('07:00', '2026-12-26'), LIMA).started, []) // sábado no
})

test('dos pestañas: con lo guardado en común, solo una la empieza', () => {
  const l = list(wake())
  const a = settle(from('06:00'), l, at('07:00'), LIMA, 'a')
  const b = settle(cleanRun(JSON.parse(JSON.stringify(a.run))), l, at('07:00') + 300, LIMA, 'b')
  assert.deepEqual([a.started.length, b.started.length, ringsOf(b.run, 'ringing')[0].by], [1, 0, 'a'])
})

test('perdida: si la app estaba cerrada se dice al volver; muy vieja, se calla; recién pasada, aún suena', () => {
  const l = list(wake())
  assert.equal(settle(from('06:00'), l, at('07:00') + GRACE, LIMA).started.length, 1)
  const late = settle(from('06:00'), l, at('09:00'), LIMA)
  assert.deepEqual([late.started, status(late.run)], [[], ['missed']])
  assert.deepEqual(status(settle(late.run, l, at('10:00'), LIMA).run), ['missed']) // una sola vez, hasta cerrarla
  assert.deepEqual(status(settle(from('06:00'), l, at('07:00') + LOOK_BACK + MIN, LIMA).run), [])
  assert.deepEqual(status(settle(cleanRun(null), l, at('09:00'), LIMA).run), []) // primera vez en este navegador
})

test('nadie la apaga: calla sola y queda como perdida', () => {
  const l = list(wake())
  const r = settle(from('06:00'), l, at('07:00'), LIMA)
  assert.deepEqual(status(settle(r.run, l, at('07:00') + RING_MAX - 1, LIMA).run), ['ringing'])
  assert.deepEqual(status(settle(r.run, l, at('07:00') + RING_MAX, LIMA).run), ['missed'])
})

test('posponer: vuelve a los minutos elegidos, tres veces como mucho', () => {
  const l = list(wake())
  let { run, started: [k] } = settle(from('06:00'), l, at('07:00'), LIMA)
  let now = at('07:00')
  for (let i = 0; i < 3; i++) {
    run = snoozeRing(run, k, now)
    assert.deepEqual(status(run), ['snoozed'])
    assert.deepEqual(settle(run, l, now + 9 * MIN, LIMA).started, [])
    now += 10 * MIN
    const r = settle(run, l, now, LIMA)
    assert.deepEqual(r.started, [k])
    run = r.run
  }
  assert.equal(canSnooze(run.rings[k]), false)
  assert.deepEqual(snoozeRing(run, k, now), run)
  const closed = settle(snoozeRing(settle(from('06:00'), l, at('07:00'), LIMA).run, k, at('07:00')), l, at('08:00'), LIMA) // se cerró la app
  assert.deepEqual([closed.started, status(closed.run)], [[], ['missed']])
  assert.equal(canSnooze({ snooze: 0, n: 0 }), false)
})

test('crear, cambiar o encender una alarma no la hace sonar por una hora que ya pasó; apagarla o borrarla la calla', () => {
  assert.deepEqual(settle(from('06:00'), list(wake({ at: at('07:01') })), at('07:01') + 5, LIMA).started, [])
  const r = settle(from('06:00'), list(wake()), at('07:00'), LIMA)
  assert.deepEqual(settle(r.run, [], at('07:01'), LIMA).run.rings, {})
  assert.deepEqual(activeAlarms([wake({ on: false })], []), [])
})

test('cambiar de zona recalcula la hora real sin repetir la de hoy', () => {
  const l = list(wake())
  assert.equal(nextRing(l[0], at('06:00'), LIMA).at, Date.UTC(2026, 11, 21, 12))
  assert.equal(nextRing(l[0], at('06:00'), 'Europe/Madrid').key, '2026-12-22') // allí ya son las 12
  const rang = stopRing(settle(from('06:00'), l, at('07:00'), LIMA).run, 'w|2026-12-21|07:00')
  assert.deepEqual(settle(rang, l, at('07:00', T, 'America/Los_Angeles'), 'America/Los_Angeles').started, []) // viaje al oeste: vuelven a ser las 7
  assert.equal(nextRing(l[0], at('07:30'), 'America/Los_Angeles', rang.done).key, '2026-12-22')
})

test('reloj atrasado o adelantado: ni repite ni se queda muda', () => {
  const l = list(wake())
  const rang = stopRing(settle(from('06:00'), l, at('07:00'), LIMA).run, 'w|2026-12-21|07:00')
  assert.deepEqual(settle(settle(rang, l, at('06:50'), LIMA).run, l, at('07:00'), LIMA).started, [])
  const ahead = { checked: at('07:00', '2027-06-01'), done: {}, rings: {} } // el reloj estuvo meses adelantado
  assert.equal(settle(settle(ahead, l, at('06:50'), LIMA).run, l, at('07:00'), LIMA).started.length, 1)
})

test('horario de verano: una hora que no existe suena corrida, y la que se repite, una sola vez', () => {
  const zone = 'Europe/Madrid'
  const l = list(wake({ time: '02:30', days: [6] }))
  const run = (key, h) => ({ checked: at('00:00', key, zone), done: {}, rings: {} , h })
  assert.equal(new Date(nextRing(l[0], at('00:00', '2026-03-29', zone), zone).at).toISOString(), '2026-03-29T01:30:00.000Z')
  const first = settle(run('2026-10-25'), l, Date.UTC(2026, 9, 25, 0, 30), zone)
  assert.equal(first.started.length, 1)
  assert.deepEqual(settle(stopRing(first.run, first.started[0]), l, Date.UTC(2026, 9, 25, 1, 30), zone).started, [])
})

test('una sola vez: hoy si aún no pasó, si no mañana; después ya no toca', () => {
  assert.deepEqual([onceDate('08:00', at('07:00'), LIMA), onceDate('06:00', at('07:00'), LIMA)], [T, '2026-12-22'])
  const [a] = list(wake({ days: undefined, date: T }))
  assert.equal(nextRing(a, at('06:00'), LIMA).at, at('07:00'))
  assert.equal(nextRing(a, at('07:30'), LIMA), null)
})

test('se vuelve a mirar el reloj cada minuto como mucho, y nunca si no hay nada', () => {
  const l = list(wake())
  assert.equal(nextCheck(from('06:00'), l, at('06:00'), LIMA), at('06:01'))
  assert.equal(nextCheck(from('06:00'), l, at('07:00') - 500, LIMA), at('07:00'))
  assert.equal(nextCheck(from('06:00'), [], at('06:00'), LIMA), Infinity)
})

test('hábitos: la alarma sigue su hora, sus días y su nombre; sin hora o sin hábito no hay', () => {
  const gym = { ...habit('h', 'Gym', weekly(0, 2)), time: '18:00' }
  let s = linkHabit(defaultSleep(), 'h', true, 5)
  assert.equal(linkHabit(s, 'h', true, 9), s)
  const live = (h, x = s) => activeAlarms(x.alarms, h ? [h] : []).map((a) => [a.label, a.time, a.days || a.date])
  assert.deepEqual(live(gym), [['Gym', '18:00', [0, 2]]])
  assert.deepEqual(live({ ...gym, name: 'Correr', time: '06:30', freq: { type: 'daily' } }), [['Correr', '06:30', [0, 1, 2, 3, 4, 5, 6]]])
  assert.deepEqual(live({ ...gym, freq: once(T) }), [['Gym', '18:00', T]])
  assert.deepEqual(live({ ...habit('h', 'Gym', weekly(0)), goal: '18:00 · piernas' }), [['Gym', '18:00', [0]]]) // hora en la nota (versión antigua)
  assert.deepEqual([live({ ...gym, time: '' }), live(null), live({ ...gym, habitKind: 'quit_strict' })], [[], [], []])
  s = linkHabit(patchAlarm(s, 'habit.h', { tone: 'dawn' }, 6), 'h', false, 7)
  assert.deepEqual([habitAlarm(s, 'h').on, habitAlarm(linkHabit(s, 'h', true, 8), 'h').tone, live(gym)], [false, 'dawn', []])
  assert.deepEqual(unlinkHabits(s, ['h']).alarms, [])
  assert.equal(unlinkHabits(s, ['otro']), s)
})

test('gestor: guardar, límites y borrar', () => {
  const s = saveAlarm(defaultSleep(), { kind: 'reminder', label: '  Agua  ', time: '9:00', days: [], date: T, tone: 'nada', snooze: 7 }, 5)
  const [a] = s.alarms
  assert.deepEqual({ ...a, id: '' }, { id: '', kind: 'reminder', label: 'Agua', time: '09:00', date: T, tone: 'bells', snooze: 10, on: true, at: 5 })
  assert.equal(saveAlarm(s, { ...a, time: '10:00' }, 5).alarms[0].at, 6)
  assert.throws(() => saveAlarm(s, { kind: 'wake', time: '', days: [1] }), /hora/)
  assert.throws(() => saveAlarm(s, { kind: 'wake', time: '07:00', days: [] }), /día/)
  assert.throws(() => saveAlarm({ ...s, alarms: Array(30).fill(a) }, { kind: 'wake', time: '07:00', days: [1] }), /30/)
  assert.deepEqual(removeAlarm(s, a.id).alarms, [])
})

test('calendario: evento semanal con aviso, hora local, texto escapado y líneas de 75 octetos', () => {
  const text = calendarFile(list(wake({ label: 'Té, pan; y más '.repeat(6) }), wake({ id: 'x', days: undefined, date: '2026-12-01' })), at('08:00'), LIMA)
  assert.match(text, /^BEGIN:VCALENDAR\r\nVERSION:2\.0\r\nPRODID:/)
  assert.match(text, /DTSTART:20261222T070000\r\n/) // mañana: hoy ya pasó
  assert.match(text, /RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR\r\n/)
  assert.match(text, /BEGIN:VALARM\r\nACTION:DISPLAY\r\nTRIGGER:PT0S\r\nDESCRIPTION:T/)
  assert.ok(text.replace(/\r\n /g, '').includes('Té\\, pan\\; y más'))
  assert.equal(text.match(/BEGIN:VEVENT/g).length, 1) // la de una vez que ya pasó no va
  for (const l of text.split('\r\n')) assert.ok(Buffer.byteLength(l) <= 75, l)
  assert.equal(calendarFile([], 0, LIMA), '')
})

test('tonos: suenan, sin saturar y sin chasquido al repetirse', () => {
  for (const t of ['bells', 'dawn', 'pulse', 'beep']) {
    const s = toneSamples(t, 8000)
    const peak = s.reduce((m, x) => Math.max(m, Math.abs(x)), 0)
    assert.ok(peak > .15 && peak < 1, `${t} ${peak}`)
    assert.ok(Math.abs(s[0]) < .01 && Math.abs(s.at(-1)) < .05, t)
  }
})

test('quién suena: el reloj manda sobre el temporizador y cada uno calla solo lo suyo', async () => {
  const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, cancelScheduledValues() {}, setTargetAtTime() {} })
  const node = () => ({ gain: param(), frequency: param(), connect: (x) => x, disconnect() {}, start() {}, stop() {} })
  globalThis.AudioContext = class { state = 'running'; currentTime = 0; destination = {}; createGain() { return node() } createOscillator() { return node() } createBufferSource() { return node() } createBuffer(_c, n) { return { getChannelData: () => new Float32Array(n) } } resume() { this.state = 'running'; return Promise.resolve() } suspend() { return Promise.resolve() } }
  const { onRing, playAlarm, ringingFor, stopAlarm } = await import('../src/lib/alarm.js')
  const heard = []
  onRing((on) => heard.push(on))
  assert.equal(await playAlarm({ owner: 'clock', tone: 'dawn' }), true)
  assert.equal(await playAlarm(), true) // fin de un temporizador: no la pisa
  stopAlarm()
  assert.equal(ringingFor(), 'clock')
  stopAlarm('clock')
  assert.equal(ringingFor(), '')
  await playAlarm()
  assert.equal(ringingFor(), 'timer')
  await playAlarm({ owner: 'clock' })
  assert.equal(ringingFor(), 'clock')
  stopAlarm('clock')
  assert.deepEqual(heard, [true, false, true, false, true, false]) // los Sonidos de Enfoque bajan y vuelven
  delete globalThis.AudioContext
})

test('lo que está en curso es de este navegador y se borra al empezar de 0 o quitar los datos', () => {
  const map = new Map([[RUN_KEY, '{}']])
  const store = { get length() { return map.size }, key: (i) => [...map.keys()][i], getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: (k) => map.delete(k) }
  createLocal(store, () => {}).startOver('u')
  assert.equal(map.has(RUN_KEY), false)
  map.set(RUN_KEY, '{}')
  createLocal(store, () => {}).forget('u')
  assert.equal(map.has(RUN_KEY), false)
  assert.deepEqual(cleanRun({ checked: 'x', done: { a: -1 }, rings: { k: { status: 'otro' } } }), { checked: 0, done: {}, rings: {} })
})

test('el límite está siempre a la vista: en Alarmas, al activarla en un hábito y en el aviso de la primera', () => {
  assert.match(LIMIT, /No sustituye al despertador/)
  for (const f of ['sleep/AlarmsPanel', 'sleep/AlarmRing', 'HabitModal', 'FolderModal']) assert.match(readFileSync(new URL(`../src/components/${f}.jsx`, import.meta.url), 'utf8'), /tr\(LIMIT\)/, f)
})

test('sin conexión: el service worker guarda todo lo que Sueño carga al usarlo', () => {
  const sw = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8')
  for (const [, name] of readFileSync(new URL('../src/components/sleep/lazy.jsx', import.meta.url), 'utf8').matchAll(/import\('\.\/(\w+)\.jsx'\)/g)) assert.match(sw, new RegExp(`\\b${name}\\b`))
  assert.match(sw, /notificationclick/)
})
