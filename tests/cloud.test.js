// Sincronización: qué se sube (lista blanca), configuración de Supabase, mensajes y RLS del script.
// Todas las claves son inventadas.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createServer } from 'vite'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { baseOf, buildDoc, changedSections, differing, emptyDoc, fingerprint, isEmptyDoc, parseRow, processedOf, toRow } from '../src/lib/cloud/document.js'
import { cleanSupabaseUrl, readCloudConfig } from '../src/lib/cloud/config.js'
import { appUrl, authError, checkCredentials, checkPassword, mailError, passwordRules, readAuthLink } from '../src/lib/cloud/auth.js'
import { classify, createRemote } from '../src/lib/cloud/remote.js'
import { processRecurring } from '../src/lib/recurrence.js'
import { defaultFinance, validateFinance } from '../src/lib/finance.js'

const KEYS = { gemini: `AIza${'FaKe0_-x'.repeat(4)}abc`, groq: `gsk_${'FaKe0123'.repeat(5)}`, anthropic: `sk-ant-${'FaKe0123'.repeat(5)}` }
const ODD = 'clave-sin-prefijo-conocido-0123456789' // validateApiKey la acepta con aviso
const jwt = (role) => ['{"alg":"HS256"}', JSON.stringify({ role })].map((s) => Buffer.from(s).toString('base64url')).join('.') + '.firma'
const habits = { habits: [
  { id: 'h1', name: 'Leer', goal: '', color: 'sky', freq: { type: 'daily' }, createdAt: '2026-01-01', timer: 600 },
  { id: 'f1', name: 'Brazo', goal: '', color: 'rose', freq: { type: 'weekly', days: [0] }, createdAt: '2026-01-01', items: [{ id: 's1', name: 'Curl' }] },
], completions: { '2026-12-01': ['h1'] } }

test('solo se sube la lista blanca: ni claves de IA, ni aceptación del proxy, ni otras secciones', () => {
  const raw = {
    habits: { ...habits, habits: [...habits.habits, { ...habits.habits[0], id: 'h2', name: `Clave ${KEYS.gemini}`, goal: ODD }], session: 'x' },
    finance: { ...defaultFinance(), secreto: 'x', expenses: [{ id: 'e', amount: 100, date: '2026-12-01', description: `pago ${KEYS.groq}`, categoryId: '' }] },
    dipas: { settings: { v: 3, provider: 'groq', proxyOk: true, keys: { ...KEYS, gemini: ODD }, models: {} }, messages: [{ id: 'm', role: 'user', ts: 1, text: `usa ${ODD} y ${KEYS.anthropic}` }] },
    timers: { h1: { status: 'running' } }, session: 'x',
  }
  const row = toRow(buildDoc(raw))
  const text = JSON.stringify(row)
  for (const k of [...Object.values(KEYS), ODD]) assert.ok(!text.includes(k))
  assert.deepEqual(Object.keys(row).sort(), ['app', 'debts', 'dipas', 'finance', 'food', 'goals', 'habits', 'investments', 'look', 'notes', 'profile', 'sleep', 'stats', 'years'])
  assert.deepEqual(Object.keys(row.dipas).sort(), ['messages', 'models', 'provider'])
  assert.deepEqual(Object.keys(row.habits).sort(), ['completions', 'habits'])
  assert.deepEqual(Object.keys(row.finance).sort(), Object.keys(defaultFinance()).sort())
  assert.ok(!/proxyOk|"keys"|timers|session|secreto/.test(text))
  assert.match(text, /clave oculta/)
})

test('ida y vuelta: carpetas, temporizador, porcentajes e historial; el orden de jsonb no importa', () => {
  const doc = buildDoc({ habits, finance: { ...defaultFinance(), budgetSplit: { needs: 60, wants: 20, savings: 20 } }, dipas: { settings: { v: 3, provider: 'local' }, messages: [{ id: 'm', role: 'user', ts: 1, text: 'hola' }] } })
  const flip = (x) => (Array.isArray(x) ? x.map(flip) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).reverse().map(([k, v]) => [k, flip(v)])) : x)
  const back = parseRow(flip(toRow(doc)))
  assert.deepEqual(back, doc)
  assert.deepEqual(fingerprint(back), fingerprint(doc))
  assert.equal(back.habits.habits[1].items[0].name, 'Curl')
  assert.equal(isEmptyDoc(doc), false)
  assert.equal(isEmptyDoc(emptyDoc()), true)
  for (const bad of [null, [], {}, { app: 'otra' }, { ...toRow(doc), finance: undefined }, { ...toRow(doc), habits: { habits: [{ id: 1 }] } }]) assert.throws(() => parseRow(bad))
})

