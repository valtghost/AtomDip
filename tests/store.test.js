// Primer inicio sin hábitos; los datos existentes no se tocan; los dañados se copian.
import test from 'node:test'
import assert from 'node:assert/strict'
import { buildBackup, readStorage, validateData } from '../src/lib/useStore.js'

const KEY = 'atomdip:v1'
function withStorage(data, fn) {
  const map = new Map(Object.entries(data))
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) } })
  try { return fn(map) } finally { if (old) Object.defineProperty(globalThis, 'localStorage', old); else delete globalThis.localStorage }
}

test('estado inicial: sin datos previos la lista de hábitos está vacía', () => {
  withStorage({}, () => assert.deepEqual(readStorage(), { state: { habits: [], completions: {} }, error: null }))
})

test('quien ya tiene datos los conserva, incluidos los hábitos de ejemplo antiguos', () => {
  const habits = [
    { id: 'a', name: 'Tomar 3L de agua', goal: '3L', color: 'sky', freq: { type: 'daily' }, createdAt: '2000-01-01' },
    { id: 'b', name: 'Leer', goal: '', color: 'rose', freq: { type: 'weekly', days: [1] }, createdAt: '2026-05-01' },
  ]
  const data = { habits, completions: { '2026-12-01': ['a'] } }
  withStorage({ [KEY]: JSON.stringify(data) }, () => assert.deepEqual(readStorage(), { state: data, error: null }))
})

test('datos dañados: copia y aviso, no se confunden con un primer inicio', () => {
  withStorage({ [KEY]: '{roto' }, (map) => {
    const r = readStorage()
    assert.deepEqual(r.state.habits, [])
    assert.match(r.error, /dañados; se guardó una copia/)
    assert.equal([...map].find(([k]) => k.startsWith(`${KEY}:corrupt-`))[1], '{roto')
  })
})

test('un respaldo sin hábitos se puede exportar e importar', () => {
  assert.deepEqual(validateData(JSON.parse(JSON.stringify(buildBackup({ habits: [], completions: {} })))), { habits: [], completions: {} })
})
