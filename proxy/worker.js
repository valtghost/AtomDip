// Proxy de Gemini para Dipas (Cloudflare Workers). La clave vive solo en el secret GEMINI_API_KEY.
// Acepta únicamente dos rutas, con el mismo formato que la API de Google:
//   POST /v1beta/models/<modelo>:generateContent
//   POST /v1beta/models/<modelo>:streamGenerateContent?alt=sse
//
// `Origin` NO autentica: fuera de un navegador se puede falsificar. Lo que de verdad limita el abuso es
// el resto: lista blanca de modelos y campos, topes de tamaño y de salida, límite por IP y tope diario.
// El cuerpo no se reenvía tal cual: se reconstruye solo con los campos permitidos. No se registra nada.

import { ALLOWED_MODELS, bad, cleanBody, DEFAULT_DAILY_LIMIT, ipKey, MAX_MEDIA_BODY_BYTES, Refusal, tooLarge } from './rules.js'

const GOOGLE = 'https://generativelanguage.googleapis.com/v1beta/models/'
const HEADERS_TIMEOUT_MS = 60_000

const misconfigured = () => new Refusal(500, 'PROXY_CONFIG', 'El proxy no está bien configurado.')

// ---------- Lectura del cuerpo ----------

// -> [cuerpo, bytes leídos]. Aquí se aplica el tope mayor (con archivo); cleanBody aplica el normal al resto.
async function readBody(request) {
  if (Number(request.headers.get('content-length')) > MAX_MEDIA_BODY_BYTES) throw tooLarge()
  if (!request.body) throw bad('Falta el cuerpo.')
  // Content-Length puede faltar o mentir: se cuenta al leer.
  const reader = request.body.getReader()
  const decoder = new TextDecoder()
  let size = 0
  let text = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > MAX_MEDIA_BODY_BYTES) {
      reader.cancel().catch(() => {})
      throw tooLarge()
    }
    text += decoder.decode(value, { stream: true })
  }
  try {
    return [JSON.parse(text + decoder.decode()), size]
  } catch {
    throw bad('El cuerpo no es JSON válido.')
  }
}

// ---------- Límites ----------

const dailyLimit = (env) => {
  const n = Number(env.DAILY_LIMIT ?? DEFAULT_DAILY_LIMIT)
  return Number.isInteger(n) && n >= 0 ? n : DEFAULT_DAILY_LIMIT
}

const secondsToUtcMidnight = (now) => Math.ceil((86_400_000 - (now % 86_400_000)) / 1000)

// Contador global del día (UTC) en un único Durable Object: consistente entre centros de datos.
// Guarda solo { day, count }.
export class DailyCap {
  constructor(ctx) {
    this.storage = ctx.storage
  }

  async fetch(request) {
    const { day, limit } = await request.json()
    const saved = await this.storage.get('today')
    const count = saved?.day === day ? saved.count : 0
    if (count >= limit) return Response.json({ ok: false })
    await this.storage.put('today', { day, count: count + 1 })
    return Response.json({ ok: true })
  }
}

async function takeDaily(env) {
  const now = Date.now()
  const stub = env.DAILY_CAP.get(env.DAILY_CAP.idFromName('global'))
  const res = await stub.fetch('https://cap/', { method: 'POST', body: JSON.stringify({ day: new Date(now).toISOString().slice(0, 10), limit: dailyLimit(env) }) })
  if (!(await res.json()).ok) throw new Refusal(429, 'PROXY_DAILY', 'Se alcanzó el tope diario del proxy.', { 'retry-after': String(secondsToUtcMidnight(now)) })
}

// ---------- Google ----------

// Error de Google -> error propio. El mensaje original no se copia (podría repetir la clave).
async function upstreamRefusal(res) {
  let error = null
  try {
    const json = await res.json()
    error = (Array.isArray(json) ? json[0] : json)?.error
  } catch {}
  const st = error?.status || ''
  const keyProblem = res.status === 401 || res.status === 403 || /api[ _]key/i.test(JSON.stringify(error || ''))
  if (res.status === 429) {
    const retry = res.headers.get('retry-after')
    return new Refusal(429, 'RESOURCE_EXHAUSTED', 'Cuota de Gemini agotada.', /^\d{1,6}$/.test(retry || '') ? { 'retry-after': retry } : {})
  }
  if (keyProblem) return new Refusal(502, 'PROXY_AUTH', 'Google no aceptó la clave del proxy.')
  if (st === 'FAILED_PRECONDITION' || res.status === 402) return new Refusal(400, 'FAILED_PRECONDITION', 'Gemini no está disponible para el proxy (región o facturación).')
  if (res.status === 404) return new Refusal(404, 'NOT_FOUND', 'Modelo no disponible.')
  if (res.status === 413) return new Refusal(413, 'PAYLOAD_TOO_LARGE', 'La petición es demasiado grande.')
  if (res.status >= 400 && res.status < 500) return bad('Gemini rechazó la petición.')
  return new Refusal(503, 'UNAVAILABLE', 'Gemini no está disponible ahora mismo.')
}

