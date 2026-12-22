// Selección de motor, migración de ajustes, respaldo a Local y no duplicación.
import test from 'node:test'
import assert from 'node:assert/strict'
import { afterFailure, fallbackLine, resolveEngine, routeFor } from '../src/lib/dipas/engine.js'
import { runToolLoop } from '../src/lib/dipas/client.js'
import { defaultSettings, sanitizeDipas, sanitizeSettings } from '../src/lib/dipas/history.js'
import { cleanProxyUrl, defaultModel, PROXY_URL, webSupport } from '../src/lib/dipas/providers/config.js'
import * as gemini from '../src/lib/dipas/providers/gemini.js'

const KEY = `AQ.Ab8${'FaKe0_-x'.repeat(6)}` // inventada
const GROQ = `gsk_${'FaKe0'.repeat(6)}`
const PROXY = 'https://dipas-proxy.example.workers.dev'
const settings = (over = {}) => ({ ...defaultSettings(), ...over, keys: { ...defaultSettings().keys, ...over.keys } })
const pick = (s, proxy = PROXY) => { const { provider, via, ready, needsNotice } = resolveEngine(s, proxy); return [provider, via, ready, needsNotice] }

test('motor inicial: Gemini con clave o proxy; si no, Local', () => {
  assert.deepEqual(pick(settings(), ''), ['local', null, true, false])
  assert.deepEqual(pick(settings()), ['gemini', 'proxy', true, true]) // falta aceptar el aviso
  assert.deepEqual(pick(settings({ proxyOk: true })), ['gemini', 'proxy', true, false])
  assert.deepEqual(pick(settings({ keys: { gemini: KEY } })), ['gemini', 'key', true, false]) // la clave propia va antes
  assert.deepEqual(pick(settings({ keys: { gemini: KEY } }), ''), ['gemini', 'key', true, false])
})

test('la elección explícita se respeta, también Local', () => {
  assert.deepEqual(pick(settings({ provider: 'local', keys: { gemini: KEY } })), ['local', null, true, false])
  assert.deepEqual(pick(settings({ provider: 'groq', keys: { gemini: KEY } })), ['groq', null, false, false])
  assert.deepEqual(pick(settings({ provider: 'gemini' }), ''), ['gemini', null, false, false])
})

test('migración: «local» por defecto pasa a automático; con rastro de elección se conserva', () => {
  const load = (s, messages = []) => sanitizeDipas({ settings: s, messages }).settings.provider
  const v2 = (over) => ({ v: 2, provider: 'local', keys: {}, models: {}, ...over })
  assert.equal(load(v2()), null)
  assert.equal(load(v2({ keys: { groq: GROQ } })), 'local')
  assert.equal(load(v2({ models: { gemini: 'gemini-3.8-flash' } })), 'local')
  assert.equal(load(v2(), [{ id: 'a', role: 'assistant', text: 'x', provider: 'gemini' }]), 'local')
  assert.equal(load(v2(), [{ id: 'a', role: 'assistant', text: 'x', provider: 'local' }]), null)
  for (const p of ['gemini', 'groq', 'anthropic']) assert.equal(load(v2({ provider: p })), p)
  assert.equal(load({ apiKey: `sk-ant-${'x'.repeat(30)}` }), 'anthropic') // versión 1
  assert.equal(load(undefined), null)
  // Versión 3: ida y vuelta estable.
  for (const provider of [null, 'local', 'gemini']) {
    const s = settings({ provider, proxyOk: true })
    assert.deepEqual(sanitizeSettings(JSON.parse(JSON.stringify(s))), s)
  }
})

test('ruta del turno: la clave propia no va al proxy y `via` no cambia a mitad', () => {
  const s = settings({ keys: { gemini: KEY } })
  s.models.gemini = 'gemini-personalizado'
  assert.deepEqual(routeFor(s, { provider: 'gemini', via: 'key' }, PROXY), { apiKey: KEY, model: 'gemini-personalizado' })
  assert.deepEqual(routeFor(s, { provider: 'gemini', via: 'proxy' }, PROXY), { apiKey: '', proxyUrl: PROXY, model: defaultModel('gemini') })
  assert.equal(routeFor(settings(), { provider: 'gemini', via: 'key' }, PROXY).proxyUrl, undefined)
})

test('URL del proxy: solo https (http local en desarrollo); nunca una clave', () => {
  assert.equal(PROXY_URL, '') // sin configurar
  assert.equal(cleanProxyUrl(`${PROXY}/`), PROXY)
  for (const u of ['', undefined, 'no-es-url', 'http://dipas.example', 'javascript:alert(1)', 'https://u:p@x.dev', `${PROXY}?a=1`, 'http://localhost:8787', KEY, `${PROXY}/${KEY}`]) assert.equal(cleanProxyUrl(u), '', u)
  assert.equal(cleanProxyUrl('http://localhost:8787', { dev: true }), 'http://localhost:8787')
  assert.equal(cleanProxyUrl('http://dipas.example', { dev: true }), '')
})

