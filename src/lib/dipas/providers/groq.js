// Adaptador de Groq (API compatible con OpenAI). Documentación:
//  https://console.groq.com/docs/openai, /docs/api-reference, /docs/tool-use, /docs/errors
// - POST https://api.groq.com/openai/v1/chat/completions con `Authorization: Bearer <clave>`.
// - Herramientas: tools[{ type:'function', function:{ name, description, parameters } }].
// - El modelo devuelve message.tool_calls[{ id, type:'function', function:{ name, arguments } }]
//   (arguments es un TEXTO JSON). Los resultados van como mensajes { role:'tool', tool_call_id,
//   content } (sin `name`: Groq no admite messages[].name).
// - max_completion_tokens (max_tokens está obsoleto).
// - Streaming: stream:true -> eventos SSE "data: {chat.completion.chunk}" y "data: [DONE]". El texto
//   llega en choices[0].delta.content y las llamadas en delta.tool_calls[] troceadas: se acumulan
//   por `index` (id y name en el primer trozo, arguments concatenado). Los argumentos solo se
//   interpretan al final; si el JSON queda incompleto, la validación devuelve error al modelo.
// - Búsqueda web: herramienta integrada `{ type: 'browser_search' }` (solo openai/gpt-oss-120b y
//   -20b; https://console.groq.com/docs/tool-use/built-in-tools/browser-search). Turno separado sin
//   herramientas de la app y sin streaming (la doc no documenta streaming ni fuentes estructuradas:
//   las fuentes se toman de los enlaces http/https que aparezcan en la respuesta).
import { clip, DipasError, portableSchema, postJson, resultText } from './errors.js'
import { cleanSources, eventJson, hostOf, postStream } from './stream.js'
import { tr } from '../../i18n.js'

export const API_URL = 'https://api.groq.com/openai/v1/chat/completions'
export const MAX_COMPLETION_TOKENS = 8192
const NAME = 'Groq'

export function errorFromResponse(status, body, model) {
  const msg = clip(body?.error?.message, 200)
  const code = body?.error?.code || ''
  if (status === 401 || code === 'invalid_api_key') return new DipasError('auth', tr('La clave de Groq no es válida o fue revocada. Revísala en Ajustes de Dipas (se crea en console.groq.com/keys).'), status)
  if (status === 403) return new DipasError('permission', tr('Groq rechazó la petición (sin permiso para este modelo o la cuenta está restringida). Prueba otro modelo.'), status)
  if (status === 404 || code === 'model_not_found' || code === 'model_decommissioned') return new DipasError('model', tr('El modelo «{model}» no existe o ya no está disponible en Groq. Elige otro en Ajustes.', { model: clip(model, 60) }), status)
  if (status === 413) return new DipasError('too_large', tr('La conversación es demasiado larga para Groq. Bórrala o envía un mensaje más corto.'), status)
  if (status === 429) return new DipasError('rate', tr('Se agotó el límite gratuito de Groq (por minuto o por día). Espera un poco; mientras, puedes usar el modo Local.'), status)
  if (status === 498 || status >= 500) return new DipasError('overloaded', tr('El servicio de Groq está saturado o tuvo un error. Inténtalo de nuevo en unos minutos.'), status)
  if (code === 'tool_use_failed') return new DipasError('bad_response', tr('El modelo de Groq generó una llamada a herramienta inválida. Vuelve a intentarlo o prueba otro modelo.'), status)
  return new DipasError('invalid', tr('Groq rechazó la solicitud{x}', { x: msg ? `: ${msg}` : '.' }), status)
}

export const toolsToNative = (tools) => tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: portableSchema(t.input_schema) } }))

export function toNative(system, messages) {
  const out = [{ role: 'system', content: system }]
  for (const m of messages) {
    if (m.role === 'user') out.push({ role: 'user', content: m.text })
    else if (m.role === 'assistant') {
      const calls = m.toolCalls || []
      const msg = { role: 'assistant', content: m.text || (calls.length ? null : '…') }
      if (calls.length) {
        msg.tool_calls = calls.map((c) => ({
          id: c.id,
          type: 'function',
          function: { name: c.name, arguments: typeof c.rawArgs === 'string' ? c.rawArgs : JSON.stringify(c.input ?? {}) },
        }))
      }
      out.push(msg)
    } else if (m.role === 'tool') {
      for (const r of m.results) out.push({ role: 'tool', tool_call_id: r.id, content: resultText(r.content) })
    }
  }
  return out
}

export function buildRequest({ apiKey, model, system, messages, tools, stream = false }) {
  return {
    url: API_URL,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
    body: {
      model,
      messages: toNative(system, messages),
      tools: toolsToNative(tools),
      tool_choice: 'auto',
      max_completion_tokens: MAX_COMPLETION_TOKENS,
      ...(stream ? { stream: true } : {}),
    },
  }
}

export function parseResponse(json) {
  const choice = Array.isArray(json?.choices) ? json.choices[0] : null
  const msg = choice?.message
  if (!msg) throw new DipasError('bad_response', tr('Respuesta inesperada de Groq.'))
  const text = typeof msg.content === 'string' ? msg.content.trim() : ''
  const toolCalls = (Array.isArray(msg.tool_calls) ? msg.tool_calls : [])
    .filter((c) => c?.function && typeof c.function.name === 'string')
    .map((c) => {
      let input = null
      try { input = JSON.parse(c.function.arguments || '{}') } catch { input = null } // null -> la validación devuelve error al modelo
      return { id: String(c.id), name: c.function.name, input, rawArgs: typeof c.function.arguments === 'string' ? c.function.arguments : undefined }
    })
  const fr = choice.finish_reason
  const stop = toolCalls.length ? 'tool_use' : fr === 'length' ? 'max_tokens' : fr === 'content_filter' ? 'refusal' : 'end'
  return { text, toolCalls, stop, raw: { provider: 'groq' } }
}

