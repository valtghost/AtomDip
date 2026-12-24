// Selección múltiple de Hábitos: elegir, y eliminar varios con el mismo efecto que uno por uno.
import { readFileSync } from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { allSelected, deletionSummary, prune, toggleAll, toggleId } from '../src/lib/selection.js'
import { applyDelete, applyDeleteMany, validateData } from '../src/lib/useStore.js'

const TODAY = '2026-12-21'
const daily = { type: 'daily' }
const { habits, archive, completions, slips } = validateData({
  habits: [
    { id: 'a', name: 'Leer', freq: daily, createdAt: '2026-12-01' }, { id: 'b', name: 'Gym', freq: daily, createdAt: TODAY },
    { id: 'q', name: 'Sin fumar', freq: daily, habitKind: 'quit_strict', createdAt: '2026-12-01' }, { id: 'e', name: 'Cita', freq: { type: 'once', date: '2026-12-30' }, createdAt: '2026-12-01' },
    { id: 'f', name: 'Noche', freq: daily, createdAt: '2026-12-01', items: [{ id: 'f1', name: 'Uno' }, { id: 'f2', name: 'Dos' }] },
  ],
  completions: { '2026-12-10': ['a', 'f1'], [TODAY]: ['a', 'b'] }, slips: { '2026-12-11': { q: 1 } },
})
const state = { habits, archive: archive || [], completions, slips }

test('marcar, todo, nada y lo que ya no existe', () => {
  const one = toggleId(new Set(), 'a')
  assert.deepEqual([...one], ['a'])
  assert.equal(toggleId(one, 'a').size, 0)
  assert.equal(one.size, 1) // no se modifica el anterior
  const all = toggleAll(one, habits)
  assert.ok(allSelected(all, habits))
  assert.equal(toggleAll(all, habits).size, 0)
  assert.equal(allSelected(new Set(), []), false)
  assert.equal(prune(all, habits), all)
  assert.deepEqual([...prune(new Set(['a', 'x']), habits)], ['a'])
})

test('eliminar varios es lo mismo que uno por uno: el pasado se conserva', () => {
  const ids = ['a', 'b', 'q', 'f']
  const many = applyDeleteMany(state, [...ids, 'a', 'no-existe'], TODAY)
  assert.deepEqual(many, ids.reduce((s, id) => applyDelete(s, id, TODAY), state))
  assert.deepEqual(many.habits.map((h) => h.id), ['e'])
  assert.deepEqual(many.completions['2026-12-10'], ['a', 'f1'])
  assert.deepEqual(many.slips, slips)
  assert.ok(['a', 'q', 'f'].every((id) => many.archive.some((h) => h.id === id && h.to === '2026-12-20')))
  assert.ok(!many.archive.some((h) => h.id === 'b')) // creado hoy: no deja pasado
  assert.equal(state.habits.length, 5)
})

test('el aviso dice qué se va y qué metas abiertas dependen de ello', () => {
  const goals = { items: [
    { title: 'Una', type: 'habits', state: 'open', targetDate: '2026-12-31', links: [{ id: 'a' }] },
    { title: 'Vencida', type: 'habits', state: 'open', targetDate: '2026-12-01', links: [{ id: 'a' }] },
    { title: 'Ahorro', type: 'saving', state: 'open', targetDate: '2026-12-31' },
  ] }
  const s = deletionSummary(new Set(['a', 'b', 'q', 'e', 'f']), habits, goals, TODAY)
  assert.equal(s.text, '2 hábitos, 1 carpeta (2 subtareas), 1 hábito a dejar o moderar y 1 evento de un día')
  assert.deepEqual(s.goals, ['Una'])
  assert.deepEqual(deletionSummary(new Set(['b']), habits, goals, TODAY).goals, [])
})

test('una sola escritura y un solo modal; Escape no cierra dos cosas', () => {
  const read = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8')
  assert.equal(read('lib/useStore.js').match(/setState\(\(s\) => applyDelete\w*\(/g).length, 1)
  const ui = read('components/HabitManager.jsx')
  assert.equal(ui.match(/onDeleteMany\(/g).length, 1)
  assert.match(ui, /querySelector\('\[data-overlay\], \[data-menu\]'\)/)
  assert.match(ui, /stopImmediatePropagation/)
})