test('los movimientos automáticos son iguales en dos dispositivos y no cuentan como cambio', () => {
  const rule = { id: 'r', name: 'Sueldo', amount: 5000, day: 5, active: true, startDate: '2026-10-01', lastProcessed: '2026-10-31', createdAt: 1 }
  const base = validateFinance({ ...defaultFinance(), fixedIncomes: [rule], fixedExpenses: [{ ...rule, id: 'g', name: 'Gym', amount: 800, day: 31, categoryId: '' }] })
  const a = processRecurring(base, '2026-12-10', { now: 1 })
  const b = processRecurring(base, '2026-12-10', { now: 999 })
  assert.deepEqual(a.incomes.map((m) => m.id), b.incomes.map((m) => m.id))
  assert.equal(new Set([...a.incomes, ...a.expenses].map((m) => m.id)).size, 3)
  const doc = (finance) => ({ ...emptyDoc(), finance })
  const common = baseOf(doc(base))
  const auto = doc(a)
  assert.deepEqual(fingerprint(auto, common.processed).finance, common.prints.finance)
  assert.deepEqual(fingerprint(auto), fingerprint(doc(b)))
  // Borrar o editar uno sí es un cambio del usuario.
  assert.deepEqual(changedSections(doc({ ...a, incomes: a.incomes.slice(1) }), { ...common, prints: { ...common.prints, ...pick(auto, common) } }), ['finance'])
  assert.deepEqual(changedSections(doc({ ...a, incomes: a.incomes.map((m) => ({ ...m, amount: 1 })) }), { ...common, prints: { ...common.prints, ...pick(auto, common) } }), ['finance'])
  // Unir lo bajado con reglas ya procesadas no duplica.
  assert.equal(processRecurring(validateFinance({ ...a, fixedIncomes: base.fixedIncomes }), '2026-12-10').incomes.length, 2)
  assert.deepEqual(processedOf(auto), { r: '2026-12-10', g: '2026-12-10' })
  assert.deepEqual(differing(auto, doc(b)), [])
})
const pick = (doc, common) => ({ habits: fingerprint(doc, common.processed).habits, dipas: fingerprint(doc, common.processed).dipas })

test('configuración: https, clave publicable; la secreta se rechaza sin mostrarla', () => {
  const ok = 'https://abc.supabase.co'
  const env = (u, k) => ({ VITE_SUPABASE_URL: u, VITE_SUPABASE_ANON_KEY: k })
  assert.deepEqual(readCloudConfig({}), { config: null, error: '' })
  assert.deepEqual(readCloudConfig(env('', '')), { config: null, error: '' })
  for (const k of ['sb_publishable_abc123DEF456', jwt('anon')]) assert.deepEqual(readCloudConfig(env(`${ok}/`, ` ${k} `)).config, { url: ok, key: k })
  for (const k of ['sb_secret_abc123DEF456', jwt('service_role'), KEYS.gemini, 'a.b.c', 'sb_publishable_TU']) {
    const r = readCloudConfig(env(ok, k))
    assert.equal(r.config, null)
    assert.ok(r.error && !r.error.includes(k))
  }
  assert.match(readCloudConfig(env(ok, '')).error, /Falta VITE_SUPABASE_ANON_KEY/)
  for (const u of ['http://abc.supabase.co', 'http://localhost:54321', 'https://a:b@x.co', `${ok}/rest/v1`, 'abc']) assert.equal(cleanSupabaseUrl(u), '', u)
  assert.equal(cleanSupabaseUrl('http://localhost:54321', { dev: true }), 'http://localhost:54321')
  assert.equal(cleanSupabaseUrl('http://evil.co', { dev: true }), '')
})

