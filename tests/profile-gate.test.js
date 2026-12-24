// El Perfil pide cuenta: sin sesión se ve el alta, no un perfil vacío. El resto de la app sigue sin cuenta.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createServer } from 'vite'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { checkCredentials, profileAccess } from '../src/lib/cloud/auth.js'
import { AUTH_KEY, createLocal } from '../src/lib/cloud/local.js'
import { signupHandle } from '../src/lib/social/username.js'

const user = { id: 'u', email: 'a@b.co' }

test('quién abre el Perfil', () => {
  const is = (x) => profileAccess({ available: true, user: null, entering: false, sync: { phase: 'off', choice: null }, ...x })
  assert.equal(is({}), 'locked')
  assert.equal(is({ entering: true }), 'loading') // volviendo del correo: ni formulario ni perfil todavía
  assert.equal(is({ user }), 'open')
  assert.equal(is({ user, sync: { phase: 'pending', error: 'network', choice: null } }), 'open') // sin conexión no se queda fuera
  assert.equal(is({ user, sync: { phase: 'choice', choice: { kind: 'foreign' } } }), 'choice')
  assert.equal(is({ user, sync: { phase: 'choice', choice: { kind: 'first' } } }), 'open')
  assert.equal(is({ available: false }), 'local')
})

test('sin sesión: crear cuenta con @username, nombre para Dipas y moneda; quien ya tuvo cuenta aquí, iniciar sesión', async () => {
  const vite = await createServer({ server: { middlewareMode: true, ws: false, watch: null }, appType: 'custom', logLevel: 'silent', optimizeDeps: { noDiscovery: true, include: [] } })
  try {
    const { default: Gate } = await vite.ssrLoadModule('/src/components/ProfileGate.jsx')
    const html = (access, cloud = {}) => renderToStaticMarkup(createElement(Gate, { access, cloud, moneyIn: '', profile: { name: 'Ana', level: { level: 4, xp: 900 }, saveName: () => ({ ok: true }) } }))
    const signup = html('locked')
    assert.match(signup, /autoComplete="new-password"|autocomplete="new-password"/)
    assert.match(signup, /Tu @username \(único\)/)
    assert.match(signup, /llame Dipas/)
    assert.match(signup, /value="Ana"/)
    assert.match(signup, /nivel 4/)
    assert.match(signup, /no se borra/)
    assert.ok(!/Insignias<|Rachas<|Cambiar tu nombre/.test(signup)) // nada del perfil
    assert.match(html('locked', { known: true }), /autoComplete="current-password"|autocomplete="current-password"/)
    assert.ok(!/<form/.test(html('loading')))
    assert.match(html('choice'), /Elegir qué datos usar/)
  } finally {
    await vite.close()
  }
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
  assert.match(app, /id === 'profile' && !inside && <ProfileGate/)
  assert.match(app, /id === 'profile' && inside && <ProfileView/)
})

test('alta: el @username se valida antes de enviar; viaja con la cuenta y solo si vale', () => {
  const form = { email: 'a@b.co', password: 'una-clave-larga', repeat: 'una-clave-larga', currency: 'PEN' }
  assert.equal(checkCredentials({ ...form, username: '@Ana_Dip' }, 'signup'), '')
  assert.match(checkCredentials({ ...form, username: '' }, 'signup'), /nombre de usuario/)
  assert.match(checkCredentials({ ...form, username: 'ana dip' }, 'signup'), /letras/)
  assert.equal(checkCredentials({ ...form, username: '' }, 'signin'), '')
  assert.equal(signupHandle({ user_metadata: { username: '@Ana_Dip' } }), 'ana_dip')
  for (const u of [null, {}, { user_metadata: { username: null } }, { user_metadata: { username: 'admin' } }, { user_metadata: { username: '<b>' } }]) assert.equal(signupHandle(u), '')
  const map = new Map([[AUTH_KEY, JSON.stringify({ user: { ...user, user_metadata: { username: 'ana_dip' } } })]])
  const store = { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: (k) => map.delete(k), key: (i) => [...map.keys()][i], get length() { return map.size } }
  assert.equal(createLocal(store, () => {}).signupUsername(), 'ana_dip')
})
