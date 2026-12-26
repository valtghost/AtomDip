// Bloc de notas flotante, arrastre a una hora y desintegración: qué se conserva, dónde cae y qué no puede volver.
import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { edgeSpeed, startDrag, targetAt } from '../src/lib/drag.js'
import { cleanPad, clash, dayOf, discard, dropDraft, edit, newKey, openPad, PAD_KEY, padStore, resetPad, toSave, valueOf } from '../src/lib/notepad.js'
import { defaultNotes, deleteNote, mergeNotes, notesOn, noteStamps, saveNote, validateNotes } from '../src/lib/notes.js'
import { blockFrom, blockName, halfHour, MAX_BLOCK } from '../src/lib/schedule.js'
import { LIFE, SHARDS, shardsOf } from '../src/lib/shatter.js'
import { applyDelete, applySave, applyToggle } from '../src/lib/useStore.js'
import { scheduledOn } from '../src/lib/timeline.js'
import { fromKey } from '../src/lib/dates.js'
import { buildDoc, emptyDoc, parseRow, toRow } from '../src/lib/cloud/document.js'
import { createLocal } from '../src/lib/cloud/local.js'
import { startOver } from '../src/lib/reset.js'

const TODAY = '2026-12-21'
const NOW = fromKey(TODAY).getTime() + 3600_000
const read = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8')
function memory() {
  const map = new Map()
  return { map, get length() { return map.size }, key: (i) => [...map.keys()][i], getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) }
}
const reload = () => globalThis.dispatchEvent(new Event('atomdip:reload'))
const bus = new EventTarget()
for (const k of ['addEventListener', 'removeEventListener', 'dispatchEvent']) globalThis[k] = bus[k].bind(bus)
let store
let off = () => {}
beforeEach(() => {
  off()
  store = globalThis.localStorage = memory()
  off = padStore.subscribe(() => {})
  padStore.set(cleanPad())
})

// ---------- Persistencia ----------

