// Adaptador de Google Gemini (REST generateContent, Google AI Studio). Documentación:
//  https://aistudio.google.com/docs/function-calling.md?generate-content=true
//  https://aistudio.google.com/api-reference/generate-content/generate-content.md
//  https://aistudio.google.com/docs/thought-signatures.md?generate-content=true
//  https://aistudio.google.com/docs/api-errors.md?generate-content=true
// - La clave va en la cabecera `x-goog-api-key`, NUNCA en la URL (?key=), para que no quede en
//   historiales, registros de proxies ni en la cabecera Referer. Vale igual para las claves «AIza…»
//   (standard) y «AQ.…» (auth keys): https://aistudio.google.com/docs/api-key
// - Herramientas en tools[].functionDeclarations (esquema = subconjunto de OpenAPI).
// - Gemini 3 exige devolver las partes del modelo tal cual, con su `thoughtSignature`, en las
//   llamadas a funciones: por eso se guarda `raw` (las partes originales) y se reenvía sin tocar.
// - Las respuestas de funciones van en un turno `user` con partes `functionResponse`
//   (name, response y el mismo `id` si el modelo lo envió), en el mismo orden que las llamadas.
//  Streaming: POST …/models/<modelo>:streamGenerateContent?alt=sse (mismo cuerpo); cada evento SSE
//  trae un GenerateContentResponse parcial. Las partes se conservan TAL CUAL en el orden recibido
//  (solo se unen trozos de texto plano contiguos sin firma): la `thoughtSignature` puede llegar en
//  una parte de texto vacía y debe reenviarse en la parte donde llegó. Se lee hasta el final.
//  Búsqueda web: https://aistudio.google.com/docs/google-search.md — herramienta REST
//  `{ google_search: {} }`. Combinarla con functionDeclarations es Preview (exige
//  includeServerSideToolInvocations y modo VALIDATED), así que Dipas hace un turno SEPARADO solo de
//  búsqueda, sin herramientas de la app. En la capa gratuita figura como "Not available".
//  Archivos (voz y fotos de horarios, ver ../media/): `media: { mimeType, data }` en un mensaje del usuario va como
//  `inlineData`, antes del texto: https://aistudio.google.com/docs/image-understanding.md
//  Proxy (carpeta proxy/): sin clave propia y con `proxyUrl`, la misma petición va al proxy del autor,
//  que añade la clave en el servidor. Aquí no se envía ninguna clave.
import { clip, DipasError, portableSchema, postJson } from './errors.js'
import { cleanSources, eventJson, postStream } from './stream.js'
import { tr } from '../../i18n.js'

export const API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models/'
export const MAX_OUTPUT_TOKENS = 16384
const NAME = 'Gemini'

const errReason = (body) => (Array.isArray(body?.error?.details) ? body.error.details.map((d) => d?.reason).filter(Boolean)[0] : '') || ''

export function errorFromResponse(status, body, model) {
  const st = body?.error?.status || ''
  const msg = clip(body?.error?.message, 200)
  const reason = errReason(body)
  // Las auth keys («AQ.…») inválidas responden 401 UNAUTHENTICATED; también las recién creadas, que
  // pueden tardar hasta un minuto en activarse.
  if (status === 401 || st === 'UNAUTHENTICATED') return new DipasError('auth', tr('Google no aceptó la clave de Gemini. Si la acabas de crear, espera un minuto y vuelve a intentarlo; si no, revísala en Ajustes de Dipas (se crea en aistudio.google.com/apikey).'), status)
  if (reason === 'API_KEY_INVALID' || /api key not valid|api key expired/i.test(msg)) return new DipasError('auth', tr('La clave de Gemini no es válida o caducó. Revísala en Ajustes de Dipas (se crea en aistudio.google.com/apikey).'), status)
  if (st === 'FAILED_PRECONDITION' || /not available in your country|location is not supported/i.test(msg)) return new DipasError('region', tr('La capa gratuita de Gemini no está disponible en tu país (o tu proyecto necesita facturación). Prueba con Groq o con el modo Local.'), status)
  if (status === 402) return new DipasError('billing', tr('Tu saldo prepago de Gemini se agotó. Añade crédito en AI Studio o usa Groq o el modo Local.'), status)
  if (status === 403 || st === 'PERMISSION_DENIED') return new DipasError('permission', tr('Google rechazó la clave de Gemini (sin permisos, bloqueada o restringida). Crea una clave nueva en aistudio.google.com/apikey.'), status)
  if (status === 404 || st === 'NOT_FOUND') return new DipasError('model', tr('El modelo «{model}» no existe o no está disponible para tu clave de Gemini. Elige otro en Ajustes.', { model: clip(model, 60) }), status)
  if (status === 429 || st === 'RESOURCE_EXHAUSTED') return new DipasError('rate', tr('Se agotó el límite gratuito de Gemini (por minuto o por día). Espera un poco o vuelve mañana; mientras, puedes usar el modo Local.'), status)
  if (status === 413) return new DipasError('too_large', tr('La conversación es demasiado larga para Gemini. Bórrala o envía un mensaje más corto.'), status)
  if (status >= 500) return new DipasError('overloaded', tr('El servicio de Gemini está saturado o tuvo un error. Inténtalo de nuevo en unos minutos.'), status)
  if (status === 400 && /model/i.test(msg) && /not found|not supported|unknown/i.test(msg)) return new DipasError('model', tr('El modelo «{model}» no está disponible en Gemini. Elige otro en Ajustes.', { model: clip(model, 60) }), status)
  return new DipasError('invalid', tr('Gemini rechazó la solicitud{x}', { x: msg ? `: ${msg}` : '.' }), status)
}

