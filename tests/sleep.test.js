// Sueño: zonas horarias, registro de la noche, porcentaje, textos por tramo, franja de bajón, calificación, unión y «Empezar de 0».
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { bandOf, bandText, drowsyOf, gradeOf, lightDay, pctOf, rangeOf, wakeSpread, weekOf } from '../src/sleep/insight.js'
import { bedOf, defaultSleep, goalOf, mergeSleep, nightsSince, readNight, removeNight, saveNight, setBed, setGoal, sleepStamps, validateSleep } from '../src/sleep/sleep.js'
import { instantOf, isZone, lastAt, offsetText, shiftKey, wallOf, weekdayOf, zoneOf } from '../src/sleep/zone.js'
import { countries, countryOf, zonesOf } from '../src/sleep/regions.js'
import { buildDoc, checkedRow, emptyDoc, isEmptyDoc, parseRow, toRow } from '../src/lib/cloud/document.js'
import { startOver } from '../src/lib/reset.js'
import { importProfile, mergeProfile, setRegion, validateProfile, defaultProfile } from '../src/lib/profile.js'
import { statsForCard } from '../src/lib/social/card.js'
import { toKey } from '../src/lib/dates.js'

const LIMA = 'America/Lima'
const H = 3600000
const ADULT = [7, 9]
// Noche que termina ese día en Lima
const night = (key, hours, wake = '07:00', extra = {}) => { const wakeTime = instantOf(key, wake, LIMA); return { sleepStart: wakeTime - hours * H, wakeTime, durationHours: hours, goal: 8, zone: LIMA, at: 1, ...extra } }
const T = '2026-12-21'
const week = (hours, wakes = []) => Object.fromEntries(hours.map((h, i) => [shiftKey(T, i - hours.length + 1), h && night(shiftKey(T, i - hours.length + 1), h, wakes[i])]).filter(([, n]) => n))

test('zona: del reloj al instante y al revés, también con hora que no existe o que se repite', () => {
  assert.deepEqual(wallOf(Date.UTC(2026, 11, 21, 3, 30), LIMA), { key: '2026-12-20', time: '22:30', minutes: 1350 })
  assert.equal(instantOf('2026-12-20', '22:30', LIMA), Date.UTC(2026, 11, 21, 3, 30))
  const madrid = (k, t) => new Date(instantOf(k, t, 'Europe/Madrid')).toISOString().slice(0, 16)
  assert.deepEqual([madrid('2026-03-29', '02:30'), madrid('2026-10-25', '02:30'), madrid('2026-10-25', '03:30')], ['2026-03-29T01:30', '2026-10-25T00:30', '2026-10-25T02:30'])
  assert.equal(new Date(instantOf('2026-07-01', '06:15', 'Asia/Kathmandu')).toISOString(), '2026-07-01T00:30:00.000Z')
  assert.equal(offsetText(0, LIMA), 'UTC\u22125')
  assert.equal(weekdayOf(T), 0)
  assert.ok(isZone(LIMA) && !isZone('America/Nada') && !isZone('../x') && isZone(zoneOf({ zone: 'America/Nada' })))
})

test('regiones: cada zona de la lista existe, y el país solo se deduce si es único', () => {
  const all = countries()
  assert.ok(all.length > 230 && all.every(([c, n]) => /^[A-Z]{2}$/.test(c) && n && zonesOf(c).length && zonesOf(c).every(isZone)))
  assert.deepEqual([zonesOf('PE'), countryOf(LIMA), countryOf('Asia/Kolkata'), zonesOf('??')], [[LIMA], 'PE', 'IN', []])
})

