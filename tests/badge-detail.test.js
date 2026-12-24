// Las insignias son botones que abren su detalle: con progreso y fecha en el perfil propio, y solo nombre y regla en el de otra persona.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createServer } from 'vite'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { BADGES } from '../src/lib/badges.js'

let server
const root = new URL('..', import.meta.url).pathname.replace(/^\/(\w:)/, '$1')
before(async () => { server = await createServer({ root, logLevel: 'silent', server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] } }) })
after(() => server.close())
const load = (f) => server.ssrLoadModule(`/src/components/${f}`)
const src = (f) => readFileSync(new URL(`../src/components/${f}`, import.meta.url), 'utf8')

// Pinta el componente y devuelve sus botones, con sus manejadores.
function buttons(Component, props) {
  let tree
  const html = renderToStaticMarkup(createElement(() => (tree = Component(props))))
  const found = []
  const walk = (n) => { if (Array.isArray(n)) n.forEach(walk); else if (n && typeof n === 'object') { if (n.type === 'button') found.push(n.props); walk(n.props?.children) } }
  walk(tree)
  return { html, found }
}

test('barra compacta: cada insignia es un botón con nombre que abre la suya', async () => {
  const { BadgeBar } = await load('Showcase.jsx')
  const opened = []
  const { found } = buttons(BadgeBar, { ids: ['gym', 'nourish'], onOpen: (id) => opened.push(id) })
  assert.deepEqual(found.map((b) => [b.type, b['aria-haspopup'], b['aria-label']]).sort(), [['button', 'dialog', 'Buen combustible'], ['button', 'dialog', 'Gym bro']])
  found.forEach((b) => b.onClick())
  assert.deepEqual(opened.sort(), ['gym', 'nourish'])
  // Dentro de otro botón (la lista de socios) no hay botones anidados.
  assert.doesNotMatch(buttons(BadgeBar, { ids: ['gym'], plain: true }).html, /<button/)
})

test('catálogo: todas son botones, también las bloqueadas', async () => {
  const { Badges } = await load('ProfileParts.jsx')
  const html = renderToStaticMarkup(createElement(Badges, { badges: BADGES.map((b) => ({ ...b, on: '', value: 0, goal: 1, pct: 0, text: '0 de 1.' })) }))
  assert.equal(html.match(/<button[^>]*aria-haspopup="dialog"/g).length, BADGES.length)
})

test('detalle propio: regla exacta, estado, progreso y fecha solo si la hay', async () => {
  const { BadgeDetail } = await load('BadgeModal.jsx')
  const b = BADGES.find((x) => x.id === 'nourish')
  const show = (own) => renderToStaticMarkup(createElement(BadgeDetail, { b, own }))
  const locked = show({ on: '', pct: 35, text: '7 de 20 días.' })
  assert.ok(locked.includes(b.how))
  assert.match(locked, /Bloqueada/)
  assert.match(locked, /aria-valuenow="35"[\s\S]*7 de 20 días/)
  assert.doesNotMatch(locked, /Ganada el/)
  const won = show({ on: '2026-12-01', pct: 100, text: 'x' })
  assert.match(won, /Desbloqueada[\s\S]*Ganada el .*2026/)
  assert.doesNotMatch(won, /progressbar/)
})

test('detalle ajeno: ni fecha, ni progreso, ni nada que no fuera ya público', async () => {
  const { BadgeDetail } = await load('BadgeModal.jsx')
  for (const b of BADGES) {
    const html = renderToStaticMarkup(createElement(BadgeDetail, { b }))
    assert.ok(html.includes('Desbloqueada') && !/progressbar|Ganada el|Tu avance|XP/.test(html.replace(b.how.replace(/&/g, '&amp;'), '')), b.id)
  }
  assert.match(src('social/PublicProfile.jsx'), /<BadgeModal id=\{badge\} onClose=/) // sin `own`
})

test('el modal retiene el foco, lo devuelve al cerrar y Escape cierra solo el de arriba', () => {
  const top = src('TopModal.jsx')
  assert.match(top, /root\.inert = true/)
  assert.match(top, /root\.inert = false[\s\S]*from\.focus/)
  assert.match(src('finance/Modal.jsx'), /\.at\(-1\) !== box\.current\) return/)
})
