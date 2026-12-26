// Paletas adicionales y temas del usuario: validación estricta, contraste de todos los tonos calculados, guardar, renombrar, duplicar, borrar,
// unión entre dispositivos y que los ocho temas de siempre no cambien.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { changeLook, colorsOf, defaultLook, family, LOOK_KEY, mergeLook, modeOf, paletteOf, readLook, removeTheme, sameLook, THEMES, validateLook } from '../src/lib/look.js'
import { addThemes, cleanThemes, dropTheme, MAX_NAME, MAX_THEMES, newId, ownTheme, ownThemes, saveTheme } from '../src/lib/ownThemes.js'
import { cleanColors, COLOR_KEYS, contrast, FIXED, fixColors, isLegible, modeOfColors, PALETTES, ratio, tokensOf } from '../src/lib/palette.js'
import { buildDoc, parseRow, toRow } from '../src/lib/cloud/document.js'

const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
const set = (...list) => Object.fromEntries(COLOR_KEYS.map((k, i) => [k, list[i]]))
const NIGHT = set('#101418', '#1A2027', '#303840', '#F0F4F8', '#A5B0BA', '#E0A030', '#60C090')
const DAY = set('#FAFAF5', '#FFFFFF', '#DDDDCC', '#202020', '#505050', '#8A4F24', '#2D6B50')
const make = (look, name, colors, now, id) => { const r = saveTheme(look, { id, name, colors }, now); assert.equal(r.error, undefined); return [{ ...look, themes: r.themes }, r.id] }

// Azar con semilla: siempre los mismos casos.
const random = (seed) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296 }
const rnd = random(7)
const anyHex = () => `#${Array.from({ length: 3 }, () => Math.floor(rnd() * 256).toString(16).padStart(2, '0')).join('')}`.toUpperCase()
const WILD = [set(...Array(7).fill('#000000')), set(...Array(7).fill('#FFFFFF')), set(...Array(7).fill('#777777')), set('#000000', '#FFFFFF', '#000000', '#000000', '#FFFFFF', '#000000', '#FFFFFF'), ...Array.from({ length: 300 }, () => set(...Array.from({ length: 7 }, anyHex)))]
const CURATED = Object.entries(PALETTES).flatMap(([id, p]) => [[`${id} oscuro`, p.dark], [`${id} claro`, p.light]])

test('paletas adicionales: cinco, con noche y día, legibles tal como están escritas', () => {
  assert.deepEqual(Object.values(PALETTES).map((p) => p.name), ['Obsidian Gold', 'Alpine Slate', 'Botanical Moss', 'Sandstone', 'Nordic Ice'])
  for (const [name, c] of CURATED) {
    assert.deepEqual(contrast(c).filter((x) => !x.ok), [], name)
    assert.deepEqual(fixColors(c), c, name)
    assert.equal(modeOfColors(c), name.endsWith('oscuro') ? 'dark' : 'light')
  }
  for (const id of Object.keys(PALETTES)) assert.ok(!Object.hasOwn(THEMES, id))
})

test('contraste: con cualquier color, todo lo que se pinta se lee', () => {
  const over = (c, bg, a) => c.map((x, i) => x * a + bg[i] * (1 - a))
  for (const [name, colors] of [...CURATED, ...WILD.map((c, i) => [`azar ${i}`, c])]) {
    const vars = tokensOf(colors)
    const v = (n) => vars[`--${n}`].split(' ').map(Number)
    const night = modeOfColors(colors) === 'dark'
    const [bg, card, raised, fill, main, soft] = (night ? ['ink-950', 'ink-900', 'ink-800', 'ink-700', 'frost', 'slate-400'] : ['slate-50', 'paper', 'slate-100', 'slate-200', 'slate-800', 'slate-500']).map(v)
    const least = (fg, on, min, what) => { for (const s of on) assert.ok(ratio(fg, s) >= min, `${name}: ${what} ${ratio(fg, s).toFixed(2)}`) }
    for (const [t, what] of [[main, 'texto'], [soft, 'secundario']]) least(t, [bg, card, raised, fill], 4.5, what)
    for (const t of ['accent', 'ok', 'danger', 'dipas']) {
      least(v(t), [bg, card], 3, t)
      least(v(`${t}-text`), [bg, card, raised, over(v(t), bg, 0.1), over(v(t), card, 0.1)], 4.45, `${t} como texto`)
    }
    for (const t of ['warn', 'info']) least(v(t), [bg, card, raised], 4.5, t)
    for (const t of ['accent', 'accent-hover', 'ok', 'danger', 'danger-hover']) least(v(`on-${t.replace('-hover', '')}`), [v(t)], 4.5, `texto sobre ${t}`)
    for (const k of Object.keys(FIXED.dark)) least(v(k), [bg, card], 3, k)
    for (const k of Object.keys(FIXED.dark).filter((x) => x.startsWith('hue-'))) least(v(`${k}-text`), [bg, card], 4.5, `${k} como texto`)
    for (let x = 0; x <= 1; x += 0.05) least([0, 0, 0], [over(v('dipas-to'), v('dipas-from'), x)], 4.5, `botón de Dipas en ${x}`)
    for (const value of Object.values(vars)) assert.match(value, /^\d{1,3} \d{1,3} \d{1,3}$/)
    assert.ok(isLegible(fixColors(colors)), name)
    assert.deepEqual(fixColors(fixColors(colors)), fixColors(colors), name)
  }
  const bad = set('#101418', '#1A2027', '#303840', '#22282E', '#A5B0BA', '#E0A030', '#60C090')
  assert.deepEqual(contrast(bad).filter((x) => !x.ok).map((x) => x.id), ['text'])
})

