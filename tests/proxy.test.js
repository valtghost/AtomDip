// Worker del proxy de Gemini (proxy/worker.js) con Google, el límite por IP y el tope diario simulados.
import test from 'node:test'
import assert from 'node:assert/strict'
import worker, * as entry from '../proxy/worker.js'
import { ALLOWED_MODELS, cleanBody, ipKey, MAX_BODY_BYTES, MAX_MEDIA_BODY_BYTES, MAX_MEDIA_BYTES, MAX_OUTPUT_TOKENS, MEDIA_TYPES } from '../proxy/rules.js'
import { PROVIDERS } from '../src/lib/dipas/providers/config.js'
import * as gemini from '../src/lib/dipas/providers/gemini.js'
import { TOOL_DEFS } from '../src/lib/dipas/tools.js'

const ORIGIN = 'https://valtghost.github.io'
const KEY = `AQ.Ab8${'FaKe0_-x'.repeat(6)}` // inventada
const MODEL = 'gemini-3.5-flash-lite'
const PROXY = 'https://dipas-proxy.example.workers.dev'
const URL_JSON = `${PROXY}/v1beta/models/${MODEL}:generateContent`
const URL_SSE = `${PROXY}/v1beta/models/${MODEL}:streamGenerateContent?alt=sse`
const BODY = { contents: [{ role: 'user', parts: [{ text: 'hola' }] }] }
const REPLY = { candidates: [{ content: { parts: [{ text: 'buenas' }] }, finishReason: 'STOP' }] }

function setup(env = {}, upstream = async () => Response.json(REPLY)) {
  const seen = []
  const data = new Map()
  const cap = new entry.DailyCap({ storage: { get: async (k) => data.get(k), put: async (k, v) => { data.set(k, v) } } })
  const keys = []
  const full = {
    GEMINI_API_KEY: KEY, ALLOWED_ORIGIN: ORIGIN,
    IP_LIMIT: { limit: async ({ key }) => { keys.push(key); return { success: true } } },
    DAILY_CAP: { idFromName: (n) => n, get: () => ({ fetch: (u, init) => cap.fetch(new Request(u, init)) }) },
    ...env,
  }
  const send = async (url = URL_JSON, { body = BODY, headers = {}, method = 'POST' } = {}) => {
    const real = globalThis.fetch
    globalThis.fetch = async (u, init) => { seen.push({ url: u, init }); return upstream(u, init) }
    try {
      return await worker.fetch(new Request(url, {
        method, headers: { origin: ORIGIN, 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.7', ...headers },
        ...(method === 'POST' ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}),
      }), full)
    } finally { globalThis.fetch = real }
  }
  return { send, seen, keys }
}
const status = async (res) => [res.status, (await res.json()).error.status]

test('el módulo de entrada solo exporta el handler y la clase (workerd rechaza lo demás)', () => {
  assert.deepEqual(Object.keys(entry).sort(), ['DailyCap', 'default'])
})

test('origen permitido: responde y no reenvía cabeceras ni query del cliente', async () => {
  const { send, seen } = setup()
  const res = await send(URL_JSON, { headers: { authorization: 'Bearer x', cookie: 'a=b', 'x-goog-api-key': 'del-cliente', 'x-goog-user-project': 'p' } })
  assert.equal(res.status, 200)
  assert.equal(res.headers.get('access-control-allow-origin'), ORIGIN)
  assert.equal(res.headers.get('vary'), 'Origin')
  assert.deepEqual(await res.json(), REPLY)
  assert.equal(seen[0].url, `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`)
  assert.deepEqual(seen[0].init.headers, { 'content-type': 'application/json', 'x-goog-api-key': KEY })
  assert.equal(seen[0].init.redirect, 'manual')
})

