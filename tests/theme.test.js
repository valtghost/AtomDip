// Paleta: los 8 colores, sus variables en index.css, la compatibilidad con lo guardado y el contraste.
import { readFileSync } from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { runInNewContext } from 'node:vm'
import { barColor, changeLook, DEFAULT_THEME, defaultLook, LIGHT_BAR, LOOK_KEY, mergeLook, paintLook, readLook, THEMES, validateLook } from '../src/lib/look.js'
import { COLOR_LABELS, colorOf, COLORS, colorText, DEFAULT_COLOR } from '../src/lib/habits.js'

const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
const block = (sel) => Object.fromEntries([...css.match(new RegExp(`(?:^|\\n)${sel} \\{([^}]*--accent:[^}]*)\\}`))[1].matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]))
const light = block(':root')
const dark = { ...light, ...block('\\.dark') }
// Lo que ve el navegador en cada tema: base, acentos en claro del tema y, en oscuro, su paleta.
const MODES = Object.keys(THEMES).flatMap((id) => {
  const own = id === DEFAULT_THEME ? {} : block(`:root\\[data-theme="${id}"\\]`)
  const night = id === DEFAULT_THEME ? {} : block(`\\.dark\\[data-theme="${id}"\\]`)
  return [[id, 'oscuro', { ...dark, ...own, ...night }], [id, 'claro', { ...light, ...own }]]
})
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

test('temas: index.css usa los tonos pedidos, los mismos de la vista previa', () => {
  const pick = (v) => [v.bg, v.card, v.text, v.accent, v.ok, v.danger, ...v.dipas]
  assert.deepEqual(pick(THEMES['violet-pulse']), ['#0C0714', '#160D26', '#F3EEFF', '#BC13FE', '#00F0FF', '#FF2E97', '#BC13FE', '#8E5DFF'])
  assert.equal(DEFAULT_THEME, 'cyber-cyan')
  for (const [id, mode, vars] of MODES) {
    const t = THEMES[id]
    const names = mode === 'oscuro' ? ['ink-950', 'ink-900', 'frost', 'accent', 'ok', 'danger', 'dipas-from', 'dipas-to'] : ['dipas-from', 'dipas-to']
    assert.deepEqual(names.map((n) => hex(vars, n)), mode === 'oscuro' ? pick(t) : t.dipas, `${id} ${mode}`)
  }
})

test('contraste AA (4,5:1) del texto en los cuatro temas, en claro y oscuro', () => {
  const white = [255, 255, 255]
  for (const [id, mode, vars] of MODES) {
    const name = `${id} ${mode}`
    const [page, card] = mode === 'oscuro' ? [rgb(vars, 'ink-950'), rgb(vars, 'ink-900')] : [[248, 250, 252], white]
    const aa = (fg, bg, what) => assert.ok(ratio(fg, bg) >= 4.5, `${name}: ${what} ${ratio(fg, bg).toFixed(2)}`)
    for (const t of ['accent-text', 'ok-text', 'danger', 'warn', 'info', 'dipas-text']) {
      const c = rgb(vars, t)
      aa(c, page, `${t} sobre el fondo`)
      aa(c, card, `${t} sobre tarjeta`)
      aa(c, over(c, card, 0.1), `${t} sobre su tinte`)
    }
    for (const t of ['accent', 'accent-hover', 'ok', 'danger', 'danger-hover']) aa(rgb(vars, `on-${t.replace('-hover', '')}`), rgb(vars, t), `texto sobre ${t}`)
    if (mode === 'oscuro') for (const bg of [page, card, rgb(vars, 'ink-800')]) { assert.ok(ratio(rgb(vars, 'frost'), bg) >= 7); aa([148, 163, 184], bg, 'texto secundario') }
    // formas (barras, casillas): 3:1
    for (const t of ['accent', 'ok', 'danger']) assert.ok(ratio(rgb(vars, t), card) >= 3, `${name}: ${t} como forma`)
    // botón de Dipas: negro sobre el degradado, hasta donde acaba el texto (84 % del ancho)
    const end = parseFloat(vars['dipas-end'])
    for (let x = 0; x <= 84; x += 2) aa([0, 0, 0], over(rgb(vars, 'dipas-to'), rgb(vars, 'dipas-from'), x / end), `Dipas en ${x} %`)
    // etiquetas del calendario: texto sobre el tinte del 12 %
    for (const k of Object.keys(COLORS)) aa(rgb(vars, `hue-${k}-text`), over(rgb(vars, `hue-${k}`), card, 0.12), `etiqueta ${k}`)
  }
})

