// Adaptador de Google Gemini (REST generateContent, Google AI Studio). Documentación:
//  https://aistudio.google.com/docs/function-calling.md?generate-content=true
//  https://aistudio.google.com/api-reference/generate-content/generate-content.md
//  https://aistudio.google.com/docs/thought-signatures.md?generate-content=true
//  https://aistudio.google.com/docs/api-errors.md?generate-content=true
// - La clave va en la cabecera `x-goog-api-key`, NUNCA en la URL (?key=), para que no quede en
//   historiales, registros de proxies ni en la cabecera Referer.
// - Herramientas en tools[].functionDeclarations (esquema = subconjunto de OpenAPI).
// - Gemini 3 exige devolver las partes del modelo tal cual, con su `thoughtSignature`, en las
//   llamadas a funciones: por eso se guarda `raw` (las partes originales) y se reenvía sin tocar.
// - Las respuestas de funciones van en un turno `user` con partes `functionResponse`
//   (name, response y el mismo `id` si el modelo lo envió), en el mismo orden que las llamadas.
import { clip, DipasError, portableSchema, postJson } from './errors.js'

export const API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models/'
export const MAX_OUTPUT_TOKENS = 16384
const NAME = 'Gemini'

const errReason = (body) => (Array.isArray(body?.error?.details) ? body.error.details.map((d) => d?.reason).filter(Boolean)[0] : '') || ''

export function errorFromResponse(status, body, model) {
  const st = body?.error?.status || ''
  const msg = clip(body?.error?.message, 200)
  const reason = errReason(body)
  if (reason === 'API_KEY_INVALID' || /api key not valid|api key expired/i.test(msg)) return new DipasError('auth', 'La clave de Gemini no es válida o caducó. Revísala en Ajustes de Dipas (se crea en aistudio.google.com/apikey).', status)
  if (st === 'FAILED_PRECONDITION' || /not available in your country|location is not supported/i.test(msg)) return new DipasError('region', 'La capa gratuita de Gemini no está disponible en tu país (o tu proyecto necesita facturación). Prueba con Groq o con el modo Local.', status)
  if (status === 402) return new DipasError('billing', 'Tu saldo prepago de Gemini se agotó. Añade crédito en AI Studio o usa Groq o el modo Local.', status)
  if (status === 403 || st === 'PERMISSION_DENIED') return new DipasError('permission', 'Google rechazó la clave de Gemini (sin permisos, bloqueada o restringida). Crea una clave nueva en aistudio.google.com/apikey.', status)
  if (status === 404 || st === 'NOT_FOUND') return new DipasError('model', `El modelo «${clip(model, 60)}» no existe o no está disponible para tu clave de Gemini. Elige otro en Ajustes.`, status)
  if (status === 429 || st === 'RESOURCE_EXHAUSTED') return new DipasError('rate', 'Se agotó el límite gratuito de Gemini (por minuto o por día). Espera un poco o vuelve mañana; mientras, puedes usar el modo Local.', status)
  if (status === 413) return new DipasError('too_large', 'La conversación es demasiado larga para Gemini. Bórrala o envía un mensaje más corto.', status)
  if (status >= 500) return new DipasError('overloaded', 'El servicio de Gemini está saturado o tuvo un error. Inténtalo de nuevo en unos minutos.', status)
  if (status === 400 && /model/i.test(msg) && /not found|not supported|unknown/i.test(msg)) return new DipasError('model', `El modelo «${clip(model, 60)}» no está disponible en Gemini. Elige otro en Ajustes.`, status)
  return new DipasError('invalid', `Gemini rechazó la solicitud${msg ? `: ${msg}` : '.'}`, status)
}

export const toolsToNative = (tools) => [{
  functionDeclarations: tools.map((t) => ({ name: t.name, description: t.description, parameters: portableSchema(t.input_schema) })),
}]

// Mensajes canónicos -> `contents` de Gemini.
export function toNative(messages) {
  const out = []
  let lastCalls = []
  for (const m of messages) {
    if (m.role === 'user') out.push({ role: 'user', parts: [{ text: m.text }] })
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

export function buildRequest({ apiKey, model, system, messages, tools }) {
  return {
    url: `${API_BASE}${encodeURIComponent(model)}:generateContent`,
    headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
    body: {
      systemInstruction: { parts: [{ text: system }] },
      contents: toNative(messages),
      tools: toolsToNative(tools),
      toolConfig: { functionCallingConfig: { mode: 'AUTO' } },
      generationConfig: { maxOutputTokens: MAX_OUTPUT_TOKENS },
    },
  }
}

const BLOCKED = new Set(['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII', 'RECITATION', 'IMAGE_SAFETY', 'IMAGE_PROHIBITED_CONTENT'])

let seq = 0
export function parseResponse(json) {
  const blockReason = json?.promptFeedback?.blockReason
  if (blockReason) throw new DipasError('blocked', 'Gemini bloqueó el mensaje por sus filtros de seguridad. Reformúlalo o usa el modo Local.')
  const cand = Array.isArray(json?.candidates) ? json.candidates[0] : null
  if (!cand) throw new DipasError('bad_response', 'Respuesta inesperada de Gemini (sin candidatos).')
  const finish = cand.finishReason || ''
  const parts = Array.isArray(cand.content?.parts) ? cand.content.parts : []
  if (!parts.length && BLOCKED.has(finish)) throw new DipasError('blocked', 'Gemini bloqueó la respuesta por sus filtros de seguridad. Reformula el mensaje o usa el modo Local.')
  if (!parts.length && finish === 'MALFORMED_FUNCTION_CALL') throw new DipasError('bad_response', 'Gemini generó una llamada a herramienta inválida. Vuelve a intentarlo o prueba otro modelo.')
  const text = parts.filter((p) => typeof p?.text === 'string' && !p.thought).map((p) => p.text).join('').trim()
  const toolCalls = parts.filter((p) => p?.functionCall && typeof p.functionCall.name === 'string').map((p) => {
    const fc = p.functionCall
    const nativeId = typeof fc.id === 'string' && fc.id !== ''
    return { id: nativeId ? fc.id : `gem_${Date.now().toString(36)}_${(seq++).toString(36)}`, nativeId, name: fc.name, input: fc.args ?? {} }
  })
  const stop = toolCalls.length ? 'tool_use' : finish === 'MAX_TOKENS' ? 'max_tokens' : BLOCKED.has(finish) ? 'refusal' : 'end'
  return { text, toolCalls, stop, raw: { provider: 'gemini', parts } }
}

export async function call({ apiKey, model, system, messages, tools, signal, fetchImpl }) {
  if (!apiKey) throw new DipasError('no_key', 'Falta la clave de Gemini. Añádela en Ajustes de Dipas.')
  const req = buildRequest({ apiKey, model, system, messages, tools })
  const { res, json } = await postJson({ ...req, signal, fetchImpl, providerName: NAME })
  if (!res.ok) throw errorFromResponse(res.status, json, model)
  return parseResponse(json)
}
