// Fluidez: solo se animan opacity, transform y translate, en el CSS, en las clases y en las animaciones por código. Comprueba qué se
// anima, no los fotogramas por segundo: eso depende del dispositivo.
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import tailwind from '../tailwind.config.js'
import { slideFrames } from '../src/components/slide.js'
import { budget, MAX_LIVE } from '../src/lib/stage.js'

const ALLOWED = new Set(['opacity', 'transform', 'translate', 'none'])
const root = new URL('../src/', import.meta.url)
const css = readFileSync(new URL('index.css', root), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
const files = readdirSync(root, { recursive: true }).map((f) => String(f).replaceAll('\\', '/')).filter((f) => /\.jsx?$/.test(f)).map((f) => [f, readFileSync(new URL(f, root), 'utf8')])
// Separa por comas que no estén dentro de paréntesis.
const split = (v) => { let depth = 0; let out = ['']; for (const c of v) { if (c === '(') depth++; if (c === ')') depth--; if (c === ',' && !depth) out.push(''); else out[out.length - 1] += c } return out.map((x) => x.trim()) }

test('CSS: ninguna transición fuera de opacity y transform', () => {
  const found = [...css.matchAll(/(?:^|[\s;{])transition(?:-property)?:\s*([^;}]+)/g)]
  assert.ok(found.length > 10)
  for (const [, v] of found) for (const part of split(v)) assert.ok(ALLOWED.has(part.split(/\s/)[0]), v)
})

test('CSS: los fotogramas tampoco, ni hay will-change permanente ni desenfoque animado', () => {
  const frames = [...css.matchAll(/@keyframes [\w-]+ \{((?:[^{}]*\{[^{}]*\})*)\s*\}/g)]
  assert.ok(frames.length >= 4)
  assert.equal(frames.length, css.match(/@keyframes/g).length)
  for (const [, body] of frames) for (const [, prop] of body.matchAll(/([\w-]+)\s*:/g)) assert.ok(ALLOWED.has(prop), prop)
  assert.doesNotMatch(css, /will-change|filter:\s*blur/)
})

test('clases: sin transition-all, -colors, -shadow ni propiedades sueltas; tampoco en @apply', () => {
  for (const [name, text] of [...files, ['index.css', css]]) assert.doesNotMatch(text, /\btransition-(?:all|colors|shadow|\[)|\bwill-change-|\bduration-(?:[3-9]\d\d|1\d{3})\b/, name)
  const t = tailwind.theme.extend
  assert.deepEqual([t.transitionProperty.DEFAULT, t.transitionProperty.all, t.transitionDuration.DEFAULT], ['transform, opacity', 'transform, opacity', '200ms'])
})

test('código: lo que se anima con Web Animations también, y dura entre 160 y 220 ms', () => {
  const users = files.filter(([, t]) => /\.animate\(/.test(t))
  assert.deepEqual(users.map(([f]) => f).sort(), ['components/SlidingPill.jsx', 'lib/motion.js'])
  for (const [f, t] of files) if (/duration: \d+, easing/.test(t)) for (const [, ms] of t.matchAll(/duration: (\d+), easing/g)) assert.ok(ms >= 160 && ms <= 220, f)
  for (const f of slideFrames({ left: 0, width: 40 }, { left: 100, width: 60 })) assert.deepEqual(Object.keys(f).filter((k) => k !== 'offset'), ['transform'])
})

test('pastilla: sale de la caja anterior, se estira en el camino y acaba en la nueva', () => {
  const box = (f, to) => { const [, x, k] = f.transform.match(/translate3d\((.+?)px.*scaleX\((.+?)\)/); return [to.left + Number(x), Number(k) * to.width].map(Math.round) }
  for (const [a, b] of [[{ left: 0, width: 40 }, { left: 100, width: 60 }], [{ left: 100, width: 60 }, { left: 0, width: 40 }]]) {
    const [first, mid, last] = slideFrames(a, b).map((f) => box(f, b))
    assert.deepEqual([first, last], [[a.left, a.width], [b.left, b.width]])
    assert.ok(mid[1] > Math.max(a.width, b.width))
  }
})

test('estilo por elemento: nada para todos que se pueda poner una vez (cada recálculo lo multiplica por miles)', () => {
  assert.equal(tailwind.experimental.optimizeUniversalDefaults, true)
  assert.match(css, /body::selection/)
  assert.equal(css.match(/::selection/g).length, 2) // la general, solo dentro de @supports (Firefox y Safari)
})

test('barras: con scaleX, nunca cambiando el ancho', () => {
  assert.match(files.find(([f]) => f === 'components/Fill.jsx')[1], /scaleX\(/)
})

test('animaciones sin fin: solo dentro de [data-live], con fotogramas que existen, y pocas capas por elemento', () => {
  const names = new Set([...css.matchAll(/@keyframes ([\w-]+)/g)].map((m) => m[1]))
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*\banimation(?:-name)?:[^{}]*)\}/g)].map(([, sel, body]) => [sel.trim(), body])
  assert.ok(rules.length >= 12)
  for (const [sel, body] of rules) {
    for (const [, prop, v] of body.matchAll(/\banimation(-name)?:\s*([^;}]+)/g)) {
      const name = prop ? v.trim() : v.trim().split(/\s/)[0]
      if (name !== 'none') assert.ok(names.has(name), `${sel}: ${name}`)
      if (/infinite/.test(v)) assert.match(sel, /\[data-live\]/, sel)
    }
  }
  // Lo que se anima en un emblema: fx-out, fx-core y fx-spark; en un escudo, solo las alas; en la pirámide, solo su halo; en la esfera de Dipas, halo y dos órbitas; en Sonidos de Enfoque, tres barras. Nada dentro de un SVG.
  const live = new Set(rules.filter(([s]) => /\[data-live\]/.test(s) && !/\.fx,|> \*$|:nth-child/.test(s)).map(([s]) => s.split(' ').at(-1)))
  assert.deepEqual([...live].sort(), ['.eq-bar', '.fx-core', '.fx-out', '.fx-spark', '.orb-halo', '.orb-orbit', '.orb-ring', '.pyr-glow', '.rank-wings'])
  for (const [, t] of files) assert.doesNotMatch(t, /<(?:animate|animateTransform|animateMotion)\b/)
  assert.doesNotMatch(css, /filter:\s*drop-shadow/)
})

