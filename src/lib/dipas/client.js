// Cliente mínimo de la API de Mensajes de Anthropic (fetch, sin SDK ni dependencias) y bucle de
// herramientas. Lógica pura: no toca React ni localStorage; `fetchImpl` se inyecta en las pruebas.
//
// Las llamadas salen DIRECTO del navegador a api.anthropic.com con la clave del propio usuario
// (no hay servidor). Por eso se envía `anthropic-dangerous-direct-browser-access: true`, que la API
// exige para aceptar peticiones CORS desde un navegador. La clave nunca se registra en consola ni
// se guarda en los mensajes.

export const API_URL = 'https://api.anthropic.com/v1/messages'
export const API_VERSION = '2026-10-21'
export const MAX_TOKENS = 16000 // respuesta no-streaming: holgado para pensar + responder sin truncar
export const MAX_ITERATIONS = 6 // llamadas a la API por turno del usuario (bucle de herramientas)

export const MODELS = [
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', note: 'Recomendado' },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5', note: 'Más barato' },
]
export const DEFAULT_MODEL = MODELS[0].id

export class DipasError extends Error {
  // kind: 'auth' | 'billing' | 'permission' | 'model' | 'rate' | 'overloaded' | 'network' | 'too_large' | 'invalid' | 'aborted' | 'bad_response' | 'no_key'
  constructor(kind, message, status = 0) {
    super(message)
    this.name = 'DipasError'
    this.kind = kind
    this.status = status
  }
}

const clip = (s, n) => (typeof s === 'string' ? s.slice(0, n) : '')

// Traduce una respuesta HTTP de error a un DipasError con un mensaje claro en español.
export function errorFromResponse(status, body, model) {
  const type = body?.error?.type || ''
  const apiMsg = clip(body?.error?.message, 200)
  if (status === 401 || type === 'authentication_error') return new DipasError('auth', 'La clave API no es válida o fue revocada. Revísala en Ajustes de Dipas.', status)
  if (status === 402 || type === 'billing_error' || /credit balance|billing/i.test(apiMsg)) return new DipasError('billing', 'Tu cuenta de Anthropic no tiene saldo suficiente. Añade créditos en console.anthropic.com (Billing) y vuelve a intentarlo.', status)
  if (status === 403 || type === 'permission_error') return new DipasError('permission', 'Tu clave no tiene permiso para usar este modelo o esta función. Revisa tu cuenta o elige otro modelo en Ajustes.', status)
  if (status === 404 || type === 'not_found_error') return new DipasError('model', `El modelo «${clip(model, 40)}» no está disponible para tu cuenta. Elige otro en Ajustes de Dipas.`, status)
  if (status === 413 || type === 'request_too_large') return new DipasError('too_large', 'La conversación es demasiado larga. Borra la conversación o envía un mensaje más corto.', status)
  if (status === 429 || type === 'rate_limit_error') return new DipasError('rate', 'Alcanzaste el límite de uso de tu cuenta de Anthropic. Espera un momento antes de volver a intentarlo.', status)
  if (status === 529 || type === 'overloaded_error') return new DipasError('overloaded', 'El servicio de Anthropic está saturado. Inténtalo de nuevo en unos minutos.', status)
  if (status >= 500) return new DipasError('overloaded', 'El servicio de Anthropic tuvo un error. Inténtalo de nuevo en unos minutos.', status)
  return new DipasError('invalid', `Anthropic rechazó la solicitud${apiMsg ? `: ${apiMsg}` : '.'}`, status)
}

