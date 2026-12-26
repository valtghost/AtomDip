// Cursor propio: estilos, cuándo manda el del sistema y que el nativo nunca desaparezca sin que el otro esté pintado.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { chooseCursor, cleanCursor, CURSORS, DENSE, effectiveCursor, mountCursor, NATIVE, QUERIES, toggleCursor, whySystem } from '../src/lib/cursor.js'

const MOUSE = { fine: true, reduced: false, forced: false }

test('cinco estilos, con el anillo por defecto y lo desconocido corregido', () => {
  assert.deepEqual(CURSORS, ['ring', 'dot-halo', 'reticle', 'pill-magnet', 'system'])
  for (const x of [undefined, null, 'x', { style: 'constructor' }, { style: 5 }]) assert.deepEqual(cleanCursor(x), { style: 'ring' })
  for (const style of CURSORS) assert.deepEqual([cleanCursor({ style }).style, effectiveCursor(style, MOUSE)], [style, style])
})

test('táctil, movimiento reducido y contraste forzado: el del sistema, y se dice por qué', () => {
  assert.equal(QUERIES.fine, '(hover: hover) and (pointer: fine)')
  for (const [env, why] of [[{ fine: false }, 'touch'], [{ reduced: true }, 'reduced'], [{ forced: true }, 'forced']]) {
    assert.equal(whySystem({ ...MOUSE, ...env }), why)
    for (const style of CURSORS) assert.equal(effectiveCursor(style, { ...MOUSE, ...env }), 'system')
  }
  assert.equal(whySystem(MOUSE), '')
})

test('opción rápida: del propio al del sistema y de vuelta al mismo, también tras guardar y desde Ajustes', () => {
  const save = (x) => cleanCursor(JSON.parse(JSON.stringify(x)))
  const off = save(toggleCursor({ style: 'reticle' }))
  assert.deepEqual(off, { style: 'system', last: 'reticle' })
  assert.deepEqual(save(toggleCursor(off)), { style: 'reticle' })
  assert.deepEqual(save(toggleCursor({ style: 'system' })), { style: 'ring' })
  assert.deepEqual(save(chooseCursor(chooseCursor({ style: 'dot-halo' }, 'system'), 'system')), { style: 'system', last: 'dot-halo' })
  assert.deepEqual(cleanCursor({ style: 'system', last: 'x' }), { style: 'system' })
})

// ---------- Seguimiento, con una ventana simulada ----------

function el(hits = [], rect) {
  const attrs = new Set()
  return {
    attrs, style: {}, measured: 0,
    closest(s) { return hits.some((h) => (h === 'native' ? s === NATIVE : s !== NATIVE && s.includes(h))) ? this : null },
    getBoundingClientRect() { this.measured++; return rect },
    setAttribute: (k) => attrs.add(k), removeAttribute: (k) => attrs.delete(k), toggleAttribute: (k, on) => (on ? attrs.add(k) : attrs.delete(k)),
  }
}
function stage(style) {
  const target = () => { const on = new Map(); return { on, addEventListener: (t, fn) => on.set(t, fn), removeEventListener: (t) => on.delete(t) } }
  const html = el()
  const doc = Object.assign(target(), { documentElement: html })
  let frames = []
  let now = 0
  const win = Object.assign(target(), { document: doc, performance: { now: () => now }, requestAnimationFrame: (fn) => frames.push(fn), cancelAnimationFrame: () => { frames = [] } })
  const parts = { root: el(), lead: el(), trail: el() }
  const stop = mountCursor(parts, style, win)
  const frame = () => { now += 16; const list = frames; frames = []; list.forEach((fn) => fn(now)); return list.length }
  const move = (x, y, over = el(), pointerType = 'mouse') => doc.on.get('pointermove')({ clientX: x, clientY: y, target: over, pointerType })
  return { ...parts, html, doc, win, stop, frame, move, hidden: () => html.attrs.has('data-cursor'), waiting: () => frames.length }
}

test('el nativo se oculta solo cuando el propio ya está pintado en su sitio', () => {
  const s = stage('ring')
  assert.equal(s.hidden(), false)
  s.move(10, 20)
  assert.equal(s.hidden(), false)
  s.frame()
  assert.deepEqual([s.hidden(), s.root.attrs.has('data-on'), s.lead.style.transform], [true, true, 'translate3d(10.0px, 20.0px, 0)'])
  assert.equal(s.waiting(), 0) // quieto: ningún fotograma pendiente
})

test('vuelve al salir de la ventana, al arrastrar, con el dedo, al ocultar la pestaña, con un error y al desmontar', () => {
  const ways = [
    (s) => s.doc.on.get('pointerout')({ relatedTarget: null }), (s) => s.win.on.get('blur')({ target: s.win }), (s) => s.doc.on.get('dragstart')({}), (s) => s.doc.on.get('visibilitychange')({}),
    (s) => s.move(1, 1, el(), 'touch'), (s) => s.move(1, 1, el(), 'pen'), (s) => s.stop(),
    (s) => { s.lead.style = null; s.move(5, 5); s.frame() },
  ]
  for (const way of ways) {
    const s = stage('dot-halo')
    s.move(10, 10)
    s.frame()
    assert.equal(s.hidden(), true)
    way(s)
    assert.deepEqual([s.hidden(), s.root.attrs.has('data-on'), s.waiting()], [false, false, 0], way.toString())
  }
  const s = stage('ring')
  s.stop()
  assert.equal(s.doc.on.size + s.win.on.size, 0)
})

