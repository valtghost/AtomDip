// Paleta: los 8 colores, sus variables en index.css, la compatibilidad con lo guardado y el contraste.
import { readFileSync } from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { COLOR_LABELS, colorOf, COLORS, colorText, DEFAULT_COLOR } from '../src/lib/habits.js'

const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
const block = (sel) => Object.fromEntries([...css.match(new RegExp(`(?:^|\\n)${sel} \\{([^}]*--accent:[^}]*)\\}`))[1].matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]))
const light = block(':root')
const dark = { ...light, ...block('\\.dark') }
const rgb = (vars, name) => { const v = vars[name].match(/^var\(--(.+)\)$/); return v ? rgb(vars, v[1]) : vars[name].split(' ').map(Number) }
const hex = (vars, name) => `#${rgb(vars, name).map((n) => n.toString(16).padStart(2, '0')).join('')}`.toUpperCase()
const lum = (c) => c.map((x) => x / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)).reduce((s, x, i) => s + x * [0.2126, 0.7152, 0.0722][i], 0)
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05) }
const over = (c, bg, a) => c.map((x, i) => x * a + bg[i] * (1 - a))

test('selector: los 8 tonos en orden, con nombre, cian por defecto e iguales a index.css', () => {
  assert.deepEqual(Object.values(COLORS), ['#00F0FF', '#00FFC8', '#9D4EDD', '#FF2E63', '#FFB800', '#FF6B00', '#3A86FF', '#94A3B8'])
  assert.equal(COLORS[DEFAULT_COLOR], '#00F0FF')
  assert.deepEqual(Object.keys(COLOR_LABELS), Object.keys(COLORS))
  for (const [k, v] of Object.entries(COLORS)) assert.equal(hex(dark, `hue-${k}`), v)
})

test('las claves guardadas antes siguen valiendo y ninguna cae en el color por defecto', () => {
  for (const k of ['emerald', 'sky', 'violet', 'rose', 'amber', 'orange', 'teal', 'slate']) {
    assert.equal(colorOf(k), `rgb(var(--hue-${k}) / 1)`)
    assert.equal(colorText(k), `rgb(var(--hue-${k}-text))`)
  }
})

test('contraste AA (4,5:1) del texto en los dos temas', () => {
  const white = [255, 255, 255]
  for (const [name, vars, page, card] of [['oscuro', dark, rgb(dark, 'ink-950'), rgb(dark, 'ink-900')], ['claro', light, [248, 250, 252], white]]) {
    const aa = (fg, bg, what) => assert.ok(ratio(fg, bg) >= 4.5, `${name}: ${what} ${ratio(fg, bg).toFixed(2)}`)
    for (const t of ['accent', 'ok', 'danger', 'warn', 'info', 'dipas-text']) {
      const c = rgb(vars, t)
      aa(c, page, `${t} sobre el fondo`)
      aa(c, card, `${t} sobre tarjeta`)
      aa(c, over(c, card, 0.1), `${t} sobre su tinte`)
    }
    for (const t of ['accent', 'accent-hover', 'ok', 'danger', 'danger-hover']) aa(rgb(vars, `on-${t.replace('-hover', '')}`), rgb(vars, t), `texto sobre ${t}`)
    // etiquetas del calendario: texto sobre el tinte del 12 %
    for (const k of Object.keys(COLORS)) aa(rgb(vars, `hue-${k}-text`), over(rgb(vars, `hue-${k}`), card, 0.12), `etiqueta ${k}`)
  }
  assert.ok(ratio(rgb(dark, 'frost'), rgb(dark, 'ink-900')) >= 7)
})
