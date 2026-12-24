// Selector propio: que los desplegables del sistema no vuelvan, y su lógica de teclado y colocación.
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { MAX_LIST, moveIndex, placeList, typeahead } from '../src/lib/listbox.js'

const src = new URL('../src/', import.meta.url)
const files = readdirSync(src, { recursive: true }).map((f) => String(f).replaceAll('\\', '/')).filter((f) => f.endsWith('.jsx'))
const read = (f) => readFileSync(new URL(f, src), 'utf8').replace(/^\s*(?:\/\/|\*|\/\*|\{\/\*).*$/gm, '')

test('ningún componente usa los desplegables del sistema', () => {
  assert.ok(files.length > 40)
  for (const f of files) assert.ok(!/<(?:select|option|optgroup|datalist)\b/.test(read(f)), `${f}: usa components/Select.jsx`)
})

test('los checkbox llevan el estilo de la app y los de archivo pasan por un control propio', () => {
  for (const f of files) for (const m of read(f).matchAll(/<input\b(?:=>|[^>])*?type="(checkbox|file)"(?:=>|[^>])*>/g)) {
    assert.match(m[0], m[1] === 'checkbox' ? /\bcheck\b|sr-only/ : /hidden|sr-only|opacity-0/, `${f}: ${m[0].slice(0, 120)}`)
  }
})

test('el teclado mueve sin salirse y las demás teclas no mueven', () => {
  assert.deepEqual([moveIndex('ArrowDown', 0, 3), moveIndex('ArrowDown', 2, 3), moveIndex('ArrowUp', 0, 3), moveIndex('Home', 2, 3), moveIndex('End', 0, 3), moveIndex('PageDown', 1, 30), moveIndex('PageUp', 3, 30)], [1, 2, 0, 0, 2, 11, 0])
  assert.equal(moveIndex('a', 0, 3), null)
})

test('escribir busca por el inicio, sin tildes; repetir la letra pasa a la siguiente', () => {
  const l = ['Acción', 'Índice', 'Oro', 'Otra']
  assert.equal(typeahead(l, 'ind'), 1)
  assert.equal(typeahead(l, 'o', -1), 2)
  assert.equal(typeahead(l, 'oo', 2), 3)
  assert.equal(typeahead(l, 'z'), -1)
  assert.equal(typeahead(l, ' '), -1)
})

test('la lista queda siempre dentro de la pantalla, también a 320 px', () => {
  const view = { width: 320, height: 568 }
  const low = placeList({ left: 200, top: 500, bottom: 540, width: 100 }, { width: 280, height: 400 }, view)
  assert.ok(low.bottom !== undefined && low.top === undefined) // no cabe abajo: se abre hacia arriba
  assert.ok(low.left >= 8 && low.left + low.width <= 312 && low.maxHeight <= MAX_LIST)
  const high = placeList({ left: 10, top: 20, bottom: 60, width: 150 }, { width: 900, height: 100 }, view)
  assert.ok(high.top === 64 && high.left + high.width <= 312)
})
