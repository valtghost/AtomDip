// Adaptador de Groq (API compatible con OpenAI). Documentación:
//  https://console.groq.com/docs/openai, /docs/api-reference, /docs/tool-use, /docs/errors
// - POST https://api.groq.com/openai/v1/chat/completions con `Authorization: Bearer <clave>`.
// - Herramientas: tools[{ type:'function', function:{ name, description, parameters } }].
// - El modelo devuelve message.tool_calls[{ id, type:'function', function:{ name, arguments } }]
//   (arguments es un TEXTO JSON). Los resultados van como mensajes { role:'tool', tool_call_id,
//   content } (sin `name`: Groq no admite messages[].name).
// - max_completion_tokens (max_tokens está obsoleto).
import { clip, DipasError, portableSchema, postJson, resultText } from './errors.js'

export const API_URL = 'https://api.groq.com/openai/v1/chat/completions'
export const MAX_COMPLETION_TOKENS = 8192
const NAME = 'Groq'

export function errorFromResponse(status, body, model) {
  const msg = clip(body?.error?.message, 200)
  const code = body?.error?.code || ''
  if (status === 401 || code === 'invalid_api_key') return new DipasError('auth', 'La clave de Groq no es válida o fue revocada. Revísala en Ajustes de Dipas (se crea en console.groq.com/keys).', status)
  if (status === 403) return new DipasError('permission', 'Groq rechazó la petición (sin permiso para este modelo o la cuenta está restringida). Prueba otro modelo.', status)
  if (status === 404 || code === 'model_not_found' || code === 'model_decommissioned') return new DipasError('model', `El modelo «${clip(model, 60)}» no existe o ya no está disponible en Groq. Elige otro en Ajustes.`, status)
  if (status === 413) return new DipasError('too_large', 'La conversación es demasiado larga para Groq. Bórrala o envía un mensaje más corto.', status)
  if (status === 429) return new DipasError('rate', 'Se agotó el límite gratuito de Groq (por minuto o por día). Espera un poco; mientras, puedes usar el modo Local.', status)
  if (status === 498 || status >= 500) return new DipasError('overloaded', 'El servicio de Groq está saturado o tuvo un error. Inténtalo de nuevo en unos minutos.', status)
  if (code === 'tool_use_failed') return new DipasError('bad_response', 'El modelo de Groq generó una llamada a herramienta inválida. Vuelve a intentarlo o prueba otro modelo.', status)
  return new DipasError('invalid', `Groq rechazó la solicitud${msg ? `: ${msg}` : '.'}`, status)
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

export function buildRequest({ apiKey, model, system, messages, tools }) {
  return {
    url: API_URL,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
    body: {
      model,
      messages: toNative(system, messages),
      tools: toolsToNative(tools),
      tool_choice: 'auto',
      max_completion_tokens: MAX_COMPLETION_TOKENS,
    },
  }
}

export function parseResponse(json) {
  const choice = Array.isArray(json?.choices) ? json.choices[0] : null
  const msg = choice?.message
  if (!msg) throw new DipasError('bad_response', 'Respuesta inesperada de Groq.')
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
  if (!apiKey) throw new DipasError('no_key', 'Falta la clave de Groq. Añádela en Ajustes de Dipas.')
  const req = buildRequest({ apiKey, model, system, messages, tools })
  const { res, json } = await postJson({ ...req, signal, fetchImpl, providerName: NAME })
  if (!res.ok) throw errorFromResponse(res.status, json, model)
  return parseResponse(json)
}