test('sin Origin, otro origen o sin configurar: 403 sin CORS y sin llamar a Google', async () => {
  for (const origin of ['', 'null', 'https://evil.example', `${ORIGIN}.evil.example`, 'http://valtghost.github.io', `${ORIGIN}/AtomDip`]) {
    const { send, seen } = setup()
    const res = await send(URL_JSON, { headers: { origin } })
    assert.equal(res.headers.get('access-control-allow-origin'), null)
    assert.deepEqual(await status(res), [403, 'PROXY_ORIGIN'], origin)
    assert.equal(seen.length, 0)
  }
  assert.equal((await setup({ ALLOWED_ORIGIN: '' }).send()).status, 403)
})

test('preflight CORS', async () => {
  const { send, seen } = setup()
  const ok = await send(URL_SSE, { method: 'OPTIONS' })
  assert.equal(ok.status, 204)
  assert.equal(ok.headers.get('access-control-allow-origin'), ORIGIN)
  assert.equal(ok.headers.get('access-control-allow-methods'), 'POST')
  assert.equal(ok.headers.get('access-control-allow-headers'), 'content-type')
  assert.equal((await send(URL_SSE, { method: 'OPTIONS', headers: { origin: 'https://evil.example' } })).status, 403)
  assert.equal(seen.length, 0)
})

test('solo POST, las dos operaciones y los modelos de la lista', async () => {
  const { send, seen } = setup()
  assert.equal((await send(URL_JSON, { method: 'GET' })).status, 405)
  const base = `${PROXY}/v1beta/models/`
  for (const u of [PROXY, `${base}${MODEL}:countTokens`, `${base}${MODEL}:embedContent`, `${URL_JSON}?key=x`, `${base}${MODEL}:streamGenerateContent`, `${URL_SSE}&key=x`, `${PROXY}/v1beta/cachedContents`]) assert.equal((await send(u)).status, 404, u)
  for (const m of ['gemini-3.1-pro', 'gemini-3.5-flash-lite-image', '..%2Ffiles']) assert.equal((await send(`${base}${m}:generateContent`)).status, 404, m)
  assert.equal((await send(URL_JSON, { headers: { 'content-type': 'text/plain' } })).status, 415)
  assert.equal(seen.length, 0)
  assert.deepEqual(ALLOWED_MODELS, PROVIDERS.gemini.models.map((m) => m.id)) // app y proxy, la misma lista
})

test('cuerpo grande: 413, con o sin Content-Length', async () => {
  const { send, seen } = setup()
  const big = JSON.stringify({ contents: [{ parts: [{ text: 'x'.repeat(MAX_BODY_BYTES) }] }] })
  assert.deepEqual(await status(await send(URL_JSON, { body: big })), [413, 'PAYLOAD_TOO_LARGE'])
  assert.equal((await send(URL_JSON, { headers: { 'content-length': String(MAX_MEDIA_BODY_BYTES + 1) } })).status, 413)
  assert.equal((await send(URL_JSON, { body: '{mal' })).status, 400)
  assert.equal(seen.length, 0)
})

test('grounding, otras herramientas y campos que no usa la app: 400', async () => {
  const { send, seen } = setup()
  const fn = { functionDeclarations: [] }
  for (const extra of [
    { tools: [{ google_search: {} }] }, { tools: [{ googleSearch: {} }] }, { tools: [{ ...fn, googleSearch: {} }] }, { tools: [fn, { urlContext: {} }] },
    { tools: [{ codeExecution: {} }] }, { tools: [{ googleMaps: {} }] }, { tools: { googleSearch: {} } }, { toolConfig: { retrievalConfig: {} } },
    { cachedContent: 'x' }, { serviceTier: 'priority' }, { generation_config: { maxOutputTokens: 99999 } }, { generationConfig: { candidateCount: 8 } },
    { contents: [{ parts: [{ fileData: { fileUri: 'https://youtu.be/x' } }] }] }, { contents: [{ parts: [{ inlineData: {} }] }] },
    { contents: [{ parts: [{ functionResponse: { name: 'x', parts: [] } }] }] }, { contents: [] },
  ]) assert.deepEqual(await status(await send(URL_JSON, { body: { ...BODY, ...extra } })), [400, 'INVALID_ARGUMENT'], JSON.stringify(extra))
  assert.equal(seen.length, 0)
})