test('la noche cruza la medianoche y el cambio de hora sin perder ni inventar horas', () => {
  const now = instantOf('2026-03-29', '09:00', 'Europe/Madrid')
  const r = readNight({ from: '23:00', to: '07:00' }, now, 'Europe/Madrid')
  assert.equal((r.wakeTime - r.sleepStart) / H, 7) // se adelanta el reloj: una hora menos
  const back = readNight({ from: '23:00', to: '07:00' }, instantOf('2026-10-25', '09:00', 'Europe/Madrid'), 'Europe/Madrid')
  assert.equal((back.wakeTime - back.sleepStart) / H, 9)
  assert.equal(lastAt('10:00', now, 'Europe/Madrid'), instantOf('2026-03-28', '10:00', 'Europe/Madrid'))
  assert.deepEqual(readNight({ from: '', to: '' }, now, LIMA), { sleepStart: null, wakeTime: null })
})

test('solo se registra el despertar de hoy: ni otro día, ni el futuro, ni horas imposibles, ni la misma noche dos veces', () => {
  // En el reloj del dispositivo que ejecuta las pruebas
  const now = new Date(2026, 11, 21, 9).getTime()
  const today = toKey(new Date(now))
  const at = (h, d = 21) => new Date(2026, 11, d, h).getTime()
  const opts = { today, now, zone: LIMA }
  const s = saveNight(setGoal(defaultSleep(), 7.5, 5), today, { sleepStart: at(23, 20), wakeTime: at(7) }, opts)
  assert.deepEqual([s.nights[today].durationHours, s.nights[today].goal, pctOf(s.nights[today])], [8, 7.5, 100])
  const bad = (draft, re, key = today, base = defaultSleep()) => assert.throws(() => saveNight(base, key, draft, opts), re)
  bad({ sleepStart: at(23, 20), wakeTime: at(7) }, /solo lectura/, '2026-12-20')
  bad({ sleepStart: at(23, 19), wakeTime: at(7, 20) }, /otro día/)
  bad({ sleepStart: at(3), wakeTime: at(10) }, /aún no llega/)
  bad({ sleepStart: at(7) - 60000, wakeTime: at(7) }, /30 minutos/)
  bad({ sleepStart: at(8, 20), wakeTime: at(7) }, /18 horas/)
  bad({ sleepStart: null, wakeTime: at(7) }, /Escribe/)
  // Al viajar, la fecha salta y la noche ya está en el día anterior.
  const moved = { ...defaultSleep(), nights: { '2026-12-20': { ...night('2026-12-20', 8), sleepStart: at(23, 20), wakeTime: at(7) } } }
  bad({ sleepStart: at(23, 20), wakeTime: at(7) }, /otro día/, today, moved)
  assert.throws(() => removeNight(s, '2026-12-20', today), /solo lectura/)
  assert.deepEqual(removeNight(s, today, today).nights, {})
})

test('«Me voy a dormir» se consume al guardar y caduca', () => {
  const now = new Date(2026, 11, 21, 9).getTime()
  const s = setBed(defaultSleep(), true, now - 8 * H)
  assert.equal(bedOf(s, now), now - 8 * H)
  assert.equal(bedOf(s, now + 20 * H), 0)
  assert.equal(bedOf(setBed(s, false, now), now), 0)
  assert.equal(bedOf(saveNight(s, '2026-12-21', { sleepStart: now - 8 * H, wakeTime: now }, { today: '2026-12-21', now, zone: LIMA }), now), 0)
})

test('% de sueño: respecto al objetivo, sin pasar de 100; el objetivo por defecto sigue la edad', () => {
  assert.deepEqual([pctOf({ durationHours: 6, goal: 8 }), pctOf({ durationHours: 8, goal: 8 }), pctOf({ durationHours: 11, goal: 8 })], [75, 100, 100])
  assert.deepEqual([rangeOf(), rangeOf(30), rangeOf(18), rangeOf(17), rangeOf(13), rangeOf(12)], [[7, 9], [7, 9], [7, 9], [8, 10], [8, 10], [9, 12]])
  assert.deepEqual([goalOf(defaultSleep()), goalOf(defaultSleep(), [8, 10]), goalOf(defaultSleep(), [9, 12]), goalOf(setGoal(defaultSleep(), 6), [8, 10])], [8, 9, 10, 6])
  assert.throws(() => setGoal(defaultSleep(), 3), /de 4 a 12/)
})