// Errores del proxy: la clave no es del usuario, así que los mensajes no le piden revisarla.
export function errorFromProxy(status, body, model) {
  const st = body?.error?.status || ''
  if (['PROXY_AUTH', 'PROXY_CONFIG', 'PROXY_ORIGIN'].includes(st) || status === 401 || status === 403) return new DipasError('permission', tr('El Gemini compartido de AtomDip no está bien configurado. Guarda tu propia clave en Ajustes o usa el modo Local.'), status)
  if (st === 'FAILED_PRECONDITION') return new DipasError('region', tr('El Gemini compartido no está disponible en este momento (región o facturación). Guarda tu propia clave en Ajustes o usa el modo Local.'), status)
  if (st === 'PROXY_DAILY') return new DipasError('rate', tr('El Gemini compartido llegó a su tope de hoy. Vuelve mañana, guarda tu propia clave en Ajustes o usa el modo Local.'), status)
  if (status === 429 || st === 'RESOURCE_EXHAUSTED') return new DipasError('rate', tr('Se agotó la cuota del Gemini compartido. Espera un poco, guarda tu propia clave en Ajustes o usa el modo Local.'), status)
  if (status === 404) return new DipasError('model', tr('El Gemini compartido no ofrece el modelo «{model}». Elige otro en Ajustes.', { model: clip(model, 60) }), status)
  if (status === 413) return new DipasError('too_large', tr('La conversación es demasiado larga para el Gemini compartido. Bórrala o envía un mensaje más corto.'), status)
  if (status >= 500) return new DipasError('overloaded', tr('El Gemini compartido está saturado o tuvo un error. Inténtalo de nuevo en unos minutos.'), status)
  return new DipasError('invalid', tr('El Gemini compartido rechazó la solicitud.'), status)
}

const errorFor = ({ apiKey, proxyUrl }) => (!apiKey && proxyUrl ? errorFromProxy : errorFromResponse)
const requireRoute = ({ apiKey, proxyUrl }) => {
  if (!apiKey && !proxyUrl) throw new DipasError('no_key', tr('Falta la clave de Gemini. Añádela en Ajustes de Dipas.'))
}

export const toolsToNative = (tools) => [{
  functionDeclarations: tools.map((t) => ({ name: t.name, description: t.description, parameters: portableSchema(t.input_schema) })),
}]

// Mensajes canónicos -> `contents` de Gemini.
export function toNative(messages) {
  const out = []
  let lastCalls = []
  for (const m of messages) {
    if (m.role === 'user') out.push({ role: 'user', parts: [...(m.media ? [{ inlineData: m.media }] : []), { text: m.text }] })
    else if (m.role === 'assistant') {
      lastCalls = m.toolCalls || []
      if (m.raw && m.raw.provider === 'gemini') out.push({ role: 'model', parts: m.raw.parts })
      else out.push({ role: 'model', parts: [{ text: m.text || '…' }] })
    } else if (m.role === 'tool') {
      out.push({
        role: 'user',
        parts: m.results.map((r) => {
          const call = lastCalls.find((c) => c.id === r.id)
          const content = r.content && typeof r.content === 'object' && !Array.isArray(r.content) ? r.content : { result: r.content }
          return { functionResponse: { name: r.name, response: content, ...(call?.nativeId ? { id: r.id } : {}) } }
        }),
      })
    }
  }
  return out
}