// Una llamada a POST /v1/messages. Devuelve el JSON del mensaje o lanza DipasError.
// Sin reintentos automáticos: el usuario decide si vuelve a intentar.
export async function callClaude({ apiKey, model, system, messages, tools, signal, fetchImpl }) {
  if (!apiKey) throw new DipasError('no_key', 'Falta la clave API. Añádela en Ajustes de Dipas.')
  const doFetch = fetchImpl || globalThis.fetch.bind(globalThis)
  const headers = {
    'content-type': 'application/json',
    'x-api-key': apiKey,
    'anthropic-version': API_VERSION,
    'anthropic-dangerous-direct-browser-access': 'true',
  }
  const body = {
    model,
    max_tokens: MAX_TOKENS,
    system,
    messages,
    tools,
    // Chat con herramientas: esfuerzo medio (equilibrio entre calidad y costo).
    output_config: { effort: 'medium' },
    // Caché automática del prefijo (herramientas + sistema): abarata el bucle de herramientas.
    cache_control: { type: 'ephemeral' },
  }
  // Claude Sonnet 5.5: si el modelo declina por sus filtros de seguridad, la API reintenta en el
  // modelo de respaldo por defecto dentro de la misma llamada (fallbacks del servidor, beta).
  // Haiku 5.5 no tiene respaldo en el servidor.
  if (model === 'claude-sonnet-5-5') {
    headers['anthropic-beta'] = 'server-side-fallback-2026-07-01'
    body.fallbacks = 'default'
  }

  let res
  try {
    res = await doFetch(API_URL, { method: 'POST', headers, body: JSON.stringify(body), signal })
  } catch (e) {
    if (e?.name === 'AbortError' || signal?.aborted) throw new DipasError('aborted', 'Detenido.')
    throw new DipasError('network', 'No se pudo conectar con Anthropic. Revisa tu conexión a internet e inténtalo de nuevo.')
  }
  let json = null
  try {
    json = await res.json()
  } catch (e) {
    if (e?.name === 'AbortError' || signal?.aborted) throw new DipasError('aborted', 'Detenido.')
  }
  // Si se pulsó Detener mientras llegaba la respuesta, se descarta (no se ejecutan herramientas).
  if (signal?.aborted) throw new DipasError('aborted', 'Detenido.')
  if (!res.ok) throw errorFromResponse(res.status, json, model)
  if (!json || !Array.isArray(json.content)) throw new DipasError('bad_response', 'Respuesta inesperada de Anthropic.')
  return json
}

export const textOf = (content) => content.filter((b) => b?.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('\n').trim()

// Bucle de herramientas.
//  state: { messages, iterations }  (messages = historial para la API de este turno)
//  call(messages) -> Promise<message>        (callClaude ya configurado)
//  execute(name, input) -> { type:'result', content, isError } | { type:'proposal', proposal }
//  onText(text)                               texto del asistente según llega (cada iteración)
// Devuelve:
//  { type: 'done', stopReason, state }                 el modelo terminó el turno
//  { type: 'await', proposals, readResults, state }    hay propuestas: esperar al usuario y luego resume()
//  { type: 'limit', state }                            se alcanzó MAX_ITERATIONS
// Los mensajes del asistente se añaden SIN modificar (incluidos bloques de pensamiento), como pide la API.
export async function runToolLoop({ state, call, execute, onText = () => {}, maxIterations = MAX_ITERATIONS }) {
  let { messages, iterations } = state
  for (;;) {
    if (iterations >= maxIterations) return { type: 'limit', state: { messages, iterations } }
    const msg = await call(messages)
    iterations += 1
    messages = [...messages, { role: 'assistant', content: msg.content }]
    const text = textOf(msg.content)
    if (text) onText(text)
    if (msg.stop_reason !== 'tool_use') return { type: 'done', stopReason: msg.stop_reason, state: { messages, iterations } }

    const toolUses = msg.content.filter((b) => b?.type === 'tool_use')
    if (!toolUses.length) return { type: 'done', stopReason: msg.stop_reason, state: { messages, iterations } }
    const readResults = []
    const proposals = []
    for (const tu of toolUses) {
      const out = execute(tu.name, tu.input)
      if (out.type === 'proposal') proposals.push({ toolUseId: tu.id, name: tu.name, proposal: out.proposal })
      else readResults.push(toolResult(tu.id, out.content, out.isError))
    }
    if (proposals.length) return { type: 'await', proposals, readResults, toolOrder: toolUses.map((t) => t.id), state: { messages, iterations } }
    messages = [...messages, { role: 'user', content: readResults }]
  }
}

export function toolResult(toolUseId, content, isError = false) {
  return { type: 'tool_result', tool_use_id: toolUseId, content: JSON.stringify(content), ...(isError ? { is_error: true } : {}) }
}

// Reanuda tras resolver las propuestas: todos los tool_result en UN solo mensaje de usuario, en el
// orden de los tool_use. proposalResults: [{ toolUseId, content }].
export function resumeState(awaiting, proposalResults) {
  const all = [...awaiting.readResults, ...proposalResults.map((r) => toolResult(r.toolUseId, r.content))]
  const order = awaiting.toolOrder || []
  all.sort((a, b) => order.indexOf(a.tool_use_id) - order.indexOf(b.tool_use_id))
  return { messages: [...awaiting.state.messages, { role: 'user', content: all }], iterations: awaiting.state.iterations }
}