test('sin neón no queda ningún resplandor y los bordes de acento bajan', () => {
  const off = css.match(/:root\[data-neon="off"\] \{([^}]*)\}/)[1]
  for (const v of ['glow', 'glow-strong', 'glow-danger', 'no-glow']) assert.match(off, new RegExp(`--${v}: 0 0 #0000;`))
  assert.match(off, /--edge: \.\d+;/)
  // Todo resplandor de color pasa por esas variables: ninguno suelto en el CSS.
  assert.deepEqual([...css.matchAll(/(?:box-shadow|text-shadow):[^;}]*\dpx \d+px[^;}]*rgb\(var/g)].map((m) => m[0]), [])
})

const store = (o) => ({ getItem: (k) => o[k] ?? null })

test('apariencia guardada: lo desconocido o dañado cae al predeterminado y gana la última elección', () => {
  for (const raw of [null, '{', '[]', '"x"', '{"theme":"synthwave"}']) assert.deepEqual(readLook(store({ [LOOK_KEY]: raw })), defaultLook())
  for (const theme of ['neon-rosa', 'constructor', '__proto__', 5]) assert.deepEqual(validateLook({ theme, neon: 'x', at: 9 }), { theme: DEFAULT_THEME, neon: true, at: 9 })
  const a = changeLook(defaultLook(), { theme: 'synthwave' }, 100)
  const b = changeLook(a, { neon: false }, 50) // reloj atrasado: sigue siendo posterior
  assert.deepEqual(b, { theme: 'synthwave', neon: false, at: 101 })
  assert.deepEqual([mergeLook(a, b), mergeLook(b, a), mergeLook(a, defaultLook())], [b, b, a])
})

test('el script de index.html pinta lo mismo que la app antes de que cargue', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1]
  const page = () => {
    const attrs = { 'data-theme': html.match(/<html[^>]*data-theme="([^"]+)"/)[1], 'data-neon': 'on' }
    const p = { dark: true, bar: html.match(/name="theme-color" content="([^"]+)"/)[1], attrs }
    const el = { classList: { remove: () => { p.dark = false }, toggle: (_c, on) => { p.dark = on } }, setAttribute: (k, v) => { attrs[k] = v }, dataset: { set theme(v) { attrs['data-theme'] = v }, set neon(v) { attrs['data-neon'] = v } } }
    p.document = { documentElement: el, querySelector: () => ({ setAttribute: (_k, v) => { p.bar = v } }) }
    return p
  }
  const looks = [null, '{', '{"theme":"constructor","neon":false,"at":5}', '{"theme":"synthwave"}', ...Object.keys(THEMES).flatMap((theme) => [true, false].map((neon) => JSON.stringify({ theme, neon, at: 5 })))]
  for (const look of looks) for (const mode of [null, 'dark', 'light']) {
    const localStorage = store({ [LOOK_KEY]: look, 'atomdip:theme': mode })
    const [first, app] = [page(), page()]
    runInNewContext(script, { document: first.document, localStorage })
    paintLook(readLook(localStorage), mode !== 'light', app.document)
    assert.deepEqual([first.attrs, first.dark, first.bar], [app.attrs, app.dark, app.bar], `${look} ${mode}`)
  }
  assert.deepEqual([barColor('synthwave', true), barColor('synthwave', false)], ['#12081F', LIGHT_BAR])
})