test('.env.example, workflow y schema.sql', () => {
  const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')
  const example = Object.fromEntries(read('.env.example').split(/\r?\n/).filter((l) => /^VITE/.test(l)).map((l) => l.split('=')))
  assert.deepEqual(Object.keys(example), ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY'])
  assert.match(readCloudConfig(example).error, /ANON_KEY/) // sin completar, la compilación avisa
  assert.match(read('.github/workflows/deploy.yml'), /VITE_SUPABASE_ANON_KEY: \$\{\{ vars\.VITE_SUPABASE_ANON_KEY \}\}/)
  const sql = read('supabase/schema.sql')
  assert.match(sql, /enable row level security/)
  assert.match(sql, /revoke all on table public\.user_data from public, anon, authenticated/)
  assert.match(sql, /references auth\.users \(id\) on delete cascade/)
  const policies = [...sql.matchAll(/create policy[^;]+on public\.user_data[^;]+;/g)].map((m) => m[0])
  assert.equal(policies.length, 4)
  for (const p of policies) assert.ok(/to authenticated/.test(p) && /\(select auth\.uid\(\)\) = user_id/.test(p), p)
})

test('cuenta: validación, mensajes sin revelar si el correo existe y enlaces', () => {
  assert.match(checkCredentials({ email: 'x', password: '12345678' }, 'signin'), /correo/)
  assert.equal(checkCredentials({ email: 'a@b.co', password: 'corta' }, 'signin'), '') // la política nueva no bloquea cuentas ya creadas
  assert.match(checkCredentials({ email: 'a@b.co', password: 'corta', repeat: 'corta' }, 'signup'), /8/)
  assert.match(checkPassword('Abcdefg1', 'Abcdefg12'), /coinciden/)
  assert.equal(checkCredentials({ email: 'a@b.co' }, 'reset'), '')
  assert.ok(!/ya existe|ya está registrad|no existe/i.test([authError({ code: 'user_already_exists', status: 422 }), authError({ code: 'invalid_credentials', status: 400 })].join()))
  assert.match(authError(new TypeError('Failed to fetch')), /conectar/)
  assert.match(authError({ status: 429 }), /Demasiados/)

  const app = 'https://valtghost.github.io/AtomDip/'
  for (const u of [app, `${app}index.html?x=1`, `${app}#access_token=a`]) assert.equal(appUrl(u), app)
  assert.equal(readAuthLink(app), null)
  assert.equal(readAuthLink(`${app}#`), null)
  assert.deepEqual(readAuthLink(`${app}#access_token=a&type=recovery`), { type: 'recovery', error: '' })
  assert.deepEqual(readAuthLink(`${app}#error=access_denied&error_code=otp_expired`), { type: '', error: 'otp_expired' })
})

test('tabla: escritura condicionada a la versión y errores clasificados', async () => {
  const calls = []
  let reply
  const client = { from: (t) => {
    const q = new Proxy({}, { get: (_, m) => (m === 'then' ? (r) => r(reply) : (...a) => { calls.push([m, ...a]); return q }) })
    calls.push(['from', t])
    return q
  } }
  const remote = createRemote(client)
  const doc = emptyDoc()
  reply = { data: [], error: null, status: 200 }
  assert.equal(await remote.write('u1', doc, 'v2', 'v1'), false)
  assert.deepEqual(calls.filter((c) => c[0] === 'eq'), [['eq', 'user_id', 'u1'], ['eq', 'version', 'v1']])
  reply = { data: null, error: { code: '23505' }, status: 409 }
  assert.equal(await remote.write('u1', doc, 'v1', null), false)
  reply = { data: [{ version: 'v' }], error: null, status: 201 }
  assert.equal(await remote.write('u1', doc, 'v1', null), true)
  await assert.rejects(remote.write('u1', { ...doc, x: 'a'.repeat(3_000_001) }, 'v', null), { kind: 'size' })
  const kinds = [[{ code: '' }, 0, 'network'], [{}, 503, 'network'], [{ code: 'PGRST301' }, 401, 'auth'], [{ code: 'PGRST205' }, 404, 'setup'], [{ code: '42501' }, 403, 'setup'], [{ code: '23514' }, 400, 'size'], [{ code: 'P0001', message: 'atomdip_schema_downgrade' }, 400, 'outdated'], [{ code: 'x' }, 400, 'server']]
  for (const [error, status, kind] of kinds) assert.equal(classify({ error, status }), kind)
})

test('Ajustes: sin variables lo dice; sin sesión ofrece el formulario; con sesión, el estado', async () => {
  const vite = await createServer({ server: { middlewareMode: true, ws: false, watch: null }, appType: 'custom', logLevel: 'silent', optimizeDeps: { noDiscovery: true, include: [] } })
  try {
    const { default: Modal } = await vite.ssrLoadModule('/src/components/cloud/SettingsModal.jsx')
    const html = (cloud) => renderToStaticMarkup(createElement(Modal, { cloud: { user: null, backups: [], sync: { phase: 'off', choice: null, error: '' }, ...cloud }, profile: { name: '', saveName: () => ({ ok: true }) }, onClose() {}, onExport() {} }))
    assert.match(html({ available: false }), /no está disponible/)
    assert.ok(!/type="password"/.test(html({ available: false })))
    assert.match(html({ available: true }), /autoComplete="current-password"|autocomplete="current-password"/)
    assert.match(html({ available: true, user: { id: 'u', email: 'a@b.co' }, sync: { phase: 'pending', choice: null, error: 'network' } }), /Cambios por sincronizar.*se subirán solos/s)
  } finally {
    await vite.close()
  }
})

test('contraseña nueva: longitud, mayúscula, minúscula y número o símbolo; entrar con una antigua no se bloquea', () => {
  const met = (p) => passwordRules(p).filter((r) => r.ok).map((r) => r.id).join()
  assert.equal(met(''), '')
  assert.equal(met('Abcdefg1'), 'length,upper,lower,mark')
  assert.equal(met('Abcdefg!'), 'length,upper,lower,mark') // un símbolo vale tanto como un número
  assert.equal(met('Ñandúúúú'), 'length,lower') // el servidor solo cuenta A-Z
  assert.equal(met('Abc defg'), 'length,upper,lower') // un espacio no es un símbolo
  assert.match(checkPassword('abcdefgh', 'abcdefgh'), /mayúscula \(A-Z\), un número o un símbolo/)
  assert.match(checkPassword(`Aa1${'x'.repeat(80)}`), /72/)
  assert.equal(checkPassword('Abcdefg1', 'Abcdefg1'), '')
  assert.equal(checkPassword('vieja', undefined, false), '')
  assert.match(checkCredentials({ email: 'a@b.co', password: 'abcdefgh', repeat: 'abcdefgh', currency: 'PEN' }, 'signup'), /le falta/)
  assert.equal(checkCredentials({ email: 'a@b.co', password: 'abcdefgh' }, 'signin'), '')
})

test('recuperar la contraseña no revela si la cuenta existe', () => {
  // Esto solo pasa cuando hay una cuenta a la que enviar: se responde lo mismo que si no la hubiera.
  for (const e of [null, { code: 'over_email_send_rate_limit', status: 429 }, { code: 'email_address_not_authorized', status: 400 }, { code: 'unexpected_failure', status: 500 }, { code: 'user_not_found', status: 400 }]) assert.equal(mailError(e), '')
  assert.match(mailError(new TypeError('Failed to fetch')), /conectar/)
  assert.match(mailError({ code: 'over_request_rate_limit', status: 429 }), /Demasiados/)
  assert.match(mailError({ code: 'validation_failed', status: 400 }), /correo/)
  // Vuelta del enlace en GitHub Pages: a la carpeta de la app, y se reconoce como recuperación.
  assert.equal(appUrl('https://u.github.io/AtomDip/index.html?x=1#y'), 'https://u.github.io/AtomDip/')
  assert.equal(readAuthLink('https://u.github.io/AtomDip/#access_token=a&refresh_token=b&type=recovery').type, 'recovery')
})