test('textos por tramo: el corte es la base, no el objetivo; sin etiquetar ni diagnosticar', () => {
  const band = (h, broken) => bandOf({ durationHours: h, goal: 5, broken }, ADULT)
  assert.deepEqual([band(6.99), band(7), band(9), band(9.01), band(8, true), band(6, true)], ['short', 'ok', 'ok', 'long', 'broken', 'short'])
  assert.equal(bandOf({ durationHours: 7.5 }, rangeOf(15)), 'short')
  const all = (b) => bandText(b, ADULT).lines.join(' ')
  assert.match(all('short'), /somnolencia.*reaccionar más lento.*impulso.*fin de semana.*no compensa del todo/)
  assert.match(all('ok'), /consolidar.*atención.*autocontrol/)
  for (const b of ['long', 'broken']) assert.match(all(b), /revisa ruido/)
  for (const b of ['short', 'ok', 'long', 'broken']) assert.doesNotMatch(all(b), /insomnio|apnea|trastorno|enfermedad|depresi/i)
})

test('franja de bajón: inercia, valle de la tarde y falta de sueño; sin valle con un horario de noche', () => {
  const at = (d) => (x) => d && wallOf(x, LIMA).time
  const show = (n, debt) => { const d = drowsyOf(n, debt, ADULT); return [at(1)(d.inertia.end), d.dip && at(1)(d.dip.start), d.dip && at(1)(d.dip.end), d.level] }
  assert.deepEqual(show(night(T, 8), 0), ['07:30', '13:45', '15:45', 'low'])
  assert.deepEqual(show(night(T, 5), 2), ['08:00', '13:15', '15:45', 'mid'])
  assert.deepEqual(show(night(T, 5), 20), ['08:00', '12:45', '15:45', 'high'])
  assert.deepEqual(show(night(T, 8, '10:30'), 0), ['11:00', '15:30', '17:30', 'low'])
  assert.deepEqual(show(night(T, 8, '15:00'), 0).slice(1, 3), [null, null])
  for (let m = 240; m <= 660; m += 15) { const d = drowsyOf(night(T, 5, `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`), 30, ADULT); assert.ok(d.dip.start >= d.inertia.end && d.dip.end > d.dip.start, String(m)) }
})

test('calificación semanal: cada nivel, con sus cortes', () => {
  const grade = (hours, wakes, range = ADULT) => weekOf(week(hours, wakes), T, range).grade
  assert.equal(grade([8, 8, 8]), '')
  assert.equal(grade([8, 8, 8, 8, 8, 8, 8]), 'best')
  assert.equal(grade([8, 8, 8, 8, 8, 6.5, 6.5]), 'steady') // dos cortas
  assert.equal(grade([8, 8, 8, 8], ['06:00', '07:00', '08:00', '07:00']), 'best') // 30 min justos
  assert.equal(grade([8, 8, 8, 8], ['06:00', '08:00', '06:00', '08:00']), 'steady')
  assert.equal(grade([8, 8, 8, 8], ['05:00', '09:00', '05:00', '09:00']), 'uneven')
  assert.equal(grade([9, 9, 9, 9, 6, 6, 6]), 'uneven') // tres cortas, con promedio suficiente
  assert.equal(grade([6, 6, 6, 8, 6]), 'deficit')
  assert.equal(grade([10, 10, 6, 6, 6]), 'deficit') // la mayoría, cortas
  assert.equal(grade([7.5, 7.5, 7.5, 7.5], [], rangeOf(15)), 'deficit')
  assert.equal(gradeOf({ logged: 5, avg: 8, short: 0, broken: 2, spread: 10 }, ADULT), 'steady')
  // Las guardadas con un objetivo bajo no mejoran la calificación.
  assert.equal(weekOf(Object.fromEntries(Object.entries(week([5, 5, 5, 5])).map(([k, n]) => [k, { ...n, goal: 5 }])), T, ADULT).grade, 'deficit')
})