test('el bloc sigue abierto y con su borrador al cambiar de pestaña y al recargar; solo lo cierra su botón', () => {
  openPad(newKey())
  padStore.set(edit(padStore.get(), [], 'new:', { body: 'a medias' }))
  assert.deepEqual(cleanPad(JSON.parse(store.getItem(PAD_KEY))), { open: true, min: false, view: 'new:', drafts: { 'new:': { title: '', body: 'a medias', at: 0 } } })
  // App lo dibuja fuera de los paneles de pestaña y ningún cambio de pestaña lo toca.
  const app = read('App.jsx')
  assert.ok(app.indexOf('<NotePad ') > app.indexOf('</main>'))
  assert.match(app, /\{padOpen && !selecting && <NotePad /)
  assert.equal(read('components/notes/NotePad.jsx').match(/open: false/g).length, 1)
  assert.doesNotMatch(read('components/notes/NotePad.jsx'), /'Escape'/)
  // App no se suscribe a lo que se escribe, solo a si está abierto.
  assert.doesNotMatch(app, /padStore/)
})

test('borradores: uno por nota; volver a lo guardado o descartar lo quita; lo dañado no rompe nada', () => {
  const { notes } = saveNote(defaultNotes(), { title: 'Ideas', body: 'uno' }, NOW)
  const id = notes[0].id
  let pad = edit(cleanPad(), notes, id, { body: 'dos' })
  pad = edit(pad, notes, 'new:2026-12-24', { title: 'Cena' })
  assert.deepEqual(Object.keys(pad.drafts), [id, 'new:2026-12-24'])
  assert.deepEqual(valueOf(pad, notes, id), { title: 'Ideas', body: 'dos', at: NOW })
  assert.equal(edit(pad, notes, id, { body: 'uno' }).drafts[id], undefined)
  assert.equal(discard(pad, id).drafts[id], undefined)
  assert.deepEqual(cleanPad({ open: 1, view: '<b>', drafts: { 'new:2026-02-30': { body: 'x' }, 'a b': { body: 'x' }, ok: null, 'new:': { body: '' } } }), cleanPad())
  assert.equal(dayOf('new:2026-12-24'), '2026-12-24')
})

test('si el navegador no deja guardar, se avisa y lo escrito sigue en memoria', () => {
  store.setItem = () => { throw new Error('lleno') }
  assert.equal(padStore.set(edit(padStore.get(), [], 'new:', { body: 'no te pierdas' })), false)
  reload()
  assert.equal(padStore.get().drafts['new:'].body, 'no te pierdas')
})

test('una nota que cambió o se borró en otro sitio: guardar crea otra y no pisa nada; un día cerrado se quita', () => {
  const s = saveNote(defaultNotes(), { title: 'Ideas', body: 'uno', tags: ['casa'] }, NOW)
  const id = s.notes[0].id
  const pad = edit(cleanPad(), s.notes, id, { body: 'lo mío' })
  assert.deepEqual([clash(pad, s.notes, id), toSave(pad, s.notes, id, TODAY)], ['', { id, title: 'Ideas', body: 'lo mío' }])
  const other = saveNote(s, { id, body: 'lo de otro' }, NOW + 5)
  assert.equal(clash(pad, other.notes, id), 'changed')
  const both = saveNote(other, toSave(pad, other.notes, id, TODAY), NOW + 9)
  assert.deepEqual(both.notes.map((n) => n.body).sort(), ['lo de otro', 'lo mío'])
  assert.equal(clash(pad, [], id), 'gone')
  assert.equal(toSave(pad, [], id, TODAY).id, undefined)
  const old = edit(cleanPad(), [], 'new:2026-12-20', { body: 'x' })
  assert.deepEqual(toSave(old, [], 'new:2026-12-20', TODAY), { title: '', body: 'x' })
})

test('borrar una nota se lleva su borrador: no vuelve a salir', () => {
  const { notes } = saveNote(defaultNotes(), { title: 'Ideas' }, NOW)
  padStore.set({ ...edit(padStore.get(), notes, notes[0].id, { body: 'dos' }), view: notes[0].id })
  dropDraft(notes[0].id)
  assert.deepEqual([padStore.get().drafts, padStore.get().view], [{}, ''])
  assert.match(read('lib/useNotes.js'), /deleteNote\(s, id\)\); if \(r\.ok\) dropDraft\(id\)/)
})

// ---------- Notas de un día ----------

test('notas de un día: solo hoy o futuro al crearlas, el día no cambia al editarlas y viaja en la copia', () => {
  let s = saveNote(defaultNotes(), { title: 'Cena', day: '2026-12-24' }, NOW)
  assert.throws(() => saveNote(s, { title: 'x', day: '2026-12-20' }, NOW), /ya cerró/)
  assert.throws(() => saveNote(s, { title: 'x', day: '2026-02-30' }, NOW), /ya cerró/)
  s = saveNote(s, { id: s.notes[0].id, body: 'traer pan', day: '2026-12-30' }, NOW + 864e5 * 30) // la nota se edita siempre, también pasado su día
  assert.deepEqual(notesOn(s, '2026-12-24').map((n) => n.body), ['traer pan'])
  assert.deepEqual(notesOn(s, '2026-12-30'), [])
  assert.deepEqual(parseRow(JSON.parse(JSON.stringify(toRow(buildDoc({ notes: s }))))).notes, s)
  assert.deepEqual(mergeNotes(s, s, noteStamps(s)), s)
  assert.equal(validateNotes({ notes: [{ id: 'a', title: 'x', day: 'ayer' }] }).notes[0].day, undefined)
})

// ---------- Programar ----------

const place = (state, text, slot, id = 'b1') => { const r = blockFrom(text, slot, { habits: state.habits, today: TODAY, id }); return r.same ? state : applySave(state, [r.habit], TODAY) }
const empty = { habits: [], completions: {} }