test('presupuesto: solo lo que se ve, con la pestaña visible y sin modal encima; seis a la vez y las imágenes aparte', () => {
  const on = (x = {}) => ({ seen: true, covered: false, free: false, ...x })
  assert.deepEqual(budget([on(), on({ seen: false }), on({ covered: true })], false), [true, false, false])
  assert.deepEqual(budget([on(), on({ free: true })], true), [false, false])
  const many = budget([...Array.from({ length: 9 }, () => on()), on({ free: true })], false)
  assert.deepEqual([many.filter(Boolean).length, many.at(-1), many[MAX_LIVE]], [MAX_LIVE + 1, true, false])
})

test('GIF: fuera de vista, su primer fotograma; en listas, siempre', () => {
  const get = (f) => files.find(([n]) => n === f)[1]
  assert.match(get('components/social/images.js'), /return gif && \(reduced \|\| still\) \? frame : full/)
  for (const f of ['components/ProfileView.jsx', 'components/social/PublicProfile.jsx']) assert.equal(get(f).match(/useImage\(.*, !onStage\)/g).length, 2, f)
  assert.match(get('components/social/Partners.jsx'), /useImage\(useRemote\(card\.avatar, download\), true\)/)
})

test('movimiento reducido: sin fuego, alas ni entradas; sin neón, sin halo', () => {
  const reduced = css.slice(css.indexOf('prefers-reduced-motion: reduce'))
  assert.match(reduced, /\.fade-up, \.finance-focus > :first-child::after, \.tier\[data-live\] \.fx, \.rank\[data-live\] \.rank-wings \{ animation: none !important; \}/)
  assert.match(reduced, /\.pyr\[data-live\] \.pyr-glow \{ animation: none; \}[\s\S]*\.pyr-lift \{ transition: none; \}/)
  assert.match(css, /:root\[data-neon="off"\] \.tier-halo \{ display: none; \}/)
})

const lum = (c) => c.map((x) => x / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)).reduce((s, x, i) => s + x * [0.2126, 0.7152, 0.0722][i], 0)
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05) }
test('emblemas y marcos: los tonos pedidos en oscuro y al menos 3:1 sobre la tarjeta en claro, oscuro y sin neón', () => {
  const vars = (re) => Object.fromEntries([...css.matchAll(re)].flatMap(([, b]) => [...b.matchAll(/--((?:tier|rank)-\d(?:-hi)?):\s*([\d ]+);/g)].map((m) => [m[1], m[2].split(' ').map(Number)])))
  const light = vars(/\n:root \{([^}]*--tier-1:[^}]*)\}/g)
  const dark = vars(/\n\.dark \{([^}]*--tier-1:[^}]*)\}/g)
  const matte = { ...dark, ...vars(/\n\.dark\[data-neon="off"\] \{([^}]*--tier-2:[^}]*)\}/g) }
  const hex = (c) => `#${c.map((n) => n.toString(16).padStart(2, '0')).join('')}`.toUpperCase()
  assert.deepEqual([1, 2, 3, 4].map((n) => hex(dark[`tier-${n}`])), ['#94A3B8', '#00F0FF', '#9D4EDD', '#FF2E63'])
  assert.equal(hex(dark['tier-4-hi']), '#FFB800')
  for (const [mode, set, bgs] of [['claro', light, [[255, 255, 255]]], ['oscuro', dark, [[15, 20, 32], [29, 16, 48], [27, 19, 22]]], ['mate', matte, [[18, 24, 22], [27, 19, 22], [29, 34, 43]]]]) {
    assert.equal(Object.keys(set).length, 22, mode)
    for (const [k, c] of Object.entries(set)) for (const bg of bgs) assert.ok(ratio(c, bg) >= 3, `${mode} ${k} ${ratio(c, bg).toFixed(2)}`)
  }
})