test('regularidad: alrededor de la medianoche y con noches en zonas distintas', () => {
  assert.equal(wakeSpread([night(T, 8, '23:50'), night(shiftKey(T, 1), 8, '00:10')]), 10)
  const tokyo = { ...night(T, 8), zone: 'Asia/Tokyo', wakeTime: instantOf(T, '07:00', 'Asia/Tokyo') }
  assert.equal(wakeSpread([night(T, 8), tokyo]), 0)
  assert.equal(wakeSpread([night(T, 8)]), null)
})

test('la semana son los últimos 7 días desde el corte de «Empezar de 0»', () => {
  const nights = week([8, 8, 8, 8, 8, 8, 8, 8])
  assert.equal(weekOf(nights, T, ADULT).logged, 7)
  const w = weekOf(nights, T, ADULT, '2026-12-19') // hay anteriores: el propio día del corte tampoco cuenta
  assert.deepEqual([w.logged, w.days.filter((d) => d.cut).length, w.grade], [2, 4, ''])
  assert.deepEqual(Object.keys(nightsSince({ '2026-12-19': 1, '2026-12-20': 1 }, '2026-12-19')), ['2026-12-19', '2026-12-20'])
})

test('bajar la exigencia: solo tras una noche corta o una semana en déficit', () => {
  assert.deepEqual(lightDay(week([6]), T, ADULT), { why: 'night', hours: 6 })
  assert.equal(lightDay(week([8]), T, ADULT), null)
  assert.equal(lightDay({}, T, ADULT), null)
  assert.deepEqual(lightDay(week([5, 5, 5, 5, 8]), T, ADULT), { why: 'week' })
  assert.equal(lightDay(week([5, 5, 5, 5, 8]), T, ADULT, T), null) // lo de antes del corte no
})

test('validar: lo que no vale se descarta, la duración sale de los instantes y otra forma lanza', () => {
  const n = night(T, 8)
  const s = validateSleep({ goal: { hours: 99, at: 1 }, bed: { start: -1, at: 0 }, alarms: [null, { id: 'a' }, { id: 'b', kind: 'wake', time: '7:05', days: [9, 2, 2, 0], at: 1, x: 1 }], nights: { [T]: { ...n, durationHours: 99, otro: 1 }, '2026-01-01': n, malo: n } })
  assert.deepEqual([s.goal, s.bed, s.nights], [null, null, { [T]: n }])
  assert.deepEqual(s.alarms, [{ id: 'b', kind: 'wake', label: '', time: '07:05', days: [0, 2], tone: 'bells', snooze: 10, on: true, at: 1 }])
  assert.deepEqual(validateSleep(JSON.parse(JSON.stringify(s))), s)
  for (const x of [[], 'x', { nights: [] }, { alarms: {} }]) assert.throws(() => validateSleep(x))
})

test('unión: en cualquier orden, gana lo último y lo borrado no vuelve', () => {
  const alarm = (id, at, on = true) => ({ id, kind: 'wake', label: '', time: '07:00', days: [0], tone: 'bells', snooze: 10, on, at })
  const base = validateSleep({ alarms: [alarm('a', 1), alarm('b', 1)], nights: { '2026-12-20': night('2026-12-20', 7) } })
  const stamps = sleepStamps(base)
  const x = validateSleep({ ...base, alarms: [alarm('a', 5, false)], nights: {} }) // borró b y la noche
  const y = validateSleep({ ...base, alarms: [alarm('a', 3), alarm('b', 1), alarm('c', 4)], goal: { hours: 7, at: 9 }, nights: { ...base.nights, [T]: night(T, 8) } })
  const out = mergeSleep(x, y, stamps)
  assert.deepEqual(out, mergeSleep(y, x, stamps))
  assert.deepEqual([out.alarms.map((a) => [a.id, a.on]), Object.keys(out.nights), out.goal.hours], [[['a', false], ['c', true]], [T], 7])
  assert.deepEqual(mergeSleep(out, out, stamps), out)
})