// En producción siempre Google. DEV_UPSTREAM solo vale para un servidor simulado en esta máquina.
const upstreamBase = (env) => (/^http:\/\/127\.0\.0\.1:\d+\/$/.test(env.DEV_UPSTREAM || '') ? env.DEV_UPSTREAM : GOOGLE)

async function forward(env, model, stream, body) {
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), HEADERS_TIMEOUT_MS) // solo hasta recibir las cabeceras
  let res
  try {
    res = await fetch(`${upstreamBase(env)}${model}:${stream ? 'streamGenerateContent?alt=sse' : 'generateContent'}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
      body: JSON.stringify(body),
      redirect: 'manual', // la clave no debe seguir una redirección
      signal: ctl.signal,
    })
  } catch {
    throw new Refusal(503, 'UNAVAILABLE', 'No se pudo conectar con Gemini.')
  } finally {
    clearTimeout(timer)
  }
  if (!res.ok) throw await upstreamRefusal(res)
  // res.body se entrega como stream, sin acumularlo. No se copian las cabeceras de Google.
  return new Response(res.body, { headers: { 'content-type': stream ? 'text/event-stream; charset=utf-8' : 'application/json; charset=utf-8' } })
}

// ---------- Entrada ----------

const ROUTE = /^\/v1beta\/models\/([a-z0-9][a-z0-9.-]{0,79}):(generateContent|streamGenerateContent)$/

async function handle(request, env) {
  if (request.method !== 'POST') throw new Refusal(405, 'METHOD_NOT_ALLOWED', 'Solo se admite POST.', { allow: 'POST, OPTIONS' })
  const url = new URL(request.url)
  const [, model, op] = ROUTE.exec(url.pathname) || []
  const stream = op === 'streamGenerateContent'
  if (!op || url.search !== (stream ? '?alt=sse' : '')) throw new Refusal(404, 'PROXY_ROUTE', 'Ruta no permitida.')
  if (!ALLOWED_MODELS.includes(model)) throw new Refusal(404, 'NOT_FOUND', 'Modelo no permitido.')
  if (!/^application\/json\b/i.test(request.headers.get('content-type') || '')) throw new Refusal(415, 'UNSUPPORTED_MEDIA_TYPE', 'Se espera application/json.')
  // Sin clave o sin límites no se atiende: nunca funciona «abierto».
  if (!env.GEMINI_API_KEY || !env.IP_LIMIT || !env.DAILY_CAP) throw misconfigured()
  const { success } = await env.IP_LIMIT.limit({ key: ipKey(request.headers.get('cf-connecting-ip')) })
  if (!success) throw new Refusal(429, 'PROXY_RATE', 'Demasiadas peticiones seguidas.', { 'retry-after': '60' })
  const body = cleanBody(...await readBody(request))
  await takeDaily(env)
  return forward(env, model, stream, body)
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('origin')
    const allowed = String(env.ALLOWED_ORIGIN || '').split(',').map((s) => s.trim()).filter(Boolean)
    const base = { vary: 'Origin', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }
    const fail = (e, extra) => Response.json({ error: { code: e.code, status: e.status, message: e.message } }, { status: e.code, headers: { ...base, ...extra, ...e.headers } })
    if (!origin || !allowed.includes(origin)) return fail(new Refusal(403, 'PROXY_ORIGIN', 'Origen no permitido.'))
    const cors = { 'access-control-allow-origin': origin }
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: { ...base, ...cors, 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400' } })
    }
    try {
      const res = await handle(request, env)
      for (const [k, v] of Object.entries({ ...base, ...cors })) res.headers.set(k, v)
      return res
    } catch (e) {
      return fail(e instanceof Refusal ? e : new Refusal(500, 'INTERNAL', 'Error interno del proxy.'), cors)
    }
  },
}