test('búsqueda web: no disponible por el proxy', () => {
  assert.equal(webSupport('gemini', 'gemini-3.5-flash-lite', 'proxy').ok, false)
  assert.equal(webSupport('gemini', 'gemini-3.5-flash-lite', 'key').ok, true)
})

test('tras un error: Local solo, botón o nada', () => {
  const f = (o) => afterFailure({ provider: 'gemini', kind: 'rate', sawText: false, resumed: false, ...o })
  for (const kind of ['rate', 'network', 'overloaded']) assert.equal(f({ kind }), 'local')
  for (const kind of ['auth', 'permission', 'model', 'invalid', 'blocked', 'aborted', 'too_large']) assert.equal(f({ kind }), 'none')
  for (const kind of ['billing', 'region']) assert.equal(f({ kind }), 'offer')
  assert.equal(f({ sawText: true }), 'offer') // ya mostró texto: no se relanza solo
  assert.equal(f({ resumed: true }), 'none') // la tarjeta ya se resolvió
  for (const provider of ['groq', 'anthropic']) assert.equal(f({ provider }), 'offer')
  assert.equal(f({ provider: 'local' }), 'none')
  assert.equal(fallbackLine('rate'), 'Gemini no respondió (cuota). Respondí en modo Local.')
})

// Un turno con el adaptador real y la red simulada: qué decide la app tras el fallo.
async function turn(fetchImpl) {
  let sawText = false
  const executed = []
  try {
    const out = await runToolLoop({
      state: { messages: [{ role: 'user', text: 'x' }], iterations: 0 },
      call: (messages, { onToken }) => gemini.stream({ proxyUrl: PROXY, model: 'm', system: '', messages, tools: [], fetchImpl, onToken }),
      execute: (name) => { executed.push(name); return name.startsWith('propose') ? { type: 'proposal', proposal: {} } : { type: 'result', content: {} } },
      onToken: (d) => { if (d.trim()) sawText = true },
    })
    return { out: out.type, executed }
  } catch (e) {
    return { next: afterFailure({ provider: 'gemini', kind: e.kind, sawText }), kind: e.kind, message: e.message, executed }
  }
}
const sse = (parts, { cut = false } = {}) => new Response(new ReadableStream({
  pull(c) {
    if (parts.length) c.enqueue(new TextEncoder().encode(`data: ${JSON.stringify({ candidates: [{ content: { parts: [parts.shift()] } }] })}\n\n`))
    else if (cut) c.error(new Error('corte'))
    else c.close()
  },
}), { headers: { 'content-type': 'text/event-stream' } })
const fail = (code, status) => Response.json({ error: { code, status } }, { status: code })

test('no duplica: sin texto pasa a Local; con texto o tarjeta, no', async () => {
  for (const r of [() => fail(429, 'PROXY_RATE'), () => fail(429, 'PROXY_DAILY'), () => fail(503, 'UNAVAILABLE'), () => { throw new TypeError('red') }]) assert.equal((await turn(async () => r())).next, 'local')
  assert.equal((await turn(async () => sse([{ text: 'Hola' }], { cut: true }))).next, 'offer')
  // Corte tras recibir una llamada a herramienta: no se ejecutó, así que Local puede responder.
  const cutCall = await turn(async () => sse([{ functionCall: { name: 'propose_events', args: {} } }], { cut: true }))
  assert.deepEqual([cutCall.next, cutCall.executed], ['local', []])
  // Con una tarjeta propuesta el turno termina ahí: no hay error que relance.
  assert.equal((await turn(async () => sse([{ functionCall: { name: 'propose_events', args: {} } }]))).out, 'await')
  // Consulta (solo lectura) y luego cuota agotada: nada visible, pasa a Local.
  const steps = [() => sse([{ functionCall: { name: 'get_schedule', args: {} } }]), () => fail(429, 'RESOURCE_EXHAUSTED')]
  assert.equal((await turn(async () => steps.shift()())).next, 'local')
})

test('problemas de clave o permisos del proxy se muestran como error', async () => {
  for (const [code, st] of [[502, 'PROXY_AUTH'], [500, 'PROXY_CONFIG'], [403, 'PROXY_ORIGIN']]) {
    const r = await turn(async () => fail(code, st))
    assert.deepEqual([r.kind, r.next], ['permission', 'none'])
    assert.match(r.message, /Gemini compartido/)
  }
})
