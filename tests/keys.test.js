// Claves de los proveedores: formatos de Gemini («AIza…» y «AQ.…»), bloqueo en el chat y petición.
// Todas las claves son inventadas.
import test from 'node:test'
import assert from 'node:assert/strict'
import { looksLikeKey, sanitizeDipas, validateApiKey } from '../src/lib/dipas/history.js'
import { redactKeys, validateModel } from '../src/lib/dipas/providers/config.js'
import * as gemini from '../src/lib/dipas/providers/gemini.js'
import { buildBackup } from '../src/lib/useStore.js'

const CLASSIC = `AIza${'FaKe0_-x'.repeat(4)}abc`
const AUTH = `AQ.Ab8${'FaKe0_-x'.repeat(6)}`
const BOTH = [CLASSIC, AUTH]
const MODEL = 'gemini-3.5-flash-lite'
const BASE = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}`

test('Gemini acepta los dos formatos sin aviso', () => {
  for (const k of BOTH) assert.deepEqual(validateApiKey(`  ${k}\n`, 'gemini'), { ok: true, value: k, warning: '' })
  const odd = validateApiKey('x'.repeat(30), 'gemini')
  assert.equal(odd.ok, true)
  assert.match(odd.warning, /«AQ\.» o «AIza»/)
  assert.equal(validateApiKey('AQ.corta', 'gemini').ok, false)
  assert.equal(validateApiKey(`${AUTH} ${AUTH}`, 'gemini').ok, false)
  for (const p of ['groq', 'anthropic']) for (const k of BOTH) assert.match(validateApiKey(k, p).error, /parece de Google Gemini/)
})

test('las claves guardadas se conservan al cargar', () => {
  for (const k of BOTH) assert.equal(sanitizeDipas({ settings: { v: 2, provider: 'gemini', keys: { gemini: k } } }).settings.keys.gemini, k)
})

test('una clave pegada en el chat se detecta; el texto normal no', () => {
  for (const k of BOTH) for (const t of [k, `mi clave es ${k}, guárdala`, `«${k}»`, `clave=${k}`, `línea\n${k}\n`]) assert.equal(looksLikeKey(t), true, t)
  for (const t of [
    'AQ.', 'AQ. mañana dentista a las 10', 'Reunión con AQ.Consultores el viernes', 'AQ.electroencefalografista',
    'AQ.reunion-de-planificacion-2026', 'FAQ.PreguntasFrecuentesDelProyecto2026', 'Lee la FAQ.Luego haz 20 minutos de cardio',
    'aq.ab8-minusculas-0000000000000', 'Lunes: Matemáticas 18:00-20:00', '¿me alcanza para S/ 1,200.50?',
  ]) assert.equal(looksLikeKey(t), false, t)
})

test('la petición lleva la clave solo en x-goog-api-key, nunca en la URL ni en el cuerpo', async () => {
  const reply = { candidates: [{ content: { parts: [{ text: 'hola' }] }, finishReason: 'STOP' }] }
  const opts = { model: MODEL, system: 's', messages: [{ role: 'user', text: 'hola' }], tools: [], query: 'q' }
  for (const apiKey of BOTH) {
    const run = async (fn, extra, url) => {
      const seen = []
      const fetchImpl = async (u, init) => {
        seen.push([u, init])
        return u.includes('alt=sse')
          ? new Response(`data: ${JSON.stringify(reply)}\n\n`, { headers: { 'content-type': 'text/event-stream' } })
          : Response.json(reply)
      }
      assert.equal((await fn({ ...opts, apiKey, fetchImpl, ...extra })).text, 'hola')
      assert.equal(seen.length, 1)
      const [u, init] = seen[0]
      assert.equal(u, url)
      assert.equal(init.method, 'POST')
      assert.deepEqual(init.headers, { 'content-type': 'application/json', 'x-goog-api-key': apiKey })
      assert.ok(!u.includes(apiKey) && !init.body.includes(apiKey))
    }
    await run(gemini.call, {}, `${BASE}:generateContent`)
    await run(gemini.stream, {}, `${BASE}:streamGenerateContent?alt=sse`)
    await run(gemini.webSearch, {}, `${BASE}:streamGenerateContent?alt=sse`)
    await run(gemini.webSearch, { noStream: true }, `${BASE}:generateContent`)
  }
})

test('una clave pegada como modelo se rechaza (el modelo va en la URL)', () => {
  for (const k of [...BOTH, 'AQ.Ab8abc']) assert.equal(validateModel('gemini', k).ok, false)
  assert.equal(validateModel('gemini', MODEL).ok, true)
})

test('401 de una clave AQ. (respuesta real de Google): error legible', async () => {
  const body = { error: { code: 401, message: 'API key not valid. Please pass a valid API key.', status: 'UNAUTHENTICATED', details: [{ reason: 'ACCESS_TOKEN_TYPE_UNSUPPORTED' }] } }
  // En streaming Google responde este JSON con content-type text/event-stream.
  const fetchImpl = async () => new Response(JSON.stringify(body), { status: 401, headers: { 'content-type': 'text/event-stream' } })
  await assert.rejects(gemini.stream({ apiKey: AUTH, model: MODEL, system: '', messages: [], tools: [], fetchImpl }), (e) => e.kind === 'auth' && /espera un minuto/.test(e.message) && !e.message.includes(AUTH))
})

test('la clave no sale en errores, historial ni respaldo', () => {
  for (const k of BOTH) {
    // También si queda cortada por el límite de longitud del mensaje.
    for (const pad of ['', 'x '.repeat(90)]) {
      const e = gemini.errorFromResponse(400, { error: { message: `${pad}bad key ${k}` } }, MODEL)
      assert.ok(!e.message.includes(k.slice(0, 8)), e.message)
    }
    assert.equal(redactKeys(`a ${k} b ${k}`), 'a [clave oculta] b [clave oculta]')
    const { messages } = sanitizeDipas({ messages: [{ id: 'a', role: 'user', ts: 1, text: `mi clave: ${k}` }] })
    assert.equal(messages[0].text, 'mi clave: [clave oculta]')
    const backup = buildBackup({ habits: [], completions: {} }, { dipas: { settings: { keys: { gemini: k } } }, keys: { gemini: k } })
    assert.ok(!JSON.stringify(backup).includes(k))
  }
})
