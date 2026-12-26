// Paleta: los 8 colores, sus variables en index.css, la compatibilidad con lo guardado y el contraste.
import { readFileSync } from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { runInNewContext } from 'node:vm'
import { cachePaint, changeLook, colorsOf, DEFAULT_THEME, defaultLook, family, LOOK_KEY, mergeLook, OLD_BASE_KEY, PAINT_KEY, paintLook, readLook, themeIn, THEMES, validateLook } from '../src/lib/look.js'
import { PALETTES } from '../src/lib/palette.js'
import { COLOR_LABELS, colorOf, COLORS, colorText, DEFAULT_COLOR } from '../src/lib/habits.js'

const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
const block = (sel) => Object.fromEntries([...css.match(new RegExp(`(?:^|\\n)${sel} \\{([^}]*--accent:[^}]*)\\}`))[1].matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]))
const light = block(':root')
const dark = { ...light, ...block('\\.dark') }
// Las 16 combinaciones, como las ve el navegador: base, lo propio del tema en claro y, en oscuro, su paleta.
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
  const asked = {
    'cyber-cyan': '#07090F #0F1420 #00F0FF #00FFC8 #FF2E63', 'violet-pulse': '#0C0714 #160D26 #BC13FE #00F0FF #FF2E97',
    synthwave: '#12081F #1D1030 #FF6A00 #B620E0 #FF2E63', 'laser-green': '#0B0B0B #141714 #39FF14 #00FFC8 #FF5F1F',
    'jade-obsidian': '#0A0D0C #121816 #10B981 #34D399 #E63946', 'slate-amber': '#0F1115 #171B22 #E09F3E #52B788 #D64045',
    'nordic-steel': '#0D1117 #161D26 #58A6FF #3FB950 #F85149', 'charcoal-crimson': '#110C0E #1B1316 #D9777F #84A98C #C1121F',
  }
  assert.deepEqual(Object.keys(THEMES), Object.keys(asked))
  assert.equal(MODES.length, 16)
  for (const [id, mode, vars] of MODES) {
    const { dark: d, light: l, dipas } = THEMES[id]
    if (mode === 'oscuro') {
      assert.equal([d.bg, d.card, d.accent, d.ok, d.danger].join(' '), asked[id])
      assert.deepEqual(['ink-950', 'ink-900', 'frost', 'accent', 'ok', 'danger'].map((n) => hex(vars, n)), [d.bg, d.card, d.text, d.accent, d.ok, d.danger], id)
    } else assert.deepEqual(['slate-50', 'accent', 'ok', 'danger'].map((n) => hex(vars, n)), [l.bg, l.accent, l.ok, l.danger], id)
    assert.deepEqual(['dipas-from', 'dipas-to'].map((n) => hex(vars, n)), dipas, id)
  }
})

test('ningún tema deja ver tonos de otro: el oscuro repite lo que cambia el claro y los sobrios no heredan de Ciber Cian', () => {
  const onlyLight = ['slate-50', 'slate-100', 'slate-200'] // en oscuro no se usan
  const shared = ['dipas-from', 'dipas-to', 'dipas-end'] // iguales en claro y oscuro
  for (const id of Object.keys(THEMES).filter((k) => k !== DEFAULT_THEME)) {
    const [day, night] = [block(`:root\\[data-theme="${id}"\\]`), block(`\\.dark\\[data-theme="${id}"\\]`)]
    for (const k of Object.keys(day)) if (![...onlyLight, ...shared].includes(k)) assert.ok(k in night, `${id}: falta --${k} en oscuro`)
    if (THEMES[id].neon === 'on') continue
    const colors = ['accent', 'accent-hover', 'ok', 'danger', 'danger-hover', 'warn', 'info', 'dipas', 'dipas-text']
    for (const k of [...colors, 'slate-50', 'slate-100', 'slate-200', 'slate-300', 'dipas-from', 'dipas-to']) assert.ok(k in day, `${id}: falta --${k} en claro`)
    for (const k of [...colors, 'danger-text', 'on-accent', 'on-ok', 'on-danger', 'ink-950', 'ink-900', 'ink-800', 'ink-700', 'ink-600', 'frost', 'slate-300', 'slate-400']) assert.ok(k in night, `${id}: falta --${k} en oscuro`)
  }
  // El bloque oscuro va después del claro: empatan en especificidad.
  assert.ok(css.lastIndexOf(':root[data-theme="charcoal-crimson"]') < css.indexOf('.dark[data-theme="jade-obsidian"]'))
  assert.ok(css.lastIndexOf(':root[data-theme="laser-green"]') < css.indexOf('.dark[data-theme="violet-pulse"]'))
  for (const mode of ['oscuro', 'claro']) for (const n of ['accent', mode === 'claro' ? 'slate-50' : 'ink-950']) assert.equal(new Set(MODES.filter((m) => m[1] === mode).map((m) => hex(m[2], n))).size, 8, `${n} ${mode}`)
})