const SLEEP = validateSleep({ goal: { hours: 7.5, at: 3 }, bed: { start: 5, at: 5 }, nights: { [T]: night(T, 8) }, alarms: [{ id: 'a', kind: 'wake', time: '07:00', days: [0], at: 1 }, { id: 'habit.h', kind: 'habit', habitId: 'h', at: 1 }] })
const REGION = { country: 'PE', zone: LIMA, at: 7 }

test('documento: va y vuelve de la nube; uno anterior no los trae; cuenta como datos', () => {
  const doc = buildDoc({ sleep: SLEEP, profile: { ...defaultProfile(), region: REGION } })
  const row = JSON.parse(JSON.stringify(checkedRow(doc)))
  assert.deepEqual([parseRow(row).sleep, parseRow(row).profile.region], [SLEEP, REGION])
  assert.equal(isEmptyDoc(doc), false)
  assert.equal(isEmptyDoc(buildDoc({ profile: { ...defaultProfile(), region: REGION } })), true) // la región sola no obliga a preguntar
  const { sleep: _s, ...old } = toRow(doc)
  assert.deepEqual(parseRow(old).sleep, defaultSleep())
})

test('«Empezar de 0»: borra noches y alarmas de hábitos; quedan las propias, el objetivo y la región', () => {
  const out = startOver(buildDoc({ sleep: SLEEP, profile: { ...defaultProfile(), region: REGION } }), { today: T })
  assert.deepEqual([out.sleep.nights, out.sleep.bed, out.sleep.goal, out.sleep.alarms.map((a) => a.id), out.profile.region], [{}, null, SLEEP.goal, ['a'], REGION])
  assert.deepEqual(startOver(emptyDoc(), { today: T }).sleep, defaultSleep())
})

test('región: se cambia y se quita, gana la última, y no toca nada más del perfil', () => {
  const p = validateProfile({ ...defaultProfile(), focus: [T] })
  const a = setRegion(p, { country: 'PE', zone: LIMA }, 10)
  assert.equal(setRegion(a, { country: 'PE', zone: LIMA }, 20), a)
  const b = setRegion(a, { country: 'ES', zone: 'Europe/Madrid' }, 5) // con el reloj atrasado también avanza
  assert.deepEqual([b.region, b.focus], [{ country: 'ES', zone: 'Europe/Madrid', at: 11 }, [T]])
  assert.deepEqual([mergeProfile(a, b).region, mergeProfile(b, a).region, importProfile(a, b).region], [b.region, b.region, b.region])
  assert.throws(() => setRegion(p, { country: 'Perú', zone: LIMA }), /región/)
  assert.throws(() => setRegion(p, { country: 'PE', zone: 'no vale' }), /región/)
})

test('privado: ni el perfil público, ni Socios, ni la IA leen sueño, alarmas o región', () => {
  assert.doesNotMatch(JSON.stringify(statsForCard({ level: { level: 3 }, streak: 2, badges: {}, today: T, region: REGION, sleep: SLEEP, profile: { region: REGION } })), /Lima|PE"|sleep|region/)
  const files = (dir) => readdirSync(new URL(dir, import.meta.url), { recursive: true }).map(String).filter((f) => /\.jsx?$/.test(f)).map((f) => [f, readFileSync(new URL(`${dir}/${f}`.replaceAll('\\', '/'), import.meta.url), 'utf8')])
  for (const [f, text] of [...files('../src/lib/dipas'), ...files('../src/lib/social'), ...files('../src/components/social')]) assert.doesNotMatch(text, /sleep\/|SLEEP_KEY|durationHours|saveRegion|profile\.region/, f)
})