export async function call({ apiKey, model, system, messages, tools, signal, fetchImpl }) {
  if (!apiKey) throw new DipasError('no_key', tr('Falta la clave de Groq. Añádela en Ajustes de Dipas.'))
  const req = buildRequest({ apiKey, model, system, messages, tools })
  const { res, json } = await postJson({ ...req, signal, fetchImpl, providerName: NAME })
  if (!res.ok) throw errorFromResponse(res.status, json, model)
  return parseResponse(json)
}

// ---------- Streaming ----------

export function createStreamAccumulator({ onToken = () => {}, model = '' } = {}) {
  let text = ''
  let finish = null
  const calls = []
  return {
    push(json) {
      if (!json) return
      const err = json.error || json.x_groq?.error
      if (err) throw errorFromResponse(Number(err.status_code || err.status) || 500, { error: err }, model)
      const ch = Array.isArray(json.choices) ? json.choices[0] : null
      if (!ch) return
      const d = ch.delta || {}
      if (typeof d.content === 'string' && d.content) { text += d.content; onToken(d.content) }
      for (const tc of Array.isArray(d.tool_calls) ? d.tool_calls : []) {
        const i = Number.isInteger(tc?.index) ? tc.index : calls.length
        const c = calls[i] || (calls[i] = { id: '', name: '', args: '' })
        if (typeof tc.id === 'string' && tc.id) c.id = tc.id
        const fn = tc.function || {}
        if (typeof fn.name === 'string' && fn.name && fn.name !== c.name) c.name += fn.name
        if (typeof fn.arguments === 'string') c.args += fn.arguments
      }
      if (ch.finish_reason) finish = ch.finish_reason
    },
    finish() {
      const list = calls.filter(Boolean)
      return parseResponse({
        choices: [{
          message: {
            content: text,
            ...(list.length ? { tool_calls: list.map((c, i) => ({ id: c.id || `groq_${i}`, type: 'function', function: { name: c.name, arguments: c.args || '{}' } })) } : {}),
          },
          finish_reason: finish,
        }],
      })
    },
  }
}

export async function stream({ apiKey, model, system, messages, tools, signal, fetchImpl, onToken }) {
  if (!apiKey) throw new DipasError('no_key', tr('Falta la clave de Groq. Añádela en Ajustes de Dipas.'))
  const req = buildRequest({ apiKey, model, system, messages, tools, stream: true })
  const acc = createStreamAccumulator({ onToken, model })
  const r = await postStream({ ...req, signal, fetchImpl, providerName: NAME, errorFromResponse, model, onEvent: (ev) => acc.push(eventJson(ev.data, NAME)) })
  if (r.mode === 'json') return parseResponse(r.json)
  return acc.finish()
}

// ---------- Búsqueda web (browser_search) ----------

export const supportsWeb = (model) => /^openai\/gpt-oss-(?:120b|20b)$/.test(String(model || ''))

export function buildWebRequest({ apiKey, model, system, query }) {
  return {
    url: API_URL,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
    body: {
      model,
      messages: [{ role: 'system', content: system }, { role: 'user', content: query }],
      tools: [{ type: 'browser_search' }],
      tool_choice: 'required',
      reasoning_effort: 'low', // recomendado por la doc para no alargar la navegación
      max_completion_tokens: 2048,
    },
  }
}

const URL_RE = /https?:\/\/[^\s<>"'()\[\]{}【】`]+/g

// Texto de browser_search -> { text, sources }. Quita los marcadores de cita 【…】 y saca las
// fuentes de los enlaces que el modelo escribió (sin inventar títulos: se usa el dominio).
export function parseWebText(content) {
  const raw = typeof content === 'string' ? content : ''
  // La lista final «Fuentes:» (pedida en el prompt) se muestra aparte como enlaces.
  const text = raw.replace(/【[^】]{0,80}】/g, '').replace(/\n\s*(?:\*\*)?(?:fuentes|sources)(?:\*\*)?\s*:[\s\S]*$/i, '').replace(/[ \t]+\n/g, '\n').trim()
  const urls = (raw.match(URL_RE) || []).map((u) => u.replace(/[.,;:!?]+$/, ''))
  return { text, sources: cleanSources(urls.map((url) => ({ url, title: hostOf(url) }))) }
}

export async function webSearch({ apiKey, model, system, query, signal, fetchImpl }) {
  if (!apiKey) throw new DipasError('no_key', tr('Falta la clave de Groq. Añádela en Ajustes de Dipas.'))
  const req = buildWebRequest({ apiKey, model, system, query })
  const { res, json } = await postJson({ ...req, signal, fetchImpl, providerName: NAME })
  if (!res.ok) throw errorFromResponse(res.status, json, model)
  const msg = Array.isArray(json?.choices) ? json.choices[0]?.message : null
  if (!msg) throw new DipasError('bad_response', tr('Respuesta inesperada de Groq.'))
  // Los enlaces los escribe el modelo: solo son fuentes comprobadas los que aparecen en lo que devolvió la búsqueda.
  const out = parseWebText(msg.content)
  const seen = JSON.stringify(msg.executed_tools || '')
  return { ...out, verified: out.sources.filter((s) => seen.includes(s.url.replace(/\/$/, ''))), queries: [], entryHtml: '' }
}