test('las copias de los tonos fijos coinciden con index.css y todo lo calculado existe allí', () => {
  const all = (sel) => Object.assign({}, ...[...css.matchAll(new RegExp(`(?:^|\\n)${sel} \\{([^}]*)\\}`, 'g'))].map((x) => Object.fromEntries([...x[1].matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]))))
  const day = all(':root')
  const night = { ...day, ...all('\\.dark'), ...all('\\.dark\\[data-neon="off"\\]') } // sin neón, como estas paletas
  for (const [k, v] of Object.entries(FIXED.light)) assert.equal(day[k], v, `claro ${k}`)
  for (const [k, v] of Object.entries(FIXED.dark)) assert.equal(night[k], v, `oscuro ${k}`)
  for (const c of [NIGHT, DAY]) for (const k of Object.keys(tokensOf(c))) assert.ok(k.slice(2) in night, k)
  // Lo que ahora es variable vale lo mismo que antes en los ocho temas.
  assert.deepEqual([day.paper, day['slate-600'], day['slate-700'], day['slate-800'], day['slate-900']], ['255 255 255', '71 85 105', '51 65 85', '30 41 59', '15 23 42'])
  assert.deepEqual([day.line, night.line], ['var(--slate-200)', 'var(--ink-700)'])
})

test('solo entran colores hexadecimales exactos', () => {
  assert.deepEqual(cleanColors({ ...NIGHT, bg: '#abcdef', extra: 'x' }), { ...NIGHT, bg: '#ABCDEF' })
  for (const bg of ['red', '#FFF', '#12345', '#1234567', '#12345G', '#123456;}', ' #123456', '#123456\n', 'url(x)', 'var(--x)', 5, null, undefined, ['#123456']]) assert.equal(cleanColors({ ...NIGHT, bg }), null, String(bg))
  for (const raw of [null, [], 'x', {}]) assert.equal(cleanColors(raw), null)
  const themes = cleanThemes([{ id: 'my-abc12345', name: 'x', colors: { ...NIGHT, line: 'red;background:url(//x)' }, at: 1 }, { id: '__proto__', name: 'x', colors: NIGHT, at: 1 }, { id: 'jade-obsidian', name: 'x', colors: NIGHT, at: 1 }, { id: 'my-abc12346', name: ' \n\u202e ', colors: NIGHT }, null, 5])
  assert.deepEqual(themes, [])
  const [t] = cleanThemes([{ id: 'my-abc12345', name: `  A\u0000\u202eb  ${'c'.repeat(99)}`, colors: NIGHT, at: -3, extra: 1 }])
  assert.deepEqual([Object.keys(t), [...t.name].length, t.name.slice(0, 4), t.at], [['id', 'name', 'colors', 'at'], MAX_NAME, 'A b ', 0])
  assert.match(newId(), /^my-[a-z0-9]{6,24}$/)
})

