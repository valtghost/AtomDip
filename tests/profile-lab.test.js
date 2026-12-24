// Modo prueba del perfil (dev/): solo pinta, no guarda, y no puede llegar a lo publicado.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { build, createServer } from 'vite'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { PRESETS, sampleBadges, sampleLevel, xpAt } from '../dev/sample.js'
import { BADGE_IDS } from '../src/lib/badges.js'
import { levelOf, rankOf } from '../src/lib/level.js'

const read = (dir) => readdirSync(new URL(dir, import.meta.url), { recursive: true }).map((f) => String(f).replaceAll('\\', '/')).filter((f) => /\.(?:jsx?|css)$/.test(f)).map((f) => [f, readFileSync(new URL(dir + f, import.meta.url), 'utf8')])
const lab = read('../dev/')
const src = read('../src/')

// Primero la compilación: createServer deja NODE_ENV=development en este proceso.
test('lo publicado no lleva nada del modo prueba, y una compilación que lo incluiría se detiene', async () => {
  const before = process.env.NODE_ENV
  const run = () => build({ logLevel: 'silent', build: { write: false } })
  try {
    delete process.env.NODE_ENV
    const { output } = await run()
    assert.ok(output.length >= 3)
    const marks = ['Modo prueba', 'Restaurar estado real', 'Perfil de ejemplo', 'Avance de ejemplo', 'Valor de ejemplo', 'profile-lab', 'lab-open', 'lab-chip', 'lab-bar']
    for (const m of marks) assert.ok(lab.some(([, t]) => t.includes(m)), m) // si cambian los textos, hay que cambiarlos aquí
    for (const f of output) {
      const text = f.type === 'chunk' ? f.code : String(f.source)
      for (const m of marks) assert.ok(!text.includes(m), `${f.fileName}: ${m}`)
      for (const id of f.moduleIds || []) assert.doesNotMatch(id.replaceAll('\\', '/'), /\/dev\/(?:index|ProfileLab|sample|lab)\./)
    }
    process.env.NODE_ENV = 'development'
    await assert.rejects(run(), /solo para desarrollo/)
  } finally {
    if (before === undefined) delete process.env.NODE_ENV
    else process.env.NODE_ENV = before
  }
})

test('una sola entrada, con import.meta.env.DEV; la app y las reglas reales no lo conocen', () => {
  const users = src.filter(([, t]) => /['"/]dev\/|profile-lab|ProfileLab/.test(t))
  assert.deepEqual(users.map(([f]) => f), ['main.jsx'])
  assert.match(users[0][1], /^if \(import\.meta\.env\.DEV\) import\('\.\.\/dev\/index\.jsx'\)$/m)
  assert.equal(users[0][1].match(/dev\/index/g).length, 1)
})

test('no toca datos: ni almacenamiento, ni red, ni nube, ni estado de la app; tampoco se activa por URL', () => {
  const allowed = new Set(['ProfileFrame.jsx', 'ProfileParts.jsx', 'Showcase.jsx', 'social/Hero.jsx', 'cloud/status.js', 'badges.js', 'dates.js', 'level.js', 'periods.js'])
  for (const [f, t] of lab) {
    assert.doesNotMatch(t, /localStorage|sessionStorage|indexedDB|fetch\(|supabase|location\b|URLSearchParams|import\.meta\.env|document\.cookie|<select/i, f)
    for (const [, from] of t.matchAll(/from '\.\.\/src\/(?:components|lib)\/([^']+)'/g)) assert.ok(allowed.has(from), `${f}: ${from}`)
    for (const [, v] of t.matchAll(/transition[\w-]*:\s*([^;]+)/g)) assert.match(v, /^(?:opacity|transform)/, f)
  }
})

test('valores de ejemplo: con la curva y los rangos reales', () => {
  assert.deepEqual(PRESETS.map((p) => levelOf(p.xp).level), [1, 15, 40, 75])
  for (const n of [1, 2, 15, 75, 100, 999]) for (const pct of [0, 1, 50, 99]) assert.deepEqual([levelOf(xpAt(n, pct)).level, levelOf(xpAt(n, pct)).pct], [n, pct])
  for (const p of PRESETS) {
    const l = sampleLevel(p.xp, p.badges)
    assert.equal(l.rank, rankOf(l.level))
    assert.equal(Object.values(l.parts).reduce((a, n) => a + n, 0), l.xp)
  }
  const some = sampleBadges(['gym'], '2026-01-01')
  assert.equal(some.length, BADGE_IDS.length)
  assert.deepEqual(some.filter((b) => b.on).map((b) => b.id), ['gym'])
})

test('cerrado, solo se ve el botón: la app real no cambia', async () => {
  const vite = await createServer({ server: { middlewareMode: true, ws: false, watch: null }, appType: 'custom', logLevel: 'silent', optimizeDeps: { noDiscovery: true, include: [] } })
  try {
    const { default: Lab } = await vite.ssrLoadModule('/dev/ProfileLab.jsx')
    const html = renderToStaticMarkup(createElement(Lab, { app: null }))
    assert.match(html, /^<button[^>]*>.*Modo prueba<\/button>$/)
  } finally {
    await vite.close()
  }
})