test('sobre campos de texto y demás cursores útiles el propio se quita, y vuelve al salir', () => {
  const s = stage('ring')
  s.move(1, 1)
  s.frame()
  s.move(2, 2, el(['native']))
  assert.equal(s.root.attrs.has('data-on'), false)
  s.move(3, 3, el(['button']))
  s.frame()
  assert.deepEqual([s.root.attrs.has('data-on'), s.root.attrs.has('data-over')], [true, true])
})

test('sobre texto suelto y en zonas densas se encoge; en un botón aislado, no', () => {
  const s = stage('ring')
  const small = (over) => { s.move(1, 1, over); s.frame(); return s.root.attrs.has('data-small') }
  const text = Object.assign(el(), { childNodes: [{ nodeType: 3, data: ' Leer ' }] })
  assert.deepEqual([small(text), small(Object.assign(el(), { childNodes: [{ nodeType: 3, data: '  ' }] })), small(el(['button'])), small(el(['.habit-list'])), small(el())], [true, false, false, true, false])
  for (const c of ['.rows', '.habit-list', '.calendar-scroll', '.icon-btn', '[data-menu]', '[role="listbox"]']) assert.ok(DENSE.includes(c), c)
})

test('al seleccionar texto manda el del sistema hasta soltar; arrastrar desde un botón no es seleccionar', () => {
  const s = stage('ring')
  const fire = (type, over, buttons) => s.doc.on.get(type)({ type, clientX: 5, clientY: 5, target: over, pointerType: 'mouse', button: 0, buttons })
  const run = (from) => { fire('pointerdown', from, 1); s.frame(); fire('pointermove', el(), 1); s.frame(); return s.hidden() }
  assert.equal(run(el()), false)
  fire('pointerup', el(), 0)
  s.move(6, 6)
  s.frame()
  assert.equal(s.hidden(), true)
  assert.equal(run(el(['native'])), false) // empieza en un campo y sigue fuera de él
  s.move(7, 7) // el botón se soltó fuera de la ventana: no llegó el pointerup
  s.frame()
  assert.equal(s.hidden(), true)
  assert.equal(run(el(['button'])), true)
})

test('el anillo con retardo alcanza el punto y se para; el magnético mide el botón una sola vez', () => {
  const s = stage('dot-halo')
  s.move(0, 0)
  s.frame()
  s.move(100, 0)
  s.frame()
  assert.equal(s.lead.style.transform, 'translate3d(100.0px, 0.0px, 0)') // el punto, siempre exacto
  assert.notEqual(s.trail.style.transform, s.lead.style.transform)
  let n = 0
  while (s.frame()) assert.ok(++n < 60)
  assert.equal(s.trail.style.transform, s.lead.style.transform)

  const m = stage('pill-magnet')
  const cta = el(['.btn-primary'], { left: 100, top: 100, width: 100, height: 40 })
  for (let i = 0; i < 8; i++) { m.move(110 + i, 105, cta); m.frame() }
  while (m.frame());
  assert.equal(cta.measured, 1)
  assert.ok(m.root.attrs.has('data-cta'))
  assert.deepEqual([m.lead.style.transform, m.trail.style.transform], ['translate3d(117.0px, 105.0px, 0)', 'translate3d(130.2px, 111.0px, 0)'])
})

test('el foco que pasa de un campo a otro no lo apaga: quitarlo recalcula el estilo de toda la página', () => {
  const s = stage('ring')
  s.move(10, 20)
  s.frame()
  s.win.on.get('blur')({ target: el() })
  assert.ok(s.hidden())
})

test('index.css: mismas excepciones que el código, sin filtros y sin capturar clics', () => {
  const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8')
  const rule = css.match(/html\[data-cursor\], html\[data-cursor\] :is\([^)]+\):not\((.+)\) \{ cursor: none !important; \}/)[1]
  assert.ok(rule.startsWith(NATIVE), rule)
  assert.match(css, /\.cur \{[^}]*pointer-events: none/)
  assert.doesNotMatch(css.slice(css.indexOf('.cur {'), css.indexOf('.cur-demo')), /filter|animation(?!: none)/)
  assert.equal(css.match(/cursor: none/g).length, 1)
  // Un cursor propio nuevo tiene que estar en la regla (o en las excepciones): si no, se verían los dos.
  const own = css.match(/html\[data-cursor\] :is\(([^)]+)\)/)[1]
  for (const f of readdirSync(new URL('../src', import.meta.url), { recursive: true }).filter((f) => f.endsWith('.jsx'))) {
    for (const [c] of readFileSync(new URL(`../src/${f.replaceAll('\\', '/')}`, import.meta.url), 'utf8').matchAll(/\bcursor-(?!wrap)[a-z-]+/g)) assert.ok(own.includes(`.${c}`) || NATIVE.includes(`.${c}`), `${f}: ${c}`)
  }
})