// only: nombre de la única herramienta admitida; el modelo tiene que responder con ella (turnos con un archivo).
export function buildRequest({ apiKey, proxyUrl, model, system, messages, tools, only, stream = false }) {
  const viaProxy = !apiKey && proxyUrl
  return {
    url: `${viaProxy ? `${proxyUrl}/v1beta/models/` : API_BASE}${encodeURIComponent(model)}:${stream ? 'streamGenerateContent?alt=sse' : 'generateContent'}`,
    headers: { 'content-type': 'application/json', ...(viaProxy ? {} : { 'x-goog-api-key': apiKey }) },
    body: {
      systemInstruction: { parts: [{ text: system }] },
      contents: toNative(messages),
      tools: toolsToNative(tools),
      toolConfig: { functionCallingConfig: only ? { mode: 'ANY', allowedFunctionNames: [only] } : { mode: 'AUTO' } },
      generationConfig: { maxOutputTokens: MAX_OUTPUT_TOKENS },
    },
  }
}

const BLOCKED = new Set(['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII', 'RECITATION', 'IMAGE_SAFETY', 'IMAGE_PROHIBITED_CONTENT'])

let seq = 0
export function parseResponse(json) {
  const blockReason = json?.promptFeedback?.blockReason
  if (blockReason) throw new DipasError('blocked', tr('Gemini bloqueó el mensaje por sus filtros de seguridad. Reformúlalo o usa el modo Local.'))
  const cand = Array.isArray(json?.candidates) ? json.candidates[0] : null
  if (!cand) throw new DipasError('bad_response', tr('Respuesta inesperada de Gemini (sin candidatos).'))
  const finish = cand.finishReason || ''
  const parts = Array.isArray(cand.content?.parts) ? cand.content.parts : []
  if (!parts.length && BLOCKED.has(finish)) throw new DipasError('blocked', tr('Gemini bloqueó la respuesta por sus filtros de seguridad. Reformula el mensaje o usa el modo Local.'))
  if (!parts.length && finish === 'MALFORMED_FUNCTION_CALL') throw new DipasError('bad_response', tr('Gemini generó una llamada a herramienta inválida. Vuelve a intentarlo o prueba otro modelo.'))
  const text = parts.filter((p) => typeof p?.text === 'string' && !p.thought).map((p) => p.text).join('').trim()
  const toolCalls = parts.filter((p) => p?.functionCall && typeof p.functionCall.name === 'string').map((p) => {
    const fc = p.functionCall
    const nativeId = typeof fc.id === 'string' && fc.id !== ''
    return { id: nativeId ? fc.id : `gem_${Date.now().toString(36)}_${(seq++).toString(36)}`, nativeId, name: fc.name, input: fc.args ?? {} }
  })
  const stop = toolCalls.length ? 'tool_use' : finish === 'MAX_TOKENS' ? 'max_tokens' : BLOCKED.has(finish) ? 'refusal' : 'end'
  return { text, toolCalls, stop, raw: { provider: 'gemini', parts } }
}

export async function call({ apiKey, proxyUrl, model, system, messages, tools, only, signal, fetchImpl }) {
  requireRoute({ apiKey, proxyUrl })
  const req = buildRequest({ apiKey, proxyUrl, model, system, messages, tools, only })
  const { res, json } = await postJson({ ...req, signal, fetchImpl, providerName: NAME })
  if (!res.ok) throw errorFor({ apiKey, proxyUrl })(res.status, json, model)
  return parseResponse(json)
}

// ---------- Streaming ----------

const plainText = (p) => p && typeof p.text === 'string' && Object.keys(p).length === 1