test('crear, aplicar, editar, renombrar, duplicar y borrar, sin tocar los temas base', () => {
  const before = JSON.stringify(THEMES)
  const base = changeLook(defaultLook(), { themeId: 'laser-green' }, 10)
  let [look, id] = make(base, ' Tarde ', NIGHT, 100)
  assert.deepEqual([look.themeId, ownTheme(look, id).name], ['laser-green', 'Tarde'])
  look = changeLook(look, { themeId: id }, 101)
  assert.deepEqual([look.themeId, look.neonMode, modeOf(look), paletteOf(look), colorsOf(look).bg], [id, 'off', 'dark', NIGHT, NIGHT.bg])
  ;[look] = make(look, 'Mañana', DAY, 50, id) // reloj atrasado: sigue siendo posterior
  assert.deepEqual([ownTheme(look, id).name, ownTheme(look, id).at, modeOf(look), look.baseMode], ['Mañana', 101, 'light', 'dark'])
  const [two, copy] = make(look, 'Mañana (copia)', DAY, 200)
  assert.notEqual(copy, id)
  assert.deepEqual(ownThemes(removeTheme(two, copy, 300)).map((x) => x.id), [id])
  assert.equal(removeTheme(two, copy, 300).themeId, id) // borrar otro no cambia el que se ve
  const gone = removeTheme(two, id, 300)
  assert.deepEqual([gone.themeId, gone.neonMode, ownThemes(gone).map((x) => x.id)], [family('off')[0], 'off', [copy]])
  assert.deepEqual([saveTheme(look, { name: '  ', colors: DAY }).error, saveTheme(look, { name: 'x', colors: { ...DAY, bg: 'red' } }).error], ['name', 'colors'])
  let many = defaultLook()
  for (let i = 0; i < MAX_THEMES; i++) [many] = make(many, `T${i}`, DAY, 1000 + i)
  assert.equal(saveTheme(many, { name: 'uno más', colors: DAY }, 5000).error, 'full')
  assert.equal(saveTheme(many, { id: ownThemes(many)[0].id, name: 'cambio', colors: DAY }, 5000).error, undefined)
  assert.equal(JSON.stringify(THEMES), before)
  // De una paleta sin neón a Neón y vuelta
  const gold = changeLook(base, { themeId: 'obsidian-gold' }, 400)
  assert.deepEqual([gold.neonMode, changeLook(gold, { neonMode: 'on' }, 401).themeId, changeLook(gold, { baseMode: 'light' }, 402).themeId], ['off', 'cyber-cyan', 'obsidian-gold'])
})

test('persistencia: se guarda, se lee igual y lo dañado no deja la app sin tema', () => {
  let [look, id] = make(defaultLook(), 'Mío', NIGHT, 100)
  look = changeLook(look, { themeId: id }, 101)
  const store = { getItem: (k) => (k === LOOK_KEY ? JSON.stringify(look) : null) }
  assert.deepEqual(readLook(store), look)
  assert.deepEqual(validateLook({ ...look, themes: [] }).themeId, 'jade-obsidian')
  assert.deepEqual(validateLook({ ...look, themes: [{ ...look.themes[0], colors: { ...NIGHT, text: 'x' } }] }).themeId, 'jade-obsidian')
  assert.equal('themes' in defaultLook(), false)
})

test('entre dispositivos: se unen, gana la última edición y lo borrado no vuelve', () => {
  const [a, idA] = make(defaultLook(), 'A', NIGHT, 100)
  const [b, idB] = make(defaultLook(), 'B', DAY, 101)
  const both = mergeLook(a, b)
  assert.deepEqual(ownThemes(both).map((x) => x.id).sort(), [idA, idB].sort())
  assert.ok(sameLook(both, mergeLook(b, a)) && !sameLook(both, a))
  const [edited] = make(both, 'A2', DAY, 500, idA)
  assert.equal(ownTheme(mergeLook(both, edited), idA).name, 'A2')
  // Borrado en uno, editado después en el otro: gana el borrado, también si se vuelve a mezclar con uno antiguo.
  const deleted = { ...both, themes: dropTheme(both, idA, 200) }
  for (const m of [mergeLook(deleted, edited), mergeLook(edited, deleted), mergeLook(mergeLook(deleted, edited), a)]) assert.equal(ownTheme(m, idA), undefined)
  // El que lo tenía puesto pasa a un tema base al llegar el borrado.
  const using = changeLook(both, { themeId: idA }, 900)
  assert.equal(mergeLook(using, deleted).themeId, 'jade-obsidian')
})

test('nube y respaldo: viajan con la apariencia, nunca al perfil público, y al importar se añaden sin repetir', () => {
  const [look, id] = make(defaultLook(), 'Privado', NIGHT, 100)
  const doc = buildDoc({ look })
  const back = parseRow(JSON.parse(JSON.stringify(toRow(doc))))
  assert.equal(ownTheme(back.look, id).name, 'Privado')
  const evil = JSON.parse(JSON.stringify(toRow(doc)))
  evil.look.themes[0].colors.bg = '#000;} body{display:none'
  assert.equal(parseRow(evil).look.themes, undefined)
  assert.doesNotMatch(readFileSync(new URL('../src/lib/social/card.js', import.meta.url), 'utf8'), /ownThemes|look\.js|themes/)

  const file = ownThemes(look)
  assert.equal(addThemes(look, file, 500).added, 0)
  const fresh = addThemes(defaultLook(), file, 500)
  assert.deepEqual([fresh.added, fresh.themes[0].id], [1, id])
  const again = addThemes({ ...look, themes: dropTheme(look, id, 200) }, file, 500)
  assert.equal(again.added, 1)
  assert.deepEqual(ownThemes(again).map((x) => [x.name, x.id === id]), [['Privado', false]])
  assert.equal(addThemes(defaultLook(), 'x').added, 0)
})
