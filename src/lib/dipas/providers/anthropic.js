// Adaptador de Anthropic (Messages API, opcional y de pago). fetch directo desde el navegador con
// la clave del usuario: `anthropic-dangerous-direct-browser-access: true` es la cabecera que la API
// exige para aceptar peticiones CORS desde un navegador (la que envía el SDK oficial con
// dangerouslyAllowBrowser). Solo se usan parámetros estables y documentados:
//  - anthropic-version 2026-10-21 (versión actual recomendada en platform.claude.com/docs/en/api/versioning)
//  - output_config.effort (estable) y cache_control de nivel superior (caché automática)
// Se quitó el respaldo del servidor (`fallbacks` + cabecera beta): es beta y puede pasar la
// petición a otro modelo con otro precio sin que el usuario lo elija.
import { clip, DipasError, postJson, resultText } from './errors.js'

export const API_URL = 'https://api.anthropic.com/v1/messages'
export const API_VERSION = '2026-10-21'
export const MAX_TOKENS = 16000

const NAME = 'Anthropic'

export function errorFromResponse(status, body, model) {
  const type = body?.error?.type || ''
  const apiMsg = clip(body?.error?.message, 200)
  if (status === 401 || type === 'authentication_error') return new DipasError('auth', 'La clave de Anthropic no es válida o fue revocada. Revísala en Ajustes de Dipas.', status)
  if (status === 402 || type === 'billing_error' || /credit balance|billing/i.test(apiMsg)) return new DipasError('billing', 'Tu cuenta de Anthropic no tiene saldo. Añade créditos en console.anthropic.com (Billing) o usa Gemini, Groq o el modo Local, que son gratis.', status)
  if (status === 403 || type === 'permission_error') return new DipasError('permission', 'Tu clave de Anthropic no tiene permiso para este modelo o función. Elige otro modelo en Ajustes.', status)
  if (status === 404 || type === 'not_found_error') return new DipasError('model', `El modelo «${clip(model, 60)}» no está disponible en tu cuenta de Anthropic. Elige otro en Ajustes de Dipas.`, status)
  if (status === 413 || type === 'request_too_large') return new DipasError('too_large', 'La conversación es demasiado larga. Bórrala o envía un mensaje más corto.', status)
  if (status === 429 || type === 'rate_limit_error') return new DipasError('rate', 'Alcanzaste el límite de uso de tu cuenta de Anthropic. Espera un momento antes de volver a intentarlo.', status)
  if (status === 529 || type === 'overloaded_error' || status >= 500) return new DipasError('overloaded', 'El servicio de Anthropic está saturado o tuvo un error. Inténtalo de nuevo en unos minutos.', status)
  return new DipasError('invalid', `Anthropic rechazó la solicitud${apiMsg ? `: ${apiMsg}` : '.'}`, status)
}

// Mensajes canónicos -> formato de Anthropic.
export function toNative(messages) {
  const out = []
  for (const m of messages) {
    if (m.role === 'user') out.push({ role: 'user', content: m.text })
    else if (m.role === 'assistant') {
      // Turno de este mismo bucle: se reenvía SIN modificar (incluidos bloques de pensamiento).
      if (m.raw && m.raw.provider === 'anthropic') out.push({ role: 'assistant', content: m.raw.content })
      else out.push({ role: 'assistant', content: m.text || '…' })
    } else if (m.role === 'tool') {
      out.push({
        role: 'user',
        content: m.results.map((r) => ({ type: 'tool_result', tool_use_id: r.id, content: resultText(r.content), ...(r.isError ? { is_error: true } : {}) })),
      })
    }
  }
  return out
}

export const toolsToNative = (tools) => tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.input_schema }))

export function buildRequest({ apiKey, model, system, messages, tools }) {
  return {
    url: API_URL,
    headers: {
      'content-type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': API_VERSION,
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: {
      model,
      max_tokens: MAX_TOKENS,
      system,
      messages: toNative(messages),
      tools: toolsToNative(tools),
      output_config: { effort: 'medium' },
      cache_control: { type: 'ephemeral' },
    },
  }
}

export function parseResponse(json) {
  if (!json || !Array.isArray(json.content)) throw new DipasError('bad_response', 'Respuesta inesperada de Anthropic.')
  const text = json.content.filter((b) => b?.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('\n').trim()
  const toolCalls = json.content.filter((b) => b?.type === 'tool_use').map((b) => ({ id: String(b.id), name: String(b.name), input: b.input }))
  const map = { end_turn: 'end', tool_use: 'tool_use', max_tokens: 'max_tokens', refusal: 'refusal', stop_sequence: 'end', pause_turn: 'end' }
  return { text, toolCalls, stop: map[json.stop_reason] || 'end', raw: { provider: 'anthropic', content: json.content } }
}

export async function call({ apiKey, model, system, messages, tools, signal, fetchImpl }) {
  if (!apiKey) throw new DipasError('no_key', 'Falta la clave de Anthropic. Añádela en Ajustes de Dipas.')
  const req = buildRequest({ apiKey, model, system, messages, tools })
  const { res, json } = await postJson({ ...req, signal, fetchImpl, providerName: NAME })
  if (!res.ok) throw errorFromResponse(res.status, json, model)
  return parseResponse(json)
}