test('programar crea un evento de ese día a esa hora; la nota no cambia y solo sale su primera línea', () => {
  const body = 'Llamar a Ana\nPIN 1234'
  const s = place(empty, body, { date: '2026-12-22', time: '15:30' })
  assert.deepEqual(s.habits.map((h) => [h.id, h.name, h.time, h.goal, h.freq]), [['b1', 'Llamar a Ana', '15:30', '', { type: 'once', date: '2026-12-22' }]])
  assert.ok(!JSON.stringify(s).includes('1234'))
  assert.equal(scheduledOn(s.habits, [], fromKey('2026-12-22'), TODAY).length, 1)
  assert.equal(blockName(`  \n ${'a'.repeat(80)}`).length, MAX_BLOCK)
  assert.doesNotMatch(read('lib/usePlan.js') + read('lib/schedule.js'), /deleteNote|saveNote/)
})

test('programar respeta los días cerrados y las horas reales', () => {
  for (const [slot, re] of [[{ date: '2026-12-20', time: '10:00' }, /ya cerró/], [{ date: TODAY, time: '25:00' }, /hora/], [{ date: '', time: '10:00' }, /día/]]) assert.throws(() => place(empty, 'x', slot), re)
  assert.throws(() => place(empty, ' \n ', { date: TODAY, time: '10:00' }), /No hay texto/)
})

test('soltar dos veces: en el mismo sitio no duplica; en otro crea otro bloque y cada uno se deshace aparte', () => {
  const slot = { date: TODAY, time: '10:00' }
  let s = place(empty, 'Leer', slot)
  assert.equal(place(s, 'Leer', slot, 'b2'), s)
  s = place(s, 'Leer', { ...slot, time: '10:30' }, 'b2')
  assert.equal(s.habits.length, 2)
  s = applyToggle(s, 'b2', TODAY, TODAY)
  s = applyDelete(s, 'b2', TODAY) // lo que hace Deshacer, también si ya estaba marcado
  assert.deepEqual([s.habits.map((h) => h.id), s.completions, s.archive || []], [['b1'], {}, []])
})

// ---------- Arrastre ----------

test('cada fila son dos medias horas; cerca del borde la página avanza sola', () => {
  const box = { top: 100, height: 44 }
  assert.deepEqual([halfHour(9, 101, box), halfHour(9, 121, box), halfHour('15', 122, box), halfHour(0, 143, box)], ['09:00', '09:00', '15:30', '00:30'])
  assert.equal(edgeSpeed(400, 0, 800), 0)
  assert.ok(edgeSpeed(5, 0, 800) < 0 && edgeSpeed(795, 0, 800) > 0)
})

// Ventana y documento de mentira: lo justo para seguir un puntero.
function stage(under) {
  const frames = []
  const el = () => ({ dataset: {}, attrs: {}, style: {}, offsetWidth: 80, offsetHeight: 30, append() {}, remove() { this.gone = true }, setAttribute(k, v) { this.attrs[k] = v }, removeAttribute(k) { delete this.attrs[k] } })
  const made = []
  const doc = Object.assign(new EventTarget(), { hidden: false, createElement: () => { const x = el(); made.push(x); return x }, body: { append() {} }, elementFromPoint: (x, y) => under(x, y) })
  const win = Object.assign(new EventTarget(), { document: doc, innerWidth: 400, innerHeight: 800, performance, requestAnimationFrame: (fn) => frames.push(fn), cancelAnimationFrame() { frames.length = 0 }, setTimeout, clearTimeout, scrollBy() {} })
  const send = (type, x, y, more = {}) => win.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { pointerId: 1, clientX: x, clientY: y, ...more }))
  const row = (hour, day) => { const r = Object.assign(el(), { getBoundingClientRect: () => ({ top: 400, height: 44 }) }); r.dataset = { slot: hour, day }; r.closest = (s) => (s === '[data-slot]' ? r : null); return r }
  return { doc, win, send, row, ghost: () => made[0], paint: () => frames.splice(0).forEach((fn) => fn(performance.now())) }
}

