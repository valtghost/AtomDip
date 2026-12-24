// Notas y diario: solo hoy, límites, unión sin pérdidas y nunca hacia Dipas.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { defaultNotes, deleteNote, importNotes, JOURNAL_BYTES, MAX_ENTRY, MAX_NOTE, mergeNotes, NOTES_BYTES, noteStamps, PRIVACY, saveEntry, saveNote, validateNotes } from '../src/lib/notes.js'
import { bytesOf } from '../src/lib/digest.js'
import { MAX_BYTES } from '../src/lib/cloud/document.js'

const T = '2026-12-24'
const one = saveNote(defaultNotes(), { title: 'Ideas', body: 'uno' }, 10)
const nid = one.notes[0].id

test('diario: solo se escribe hoy; vaciar la de hoy la quita y las pasadas no se tocan', () => {
  const s = saveEntry(defaultNotes(), T, { text: 'Buen día', mood: 4 }, T, 5)
  assert.deepEqual(s.journal, { [T]: { text: 'Buen día', mood: 4, at: 5 } })
  for (const k of ['2026-12-23', '2026-12-25']) assert.throws(() => saveEntry(s, k, { text: 'x' }, T), /solo se escribe hoy/)
  assert.throws(() => saveEntry(s, T, { text: '' }, '2026-12-25'), /solo se escribe hoy/)
  assert.deepEqual(saveEntry(s, T, { text: '  ' }, T).journal, {})
  assert.throws(() => saveEntry(s, T, { text: 'a'.repeat(MAX_ENTRY + 1) }, T), /4/)
})

test('notas: crear, editar y límites con aviso, sin recortar en silencio', () => {
  const s = saveNote(one, { id: nid, body: 'dos', pinned: true }, 5)
  assert.deepEqual([s.notes[0].title, s.notes[0].body, s.notes[0].pinned, s.notes[0].at], ['Ideas', 'dos', true, 11])
  assert.throws(() => saveNote(one, { title: ' ', body: '' }), /vacía/)
  assert.throws(() => saveNote(one, { body: 'a'.repeat(MAX_NOTE + 1) }), /caracteres/)
  assert.throws(() => saveNote(one, { id: 'otra', body: 'x' }), /no existe/)
  let full = one
  assert.throws(() => { for (let i = 0; i < 300; i++) full = saveNote(full, { title: `n${i}`, body: 'ñ'.repeat(MAX_NOTE) }) }, /espacio/)
  assert.ok(bytesOf(full.notes) <= NOTES_BYTES)
  assert.equal(deleteNote(one, nid).notes.length, 0)
  assert.ok(2 * (NOTES_BYTES + JOURNAL_BYTES) < MAX_BYTES * 0.6) // dos dispositivos llenos unidos aún caben en la fila
})

test('validación: descarta lo que no vale, y un id o fecha raros no contaminan', () => {
  const v = validateNotes(JSON.parse('{"notes":[{"id":"__proto__","title":"a"},{"id":"a b","title":"x"},{"id":"ok","title":" T ","body":5,"extra":1},{"id":"ok","title":"repetida"}],"journal":{"__proto__":{"text":"x"},"2026-02-30":{"text":"x"},"2026-12-01":{"text":"bien","mood":9}}}'))
  assert.deepEqual(v, { notes: [{ id: '__proto__', title: 'a', body: '', createdAt: 0, at: 0 }, { id: 'ok', title: 'T', body: '', createdAt: 0, at: 0 }], journal: { '2026-12-01': { text: 'bien', at: 0 } } })
  assert.equal({}.title, undefined)
  assert.deepEqual(mergeNotes(v, defaultNotes()), v)
  for (const bad of [[], 'x', { notes: {} }, { journal: [] }]) assert.throws(() => validateNotes(bad))
})

test('unión: gana quien editó; si editaron los dos, no se pierde ninguna y el resultado es estable', () => {
  const base = noteStamps(one)
  const a = saveNote(one, { id: nid, body: 'de A' }, 20)
  const b = saveNote(one, { id: nid, body: 'de B' }, 30)
  assert.deepEqual(mergeNotes(a, one, base), a)
  assert.deepEqual(mergeNotes(one, a, base), a)
  const m = mergeNotes(a, b, base)
  assert.deepEqual(mergeNotes(b, a, base), m)
  assert.deepEqual(m.notes.map((n) => [n.title, n.body]), [['Ideas', 'de B'], ['Ideas (otra versión)', 'de A']])
  assert.deepEqual(mergeNotes(m, b, noteStamps(b)), m)
  assert.equal(mergeNotes(deleteNote(one, nid), one, base).notes.length, 0) // borrada en un lado
  assert.equal(mergeNotes(deleteNote(one, nid), b, base).notes[0].body, 'de B') // editar gana a borrar
  const [x, y] = [saveEntry(one, T, { text: 'mañana' }, T, 1), saveEntry(one, T, { text: 'noche' }, T, 2)]
  const j = mergeNotes(x, y, base).journal
  assert.deepEqual(j, mergeNotes(y, x, base).journal)
  assert.match(j[T].text, /^mañana[^]*noche$/)
})

test('importar un respaldo une: ni borra, ni reescribe un día pasado, ni trae días futuros', () => {
  const now = saveEntry(one, T, { text: 'hoy' }, T, 9)
  const old = { notes: [{ id: nid, title: 'Ideas', body: 'vieja', at: 1 }, { id: 'z', title: 'Nueva', body: '', at: 1 }], journal: { [T]: { text: 'falso', at: 99 }, '2026-12-01': { text: 'antes', at: 1 }, '2027-01-01': { text: 'futuro', at: 1 } } }
  const r = importNotes(now, validateNotes(old), T)
  assert.deepEqual(r.notes.map((n) => n.body || n.title).sort(), ['Nueva', 'uno'])
  assert.deepEqual(Object.entries(r.journal).map(([k, e]) => [k, e.text]).sort(), [['2026-12-01', 'antes'], [T, 'hoy']])
})

test('privacidad: Dipas no puede ver notas ni diario, y el texto para la interfaz no promete cifrado', () => {
  const dir = new URL('../src/lib/dipas/', import.meta.url)
  const code = readdirSync(dir, { recursive: true }).filter((f) => f.endsWith('.js')).map((f) => readFileSync(new URL(f.replace(/\\/g, '/'), dir), 'utf8')).join('\n')
  assert.ok(!/from '[^']*(?:notes|useNotes|section)\.js'|NOTES_KEY|atomdip:notes/.test(code))
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
  assert.ok(!/notes/.test(app.split("\n").find((l) => l.includes("useDipas(")).replace(/"/g, "")))
  assert.match(PRIVACY, /No están cifradas/)
})
