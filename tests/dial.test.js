// Reloj circular de sueño: saltos de 15 min, medianoche, arrastre y límites.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { arc, cyclesOf, dragTo, minutesAt, minutesOf, moonOf, pointAt, snap, spanOf, stepTo, timeOf } from '../src/sleep/dial.js'
import { defaultSleep, readNight, saveNight } from '../src/sleep/sleep.js'
import { lightDay, weekOf } from '../src/sleep/insight.js'
import { instantOf, shiftKey } from '../src/sleep/zone.js'

const M = minutesOf
test('salto magnético de 15 min, también al pasar la medianoche', () => {
  assert.deepEqual([0, 7, 8, 22, 23, 1432, 1433].map(snap), [0, 0, 15, 15, 30, 1425, 0])
  assert.deepEqual([timeOf(-15), timeOf(1440), timeOf(1435), M('23:30'), M('')], ['23:45', '00:00', '23:55', 1410, null])
  assert.deepEqual([spanOf(M('23:30'), M('07:00')), spanOf(60, 480), spanOf(5, 5)], [450, 420, 1440])
  for (const m of [0, 90, 725, 1439]) assert.equal(Math.round(minutesAt(...pointAt(m, 100))), m)
  assert.match(arc(M('23:30'), 450, 100, 0), /A100 100 0 0 1 /)
  assert.match(arc(0, 800, 100, 0), /A100 100 0 1 1 /)
})

test('arrastrar un extremo cambia solo ese; el arco entero conserva la duración; los límites de una noche se respetan', () => {
  const night = { from: M('23:07'), to: M('07:00') }
  assert.deepEqual(dragTo('from', night, 10, 0), { from: M('23:15'), to: night.to })
  const moved = dragTo('arc', night, 60, 0)
  assert.deepEqual([timeOf(moved.from), spanOf(moved.from, moved.to)], ['00:00', spanOf(night.from, night.to)])
  assert.deepEqual(dragTo('to', night, wrapTo(night.to, M('23:15')), 0), night, 'menos de media hora: se queda')
  assert.deepEqual(dragTo('to', night, wrapTo(night.to, M('18:00')), 0), night, 'más de 18 h: se queda')
  const near = { from: M('23:00'), to: M('07:00') }
  assert.deepEqual(dragTo('to', night, 5, 0, near), near.to === M('07:00') ? near : null, 'un temblor no salta')
})
const wrapTo = (a, b) => (b - a + 1440) % 1440

test('teclado: al cuarto de hora siguiente o anterior', () => {
  assert.equal(timeOf(stepTo('from', { from: M('23:07'), to: M('07:00') }, 1).from), '23:15')
  assert.equal(timeOf(stepTo('from', { from: M('23:07'), to: M('07:00') }, -1).from), '23:00')
  assert.equal(timeOf(stepTo('from', { from: M('23:45'), to: M('07:00') }, 1).from), '00:00')
})

test('ciclos de 90 min dentro de la noche y luna según el objetivo', () => {
  assert.deepEqual(cyclesOf(M('23:00'), M('05:00')).map(timeOf), ['00:30', '02:00', '03:30'])
  assert.deepEqual([moonOf(0, 8), moonOf(4, 8), moonOf(10, 8)], [0, 0.5, 1])
})

test('lo elegido se guarda por la vía de siempre: solo hoy, sin futuro, y el corte de «Empezar de 0» sigue mandando', () => {
  const zone = 'America/Lima'
  const today = '2026-12-21'
  const now = instantOf(today, '09:00', zone)
  const env = { today, range: [7, 9], zone, now }
  const s = saveNight(defaultSleep(), today, readNight({ from: '23:30', to: '07:00' }, now, zone), env)
  assert.equal(s.nights[today].durationHours, 7.5)
  assert.throws(() => saveNight(s, shiftKey(today, -1), readNight({ from: '23:30', to: '07:00' }, now, zone), env), /solo lectura/)
  assert.throws(() => saveNight(defaultSleep(), today, readNight({ from: '23:30', to: '10:00' }, now, zone), env))
  assert.equal(weekOf(s.nights, today, [7, 9], today).days.filter((d) => d.night).length, weekOf(s.nights, today, [7, 9]).days.filter((d) => d.night).length)
  assert.equal(weekOf(s.nights, today, [7, 9], '2026-12-22').days.filter((d) => d.night).length, 0)
  assert.ok(!lightDay(s.nights, today, [7, 9], '2026-12-22'))
})

test('arrastrar es barato: sin backdrop-filter, sin animar lo prohibido y sin que la página se desplace', () => {
  const css = readFileSync(new URL('../src/components/sleep/dial.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
  assert.doesNotMatch(css, /backdrop-filter|filter:|transition|animation/)
  assert.match(css, /touch-action: none/)
  const jsx = readFileSync(new URL('../src/components/sleep/SleepDial.jsx', import.meta.url), 'utf8')
  assert.equal(jsx.match(/getBoundingClientRect/g).length, 1)
  assert.match(jsx, /navigator\.vibrate &&/)
  assert.match(jsx, /askSound\('tick'/)
})
