// Selector de fecha propio: que el del sistema no vuelva, y sus reglas (límites, teclado, accesos rápidos y colocación).
import { readdirSync, readFileSync } from 'node:fs'
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { addMonths, clampKey, GOAL_DATES, monthCells, moveDay, PAST_DATES, placePanel, quickDates, startDay } from '../src/lib/datepick.js'
import { addDays, fromKey, toKey } from '../src/lib/dates.js'
import { defaultGoals } from '../src/lib/goals.js'
import { addDict, asIn } from '../src/lib/i18n.js'
import { mount } from './shallow.js'

const src = new URL('../src/', import.meta.url)
const files = readdirSync(src, { recursive: true }).map((f) => String(f).replaceAll('\\', '/')).filter((f) => f.endsWith('.jsx'))
addDict('en', JSON.parse(readFileSync(new URL('lang/en.json', src), 'utf8')))

let vite
before(async () => { vite = await createServer({ server: { middlewareMode: true, ws: false, watch: null }, appType: 'custom', logLevel: 'silent', optimizeDeps: { noDiscovery: true, include: [] } }) })
after(() => vite.close())
const load = async (f, name = 'default') => (await vite.ssrLoadModule(f))[name]

test('ningún formulario usa el calendario del sistema', () => {
  for (const f of files) assert.doesNotMatch(readFileSync(new URL(f, src), 'utf8').replace(/^\s*\/\/.*$/gm, ''), /type="(?:date|month|week|datetime-local)"/, `${f}: usa components/DatePicker.jsx`)
})

test('meses: el último día se ajusta, y la cuadrícula son siempre seis semanas desde el lunes', () => {
  assert.deepEqual([addMonths('2026-11-30', 3), addMonths('2024-02-29', 12), addMonths('2027-01-31', -2)], ['2027-02-28', '2025-02-28', '2026-11-30'])
  for (const k of ['2027-02-10', '2026-08-31', '2026-12-26']) {
    const cells = monthCells(k)
    assert.deepEqual([cells.length, new Set(cells).size, fromKey(cells[0]).getDay()], [42, 42, 1])
    assert.ok(cells.includes(k) && cells.includes(`${k.slice(0, 7)}-01`))
  }
})

test('teclado: día, semana, mes y año, sin salir de los límites', () => {
  const at = (key, x) => moveDay('2026-12-26', key, x)
  assert.deepEqual(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'].map((k) => at(k)), ['2026-12-25', '2026-12-27', '2026-12-19', '2027-01-02', '2026-12-21', '2026-12-27', '2026-11-26', '2027-01-26'])
  assert.equal(at('PageDown', { shift: true }), '2027-12-26')
  assert.equal(at('ArrowUp', { min: '2026-12-24' }), '2026-12-24')
  assert.equal(at('ArrowDown', { max: '2026-12-26' }), '2026-12-26')
  assert.equal(at('a'), null)
  assert.equal(clampKey('0001-01-01'), '1900-01-01')
  assert.deepEqual([startDay('', '2026-12-26', '2026-12-27'), startDay('2027-03-01', '2026-12-26'), startDay('2027-02-30', '2026-12-26')], ['2026-12-27', '2027-03-01', '2026-12-26'])
})

test('accesos rápidos: 30 días, 3 meses y fin de año; solo los que caben en los límites', () => {
  const dates = (t) => quickDates(GOAL_DATES, t, toKey(addDays(fromKey(t), 1))).map((q) => q.date)
  assert.deepEqual(dates('2026-12-26'), ['2027-01-25', '2027-03-26', '2026-12-31'])
  assert.equal(dates('2026-12-31')[2], '2027-12-31') // hoy ya es fin de año
  assert.deepEqual(quickDates(PAST_DATES, '2026-12-26', '2026-12-26', '2026-12-26').map((q) => q.id), ['today'])
})

test('el panel se ve entero a 320 px y con poca altura', () => {
  const size = { width: 296, height: 340 }
  for (const [view, field] of [[{ width: 320, height: 568 }, { left: 20, top: 250, bottom: 290 }], [{ width: 320, height: 300 }, { left: 200, top: 100, bottom: 140 }], [{ width: 1280, height: 800 }, { left: 1200, top: 700, bottom: 740 }]]) {
    const b = placePanel(field, size, view)
    assert.ok(b.left >= 8 && b.left + b.width <= view.width - 8 && b.top >= 8 && b.top + b.maxHeight <= view.height - 8)
  }
  assert.equal(placePanel({ left: 20, top: 40, bottom: 80 }, size, { width: 320, height: 568 }).top, 84)
})

test('Nueva meta: el campo es propio, desde mañana, y elegir un acceso rápido cierra y pone la fecha', async () => {
  const today = toKey(new Date())
  const Goal = await load('/src/components/GoalsView.jsx', 'NewGoalModal')
  const made = []
  const modal = mount(createElement(Goal, { api: { goals: defaultGoals(), create: (d) => { made.push(d); return { ok: true, id: 'meta.1' } } }, currency: 'PEN', today, onClose() {} }))
  const fields = () => mount(modal.get('GoalFields'))
  assert.equal(fields().get('DatePicker').props.min, toKey(addDays(fromKey(today), 1)))
  const picker = mount(fields().get('DatePicker'))
  const trigger = () => picker.get((e) => e.props['aria-haspopup'] === 'dialog')
  assert.equal(picker.has((e) => e.props.role === 'dialog'), false)
  trigger().props.onClick()
  assert.equal(trigger().props['aria-expanded'], true)
  const past = picker.get((e) => e.props['aria-current'] === 'date')
  assert.equal(past.props['aria-disabled'], true) // hoy no vale: la meta es desde mañana
  past.props.onClick()
  assert.equal(picker.has((e) => e.props.role === 'dialog'), true)
  picker.get((e) => e.type === 'button' && e.props.children === '3 meses').props.onClick()
  assert.equal(picker.has((e) => e.props.role === 'dialog'), false)
  assert.equal(fields().get('DatePicker').props.value, addMonths(today, 3))
  picker.update({ value: '' })
  // Con el teclado: flecha y luego Intro.
  trigger().props.onKeyDown({ key: 'ArrowDown', preventDefault() {} })
  const grid = () => picker.get((e) => e.props.role === 'grid')
  const press = (key) => grid().props.onKeyDown({ key, preventDefault() {} })
  press('ArrowRight'); press('Enter')
  assert.equal(fields().get('DatePicker').props.value, toKey(addDays(fromKey(today), 2)))
})

test('en los dos idiomas: nombre del campo, fecha y texto sin elegir', async () => {
  const Picker = await load('/src/components/DatePicker.jsx')
  const html = (value) => renderToStaticMarkup(createElement(Picker, { value, label: 'X', onChange() {} }))
  assert.match(html(''), /aria-label="X: Elige una fecha"/)
  assert.match(html('2026-12-26'), /value="2026-12-26"[^>]*aria-label="X: 26 dic\.? 2026"/)
  const i18n = await vite.ssrLoadModule('/src/lib/i18n.js')
  i18n.addDict('en', JSON.parse(readFileSync(new URL('lang/en.json', src), 'utf8')))
  i18n.asIn('en', () => assert.match(html(''), /aria-label="X: Choose a date"/))
  asIn('en', () => assert.ok(quickDates(GOAL_DATES, '2026-12-26').length === 3))
})