test('un archivo: solo los tipos de la app, uno por petición, en un único mensaje y acotado', async () => {
  const { send, seen } = setup()
  const file = (over) => ({ inlineData: { mimeType: 'image/jpeg', data: 'QUJD', ...over } })
  const body = (...parts) => ({ contents: [{ role: 'user', parts }] })
  for (const mimeType of MEDIA_TYPES) assert.equal((await send(URL_JSON, { body: body(file({ mimeType }), { text: 'lee' }) })).status, 200, mimeType)
  const biggest = 'A'.repeat(4 * Math.ceil(MAX_MEDIA_BYTES / 3))
  assert.equal((await send(URL_JSON, { body: body(file({ data: biggest })) })).status, 200) // más de 256 KB, pero es el archivo
  assert.deepEqual(JSON.parse(seen[0].init.body).contents, body(file(), { text: 'lee' }).contents)
  const passed = seen.length
  for (const b of [
    body(file({ mimeType: 'image/svg+xml' })), body(file({ mimeType: 'application/pdf' })), body(file({ mimeType: 'video/mp4' })), body(file({ mimeType: 'IMAGE/JPEG' })),
    body(file({ data: 'https://mal.example/x' })), body(file({ data: '' })), body(file({ data: 5 })), body(file({ displayName: 'x' })), body({ inlineData: null }),
    body(file(), file()), body({ ...file(), text: 'x' }), { contents: [{ role: 'model', parts: [file()] }] }, { contents: [...body(file()).contents, ...BODY.contents] },
    { ...BODY, systemInstruction: { parts: [file()] } }, body(file(), { fileData: { fileUri: 'https://youtu.be/x' } }), body({ inline_data: { mime_type: 'image/jpeg', data: 'QUJD' } }),
  ]) assert.deepEqual(await status(await send(URL_JSON, { body: b })), [400, 'INVALID_ARGUMENT'], JSON.stringify(b).slice(0, 120))
  for (const b of [body(file({ data: `${biggest}AAAA` })), body(file(), { text: 'x'.repeat(MAX_BODY_BYTES) })]) assert.deepEqual(await status(await send(URL_JSON, { body: b })), [413, 'PAYLOAD_TOO_LARGE'])
  assert.equal(seen.length, passed)
})

test('maxOutputTokens se recorta al tope', () => {
  for (const [asked, sent] of [[16384, MAX_OUTPUT_TOKENS], [100, 100], ['99999', MAX_OUTPUT_TOKENS], [-1, MAX_OUTPUT_TOKENS]]) assert.equal(cleanBody({ ...BODY, generationConfig: { maxOutputTokens: asked } }).generationConfig.maxOutputTokens, sent)
  assert.equal(cleanBody(BODY).generationConfig.maxOutputTokens, MAX_OUTPUT_TOKENS)
})

test('límite por IP y tope diario', async () => {
  const limited = setup({ IP_LIMIT: { limit: async () => ({ success: false }) } })
  assert.deepEqual(await status(await limited.send()), [429, 'PROXY_RATE'])
  assert.equal(limited.seen.length, 0)
  const daily = setup({ DAILY_LIMIT: '2' })
  assert.equal((await daily.send()).status, 200)
  assert.equal((await daily.send(URL_JSON, { body: { contents: [] } })).status, 400) // lo rechazado no gasta cupo
  assert.equal((await daily.send()).status, 200)
  const over = await daily.send()
  assert.ok(Number(over.headers.get('retry-after')) > 0)
  assert.deepEqual(await status(over), [429, 'PROXY_DAILY'])
  assert.equal(daily.seen.length, 2)
  assert.deepEqual(daily.keys.slice(0, 1), ['203.0.113.7'])
  assert.equal(ipKey('2001:db8::1'), '2001:db8:0:0')
  assert.equal(ipKey('2001:0db8:0:0:9::2'), ipKey('2001:db8::1'))
})