// Acumula los eventos de streamGenerateContent. onToken(delta) recibe solo texto visible (no
// pensamientos). finish() devuelve lo mismo que parseResponse.
export function createStreamAccumulator({ onToken = () => {}, model = '', toError = errorFromResponse } = {}) {
  const parts = []
  let finishReason = ''
  let blockReason = ''
  let grounding = null
  return {
    push(json) {
      if (!json) return
      if (json.error) throw toError(Number(json.error.code) || 500, json, model)
      if (json.promptFeedback?.blockReason) blockReason = json.promptFeedback.blockReason
      const cand = Array.isArray(json.candidates) ? json.candidates[0] : null
      if (!cand) return
      if (cand.finishReason) finishReason = cand.finishReason
      if (cand.groundingMetadata) grounding = cand.groundingMetadata
      for (const p of Array.isArray(cand.content?.parts) ? cand.content.parts : []) {
        if (!p || typeof p !== 'object') continue
        const last = parts[parts.length - 1]
        if (plainText(p) && plainText(last)) last.text += p.text
        else parts.push(plainText(p) ? { text: p.text } : p)
        if (typeof p.text === 'string' && p.text && !p.thought) onToken(p.text)
      }
    },
    finish() {
      return parseResponse({
        candidates: [{ content: { parts }, finishReason }],
        ...(blockReason ? { promptFeedback: { blockReason } } : {}),
      })
    },
    grounding: () => grounding,
  }
}

export async function stream({ apiKey, proxyUrl, model, system, messages, tools, signal, fetchImpl, onToken }) {
  requireRoute({ apiKey, proxyUrl })
  const req = buildRequest({ apiKey, proxyUrl, model, system, messages, tools, stream: true })
  const toError = errorFor({ apiKey, proxyUrl })
  const acc = createStreamAccumulator({ onToken, model, toError })
  const r = await postStream({ ...req, signal, fetchImpl, providerName: NAME, errorFromResponse: toError, model, onEvent: (ev) => acc.push(eventJson(ev.data, NAME)) })
  if (r.mode === 'json') return parseResponse(Array.isArray(r.json) ? r.json[r.json.length - 1] : r.json)
  return acc.finish()
}

// ---------- Búsqueda web (Grounding with Google Search) ----------

export const supportsWeb = () => true // todos los modelos de la lista admiten google_search

export function buildWebRequest({ apiKey, model, system, query, stream = true }) {
  return {
    url: `${API_BASE}${encodeURIComponent(model)}:${stream ? 'streamGenerateContent?alt=sse' : 'generateContent'}`,
    headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
    body: {
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: query }] }],
      tools: [{ google_search: {} }],
      generationConfig: { maxOutputTokens: 2048 },
    },
  }
}

// groundingMetadata -> { sources, queries, entryHtml }
export function groundingInfo(g) {
  const chunks = Array.isArray(g?.groundingChunks) ? g.groundingChunks : []
  const sources = cleanSources(chunks.map((c) => ({ url: c?.web?.uri, title: c?.web?.title })))
  const queries = (Array.isArray(g?.webSearchQueries) ? g.webSearchQueries : []).filter((q) => typeof q === 'string').slice(0, 5).map((q) => q.slice(0, 200))
  const html = g?.searchEntryPoint?.renderedContent
  return { sources, queries, entryHtml: typeof html === 'string' && html.length <= 32000 ? html : '' }
}

// -> { text, sources:[{title,url}], queries, entryHtml }
export async function webSearch({ apiKey, model, system, query, signal, fetchImpl, onToken, noStream = false }) {
  if (!apiKey) throw new DipasError('no_key', tr('Falta la clave de Gemini. Añádela en Ajustes de Dipas.'))
  const req = buildWebRequest({ apiKey, model, system, query, stream: !noStream })
  const acc = createStreamAccumulator({ onToken, model })
  if (noStream) {
    const { res, json } = await postJson({ ...req, signal, fetchImpl, providerName: NAME })
    if (!res.ok) throw errorFromResponse(res.status, json, model)
    acc.push(json)
    return { text: acc.finish().text, ...groundingInfo(acc.grounding()) }
  }
  const r = await postStream({ ...req, signal, fetchImpl, providerName: NAME, errorFromResponse, model, onEvent: (ev) => acc.push(eventJson(ev.data, NAME)) })
  if (r.mode === 'json') {
    const list = Array.isArray(r.json) ? r.json : [r.json]
    for (const j of list) acc.push(j)
  }
  const out = acc.finish()
  return { text: out.text, ...groundingInfo(acc.grounding()) }
}