test('contraste AA (4,5:1) del texto en los ocho temas, en claro y oscuro', () => {
  for (const [id, mode, vars] of MODES) {
    const name = `${id} ${mode}`
    const night = mode === 'oscuro'
    const [page, card, raised] = night ? ['ink-950', 'ink-900', 'ink-800'].map((n) => rgb(vars, n)) : [rgb(vars, 'slate-50'), [255, 255, 255], rgb(vars, 'slate-100')]
    const aa = (fg, bg, what) => assert.ok(ratio(fg, bg) >= 4.5, `${name}: ${what} ${ratio(fg, bg).toFixed(2)}`)
    for (const t of ['accent', 'ok', 'danger', 'warn', 'info', 'dipas']) {
      const [c, text] = [rgb(vars, t), rgb(vars, vars[`${t}-text`] ? `${t}-text` : t)]
      for (const [bg, where] of [[page, 'el fondo'], [card, 'tarjeta']]) {
        aa(text, bg, `${t} sobre ${where}`)
        aa(text, over(c, bg, 0.1), `${t} sobre su tinte en ${where}`)
      }
      // formas (barras, casillas, puntos): 3:1
      assert.ok(ratio(t === 'danger' ? text : c, card) >= 3, `${name}: ${t} como forma`)
    }
    for (const t of ['accent', 'accent-hover', 'ok', 'danger', 'danger-hover']) aa(rgb(vars, `on-${t.replace('-hover', '')}`), rgb(vars, t), `texto sobre ${t}`)
    const [main, muted] = night ? [rgb(vars, 'frost'), rgb(vars, 'slate-400')] : [[30, 41, 59], rgb(vars, 'slate-500')]
    for (const bg of [page, card, raised]) { assert.ok(ratio(main, bg) >= 7, name); aa(muted, bg, 'texto secundario') }
    // botón de Dipas: negro sobre el degradado, hasta donde acaba el texto (84 % del ancho)
    const end = parseFloat(vars['dipas-end'])
    for (let x = 0; x <= 84; x += 2) aa([0, 0, 0], over(rgb(vars, 'dipas-to'), rgb(vars, 'dipas-from'), x / end), `Dipas en ${x} %`)
    // etiquetas del calendario: texto sobre el tinte del 12 %
    for (const k of Object.keys(COLORS)) for (const bg of [page, card]) aa(rgb(vars, `hue-${k}-text`), over(rgb(vars, `hue-${k}`), bg, 0.12), `etiqueta ${k}`)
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

test('familias: al cambiar de neón se pasa al tema del mismo puesto, ida y vuelta', () => {
  const [on, off] = [family('on'), family('off')]
  assert.deepEqual([on.length, off.length], [4, 4])
  on.forEach((id, i) => {
    const neon = changeLook(defaultLook(), { themeId: id }, 10)
    const matte = changeLook(neon, { neonMode: 'off' }, 20)
    assert.deepEqual([neon.neonMode, matte.themeId, matte.neonMode, matte.at], ['on', off[i], 'off', 20])
    assert.equal(changeLook(matte, { neonMode: 'on' }, 30).themeId, id)
    assert.equal(themeIn('off', off[i]), off[i])
    assert.equal(changeLook(neon, { themeId: off[i] }, 40).neonMode, 'off') // elegir un tema trae su familia
  })
})

test('apariencia guardada: lo dañado o incoherente se corrige siempre igual', () => {
  for (const raw of [null, '{', '[]', '"x"', '5', '{"theme":"synthwave"}', '{"themeId":"synthwave","neonMode":"on"}']) assert.deepEqual(readLook(store({ [LOOK_KEY]: raw })), defaultLook())
  const pick = (o) => { const l = validateLook({ at: 9, baseAt: 9, ...o }); return [l.baseMode, l.neonMode, l.themeId] }
  assert.deepEqual(pick({ themeId: 'synthwave', neonMode: 'off', baseMode: 'light' }), ['light', 'off', 'nordic-steel'])
  assert.deepEqual(pick({ themeId: 'slate-amber', neonMode: 'on' }), ['dark', 'on', 'violet-pulse'])
  assert.deepEqual(pick({ themeId: 'slate-amber', neonMode: 'x', baseMode: 'x' }), ['dark', 'off', 'slate-amber'])
  for (const themeId of ['neon-rosa', 'constructor', '__proto__', 5, null]) assert.deepEqual([pick({ themeId, neonMode: 'off' }), pick({ themeId })], [['dark', 'off', 'jade-obsidian'], ['dark', 'on', DEFAULT_THEME]])
})

test('lo guardado por la versión anterior se conserva: neón apagado pasa al tema sobrio del mismo puesto y el modo claro sigue', () => {
  const read = (look, base) => readLook(store({ [LOOK_KEY]: look && JSON.stringify(look), [OLD_BASE_KEY]: base }))
  family('on').forEach((theme, i) => {
    assert.deepEqual(read({ theme, neon: true, at: 5 }, 'dark'), { ...defaultLook(), themeId: theme, at: 5 })
    assert.deepEqual(read({ theme, neon: false, at: 5 }, 'light'), { baseMode: 'light', neonMode: 'off', themeId: family('off')[i], at: 5, baseAt: 1 })
  })
  assert.deepEqual(read(null, 'light'), { ...defaultLook(), baseMode: 'light', baseAt: 1 })
  assert.deepEqual(read(null, 'dark'), defaultLook())
  // Con el formato nuevo, la clave antigua ya no cuenta.
  assert.equal(read(changeLook(defaultLook(), { baseMode: 'dark' }, 7), 'light').baseMode, 'dark')
})

test('entre dispositivos gana la última elección, por separado para la base y el tema', () => {
  const a = changeLook(defaultLook(), { themeId: 'synthwave' }, 100)
  const b = changeLook(a, { neonMode: 'off' }, 50) // reloj atrasado: sigue siendo posterior
  assert.deepEqual([b.themeId, b.at, b.baseAt], ['nordic-steel', 101, 0])
  assert.deepEqual([mergeLook(a, b), mergeLook(b, a), mergeLook(a, defaultLook())], [b, b, a])
  const light = changeLook(a, { baseMode: 'light' }, 500)
  for (const m of [mergeLook(b, light), mergeLook(light, b)]) assert.deepEqual(m, { ...b, baseMode: 'light', baseAt: 500 })
  // Misma fecha, distinto valor: el resultado no depende del dispositivo.
  const c = { ...a, themeId: 'laser-green' }
  assert.deepEqual(mergeLook(a, c), mergeLook(c, a))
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
  const ids = [...Object.keys(THEMES), 'constructor', undefined, 5]
  const looks = [null, '{', '5', '"x"', 'null', '[]', '{"theme":"synthwave"}', '{"themeId":"synthwave","neonMode":"off","baseMode":"light"}',
    ...ids.flatMap((theme) => [true, false].map((neon) => JSON.stringify({ theme, neon, at: 5 }))),
    ...ids.flatMap((themeId) => ['on', 'off', 'x'].flatMap((neonMode) => ['dark', 'light', 'x', undefined].flatMap((baseMode) => [0, 5].map((baseAt) => JSON.stringify({ themeId, neonMode, baseMode, at: 5, baseAt })))))]
  for (const look of looks) for (const mode of [null, 'dark', 'light']) {
    const localStorage = store({ [LOOK_KEY]: look, [OLD_BASE_KEY]: mode })
    const [first, app] = [page(), page()]
    runInNewContext(script, { document: first.document, localStorage })
    paintLook(readLook(localStorage), app.document)
    assert.deepEqual([first.attrs, first.dark, first.bar], [app.attrs, app.dark, app.bar], `${look} ${mode}`)
  }
  // Paletas adicionales y temas propios: los tonos salen de la caché que deja la app.
  const style = () => { const s = []; s.setProperty = (k, v) => { if (!s.includes(k)) s.push(k); s[k] = v }; s.removeProperty = (k) => { s.splice(s.indexOf(k), 1); delete s[k] }; return s }
  const own = { id: 'my-abc12345', name: 'Mío', at: 5, colors: { bg: '#FFFFFF', card: '#F4F4F4', line: '#CCCCCC', text: '#111111', soft: '#444444', accent: '#0044AA', accent2: '#006633' } }
  for (const themeId of [...Object.keys(PALETTES), own.id]) for (const baseMode of ['dark', 'light']) {
    const data = {}
    const localStorage = { getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = v }, removeItem: (k) => { delete data[k] } }
    const look = validateLook({ themeId, baseMode, at: 5, baseAt: 5, themes: [own] })
    assert.equal(look.themeId, themeId)
    data[LOOK_KEY] = JSON.stringify(look)
    cachePaint(look, localStorage)
    const [first, app] = [page(), page()]
    for (const p of [first, app]) p.document.documentElement.style = style()
    runInNewContext(script, { document: first.document, localStorage })
    paintLook(look, app.document)
    const vars = (p) => { const s = p.document.documentElement.style; return Object.fromEntries([...s].map((k) => [k, s[k]])) }
    assert.deepEqual([first.attrs, first.dark, first.bar, vars(first)], [app.attrs, app.dark, app.bar, vars(app)], `${themeId} ${baseMode}`)
    assert.ok(Object.keys(vars(app)).length > 40)
    // Una caché manipulada no mete CSS, y al volver a un tema base no queda ningún tono.
    data[PAINT_KEY] = JSON.stringify({ ...JSON.parse(data[PAINT_KEY]), vars: { '--accent': 'red;}', background: '1 2 3', '--ok': '1 2 3' } })
    const bad = page()
    bad.document.documentElement.style = style()
    runInNewContext(script, { document: bad.document, localStorage })
    assert.deepEqual(vars(bad), { '--ok': '1 2 3' })
    paintLook(defaultLook(), app.document)
    cachePaint(defaultLook(), localStorage)
    assert.deepEqual([vars(app), data[PAINT_KEY]], [{}, undefined])
  }
  assert.equal(colorsOf({ themeId: 'synthwave', baseMode: 'light' }).bg, '#FEF7F1')
})