test('sin clave o sin límites configurados no atiende', async () => {
  for (const env of [{ GEMINI_API_KEY: '' }, { IP_LIMIT: undefined }, { DAILY_CAP: undefined }]) {
    const { send, seen } = setup(env)
    assert.deepEqual(await status(await send()), [500, 'PROXY_CONFIG'])
    assert.equal(seen.length, 0)
  }
})

test('errores de Google saneados: la clave nunca sale', async () => {
  const cases = [
    [429, { status: 'RESOURCE_EXHAUSTED' }, [429, 'RESOURCE_EXHAUSTED']],
    [400, { status: 'INVALID_ARGUMENT', details: [{ reason: 'API_KEY_INVALID' }] }, [502, 'PROXY_AUTH']],
    [401, { status: 'UNAUTHENTICATED' }, [502, 'PROXY_AUTH']], [403, {}, [502, 'PROXY_AUTH']],
    [400, { status: 'FAILED_PRECONDITION' }, [400, 'FAILED_PRECONDITION']], [404, {}, [404, 'NOT_FOUND']], [500, {}, [503, 'UNAVAILABLE']], [302, {}, [503, 'UNAVAILABLE']],
  ]
  for (const [code, error, want] of cases) {
    const { send } = setup({}, async () => new Response(JSON.stringify({ error: { ...error, message: `fallo con ${KEY}` } }), { status: code, headers: { 'x-eco': KEY } }))
    const res = await send()
    const text = await res.text()
    assert.deepEqual([res.status, JSON.parse(text).error.status], want)
    assert.ok(!`${text}${JSON.stringify([...res.headers])}`.includes(KEY))
    assert.equal(res.headers.get('access-control-allow-origin'), ORIGIN) // la app puede leer el error
  }
  const down = await setup({}, async () => { throw new Error(KEY) }).send()
  assert.deepEqual(await status(down), [503, 'UNAVAILABLE'])
})

test('streaming: cada trozo llega sin esperar al final', async () => {
  let ctl
  const { send, seen } = setup({}, async () => new Response(new ReadableStream({ start(c) { ctl = c } }), { headers: { 'content-type': 'text/event-stream', 'x-google': '1' } }))
  const res = await send(URL_SSE)
  assert.match(seen[0].url, /:streamGenerateContent\?alt=sse$/)
  assert.match(res.headers.get('content-type'), /^text\/event-stream/)
  assert.equal(res.headers.get('x-google'), null)
  const reader = res.body.getReader()
  for (const t of ['uno', 'dos']) {
    ctl.enqueue(new TextEncoder().encode(t))
    assert.equal(new TextDecoder().decode((await reader.read()).value), t) // el origen sigue abierto
  }
  ctl.close()
  assert.equal((await reader.read()).done, true)
})

test('la petición real de la app (herramientas incluidas) pasa el filtro', async () => {
  const { send, seen } = setup({}, async () => new Response(`data: ${JSON.stringify(REPLY)}\n\n`, { headers: { 'content-type': 'text/event-stream' } }))
  const messages = [
    { role: 'user', text: 'hola' },
    { role: 'assistant', text: '', toolCalls: [{ id: 'f1', nativeId: true, name: 'get_schedule', input: {} }], raw: { provider: 'gemini', parts: [{ functionCall: { id: 'f1', name: 'get_schedule', args: {} }, thoughtSignature: 'abc' }, { text: '', thoughtSignature: 'def' }] } },
    { role: 'tool', results: [{ id: 'f1', name: 'get_schedule', content: { dias: [] } }] },
  ]
  const fetchImpl = (url, init) => {
    assert.ok(!('x-goog-api-key' in init.headers))
    return send(url, { body: init.body, headers: init.headers })
  }
  const out = await gemini.stream({ proxyUrl: PROXY, model: MODEL, system: 's', messages, tools: TOOL_DEFS, fetchImpl })
  assert.equal(out.text, 'buenas')
  const sent = JSON.parse(seen[0].init.body)
  assert.equal(sent.contents[1].parts[0].thoughtSignature, 'abc')
  assert.equal(sent.tools[0].functionDeclarations.length, TOOL_DEFS.length)
})