for (const pointerType of ['mouse', 'touch']) test(`arrastrar y soltar en una hora (${pointerType}): da el día y la media hora, y el bloque queda guardado`, () => {
  let row = null
  const s = stage((_x, y) => (y >= 400 && y < 444 ? row : null))
  row = s.row('15', '2026-12-22')
  let state = empty
  const seen = []
  startDrag({ pointerType, pointerId: 1, isPrimary: true, button: 0, clientX: 50, clientY: 700 }, { text: () => 'Llamar a Ana', onStart: () => seen.push('start'), onSlot: (t, slot) => { state = place(state, t, slot) } }, { win: s.win })
  s.send('pointermove', 52, 698)
  assert.deepEqual(seen, []) // un temblor no es un arrastre
  s.win.dispatchEvent(Object.defineProperty(new Event('blur'), 'target', { value: {} })) // el campo pierde el foco al pulsar el asa: sigue
  s.send('pointermove', 60, 430)
  s.send('pointermove', 60, 100, { pointerId: 2 }) // otro dedo no cuenta
  s.paint()
  assert.deepEqual([seen, row.attrs['data-over']], [['start'], '30'])
  assert.match(s.ghost().style.transform, /^translate3d\(/)
  s.send('pointerup', 60, 430)
  assert.deepEqual([state.habits[0].time, state.habits[0].freq.date, row.attrs, s.ghost().gone], ['15:30', '2026-12-22', {}, true])
  s.send('pointerup', 60, 410) // ya terminó: no suelta otra vez
  assert.equal(state.habits.length, 1)
})

test('arrastre anulado: Escape, pointercancel o soltar fuera no programan nada', () => {
  for (const finish of [(s) => s.send('keydown', 0, 0, { key: 'Escape' }), (s) => s.send('pointercancel', 60, 430), (s) => s.send('pointerup', 60, 90)]) {
    let row = null
    const s = stage((_x, y) => (y > 390 ? row : null))
    row = s.row('9', TODAY)
    let dropped = 0
    startDrag({ pointerType: 'touch', pointerId: 1, isPrimary: true, clientX: 50, clientY: 700 }, { text: () => 'x', onSlot: () => dropped++ }, { win: s.win })
    s.send('pointermove', 60, 430)
    s.paint()
    finish(s)
    s.send('pointerup', 60, 430)
    assert.deepEqual([dropped, s.ghost().gone, row.attrs], [0, true, {}])
  }
})

test('soltar sobre un día de la rejilla da ese día, sin hora', () => {
  const cell = { dataset: { cell: '2026-12-24' }, closest: (q) => (q === '[data-cell]' ? cell : null) }
  assert.deepEqual(targetAt({ elementFromPoint: () => cell }, 1, 1), { el: cell, date: '2026-12-24' })
  assert.equal(targetAt({ elementFromPoint: () => null }, 1, 1), null)
})

test('sin arrastre de HTML5, y con otra forma de hacerlo para el teclado', () => {
  const all = ['lib/drag.js', 'components/notes/Grip.jsx', 'components/notes/DayPlan.jsx', 'components/notes/NotePad.jsx'].map(read).join('\n')
  assert.doesNotMatch(all, /draggable|onDragStart|dataTransfer/)
  for (const f of ['DayPlan', 'NotePad']) assert.match(read(`components/notes/${f}.jsx`), /plan\.ask\(/)
  assert.match(read('index.css'), /\.grip \{ touch-action: none;/)
})

// ---------- Desintegración ----------

test('desintegración: tope de fragmentos, dentro de la fila, y solo tras borrar', () => {
  const box = { left: 20, top: 100, width: 300, height: 50 }
  const list = shardsOf(box, SHARDS)
  assert.ok(SHARDS <= 24 && list.length === SHARDS)
  for (const s of list) assert.ok(s.left >= 20 && s.left + s.size <= 320.01 && s.top >= 100 && s.top + s.size <= 150.01 && s.delay * 1000 + 460 < LIFE)
  const code = read('lib/shatter.js')
  assert.ok(code.indexOf('flushSync(remove)') < code.indexOf('if (rects.length) burst'))
  assert.match(code, /prefers-reduced-motion: reduce/)
  assert.match(read('index.css'), /\.shards \{ display: none; \}/)
  // Cambiar de pestaña durante «Eliminado» elimina igual, una sola vez.
  const hold = read('components/HoldToDeleteButton.jsx')
  assert.match(hold, /const run = t\.current\.run\s+t\.current\.run = null\s+run\?\.\(\)/)
  assert.match(hold, /setTimeout\(\(\) => \{\s+t\.current\.run = null\s+if \(row\) shatter/)
})

// ---------- Empezar de 0 ----------

function after(notes) {
  const s = memory()
  const local = createLocal(s, () => {})
  const mine = saveNote(defaultNotes(), { title: 'Cena', day: '2026-12-24' }, NOW)
  local.write({ ...emptyDoc(), habits: place(empty, 'Cena', { date: '2026-12-24', time: '20:00' }), notes: mine })
  s.setItem(PAD_KEY, JSON.stringify({ open: true, view: 'new:', drafts: { 'new:': { body: 'secreto' } } }))
  local.write(startOver(local.read(), { today: TODAY, now: NOW, notes }))
  local.startOver('')
  return { s, doc: local.read(), pad: cleanPad(JSON.parse(s.getItem(PAD_KEY))) }
}

test('Empezar de 0: lo programado se borra; las notas y los borradores, solo si se pidió, y el corte no se mueve', () => {
  const kept = after(false)
  assert.deepEqual([kept.doc.habits.habits, notesOn(kept.doc.notes, '2026-12-24').length, kept.pad.drafts['new:'].body, kept.pad.open], [[], 1, 'secreto', true])
  const gone = after(true)
  assert.deepEqual([gone.doc.habits.habits, gone.doc.notes.notes, gone.pad.drafts, gone.pad.view], [[], [], {}, ''])
  assert.ok(![...gone.s.map.values()].some((v) => v.includes('secreto')))
  // Programar después no toca la marca de corte.
  assert.deepEqual([gone.doc.profile.reset.day, gone.doc.profile.reset.n], [TODAY, 1])
  assert.equal(place(gone.doc.habits, 'Nuevo', { date: TODAY, time: '09:00' }).habits[0].createdAt, TODAY)
  // Un segundo reinicio que sí conserva las notas no borra lo escrito desde entonces.
  gone.s.setItem(PAD_KEY, JSON.stringify({ ...gone.pad, drafts: { 'new:': { body: 'nuevo' } } }))
  resetPad(gone.s, { n: 2, notes: 1 })
  assert.equal(JSON.parse(gone.s.getItem(PAD_KEY)).drafts['new:'].body, 'nuevo')
})

test('quitar los datos de la cuenta de este navegador también quita los borradores', () => {
  const s = memory()
  s.setItem(PAD_KEY, '{"drafts":{"new:":{"body":"x"}}}')
  createLocal(s, () => {}).forget('yo')
  assert.equal(s.getItem(PAD_KEY), null)
  assert.equal(deleteNote(defaultNotes(), 'nada').notes.length, 0)
})

test('los borradores no salen de este navegador: ni documento de la nube, ni Dipas, ni Socios', () => {
  assert.doesNotMatch(read('lib/cloud/document.js') + read('lib/cloud/engine.js') + read('lib/dipas/useDipas.js') + read('lib/dipas/turns.js'), /notepad|PAD_KEY/)
})
