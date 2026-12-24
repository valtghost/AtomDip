// Adaptador de Anthropic (Messages API, opcional y de pago). fetch directo desde el navegador con
// la clave del usuario: `anthropic-dangerous-direct-browser-access: true` es la cabecera que la API
// exige para aceptar peticiones CORS desde un navegador (la que envía el SDK oficial con
// dangerouslyAllowBrowser). Solo se usan parámetros estables y documentados:
//  - anthropic-version 2026-10-21 (versión actual recomendada en platform.claude.com/docs/en/api/versioning)
//  - output_config.effort (estable) y cache_control de nivel superior (caché automática)
// Se quitó el respaldo del servidor (`fallbacks` + cabecera beta): es beta y puede pasar la
// petición a otro modelo con otro precio sin que el usuario lo elija.
//  - Streaming (platform.claude.com/docs/en/build-with-claude/streaming): stream:true; eventos
//    message_start, content_block_start/delta/stop, message_delta (stop_reason), message_stop, ping y
//    error. Deltas: text_delta, input_json_delta (partial_json concatenado hasta content_block_stop),
//    thinking_delta y signature_delta (los bloques de pensamiento se reconstruyen intactos para
//    reenviarlos), citations_delta. Los tipos desconocidos se ignoran.
//  - Búsqueda web (de pago, $10 por 1.000 búsquedas): herramienta de servidor
//    { type: 'web_search_20250305', name: 'web_search', max_uses } en un turno SEPARADO sin
//    herramientas de la app (platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool).
//    Versión básica: sin filtrado dinámico (no requiere ejecución de código).
import { clip, DipasError, postJson, resultText } from './errors.js'
import { cleanSources, eventJson, postStream } from './stream.js'
import { tr } from '../../i18n.js'

export const API_URL = 'https://api.anthropic.com/v1/messages'
export const API_VERSION = '2026-10-21'
export const MAX_TOKENS = 16000

const NAME = 'Anthropic'

export function errorFromResponse(status, body, model) {
  const type = body?.error?.type || ''
  const apiMsg = clip(body?.error?.message, 200)
  if (status === 401 || type === 'authentication_error') return new DipasError('auth', tr('La clave de Anthropic no es válida o fue revocada. Revísala en Ajustes de Dipas.'), status)
  if (status === 402 || type === 'billing_error' || /credit balance|billing/i.test(apiMsg)) return new DipasError('billing', tr('Tu cuenta de Anthropic no tiene saldo. Añade créditos en console.anthropic.com (Billing) o usa Gemini, Groq o el modo Local, que son gratis.'), status)
  if (status === 403 || type === 'permission_error') return new DipasError('permission', tr('Tu clave de Anthropic no tiene permiso para este modelo o función. Elige otro modelo en Ajustes.'), status)
  if (status === 404 || type === 'not_found_error') return new DipasError('model', tr('El modelo «{model}» no está disponible en tu cuenta de Anthropic. Elige otro en Ajustes de Dipas.', { model: clip(model, 60) }), status)
  if (status === 413 || type === 'request_too_large') return new DipasError('too_large', tr('La conversación es demasiado larga. Bórrala o envía un mensaje más corto.'), status)
  if (status === 429 || type === 'rate_limit_error') return new DipasError('rate', tr('Alcanzaste el límite de uso de tu cuenta de Anthropic. Espera un momento antes de volver a intentarlo.'), status)
  if (status === 529 || type === 'overloaded_error' || status >= 500) return new DipasError('overloaded', tr('El servicio de Anthropic está saturado o tuvo un error. Inténtalo de nuevo en unos minutos.'), status)
  return new DipasError('invalid', tr('Anthropic rechazó la solicitud{x}', { x: apiMsg ? `: ${apiMsg}` : '.' }), status)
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

export function buildRequest({ apiKey, model, system, messages, tools, stream = false }) {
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
      ...(stream ? { stream: true } : {}),
    },
  }
}

export function parseResponse(json) {
  if (!json || !Array.isArray(json.content)) throw new DipasError('bad_response', tr('Respuesta inesperada de Anthropic.'))
  const text = json.content.filter((b) => b?.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('').trim()
  const toolCalls = json.content.filter((b) => b?.type === 'tool_use').map((b) => ({ id: String(b.id), name: String(b.name), input: b.input }))
  const map = { end_turn: 'end', tool_use: 'tool_use', max_tokens: 'max_tokens', refusal: 'refusal', stop_sequence: 'end', pause_turn: 'end' }
  return { text, toolCalls, stop: map[json.stop_reason] || 'end', raw: { provider: 'anthropic', content: json.content } }
}

export async function call({ apiKey, model, system, messages, tools, signal, fetchImpl }) {
  if (!apiKey) throw new DipasError('no_key', tr('Falta la clave de Anthropic. Añádela en Ajustes de Dipas.'))
  const req = buildRequest({ apiKey, model, system, messages, tools })
  const { res, json } = await postJson({ ...req, signal, fetchImpl, providerName: NAME })
  if (!res.ok) throw errorFromResponse(res.status, json, model)
  return parseResponse(json)
}

// ---------- Streaming ----------

const ERR_STATUS = { authentication_error: 401, billing_error: 402, permission_error: 403, not_found_error: 404, request_too_large: 413, rate_limit_error: 429, overloaded_error: 529, api_error: 500, invalid_request_error: 400 }

export function createStreamAccumulator({ onToken = () => {}, model = '' } = {}) {
  const blocks = []
  let stop = null
  return {
    push(ev) {
      if (!ev || typeof ev !== 'object') return
      switch (ev.type) {
        case 'error': {
          const t = ev.error?.type || ''
          throw errorFromResponse(ERR_STATUS[t] || 500, ev, model)
        }
        case 'content_block_start': {
          const b = { ...(ev.content_block || {}) }
          if (b.type === 'tool_use' || b.type === 'server_tool_use') b._json = ''
          if (b.type === 'text' && typeof b.text === 'string' && b.text) onToken(b.text)
          blocks[ev.index] = b
          break
        }
        case 'content_block_delta': {
          const b = blocks[ev.index]
          const d = ev.delta || {}
          if (!b) break
          if (d.type === 'text_delta' && typeof d.text === 'string') { b.text = (b.text || '') + d.text; if (d.text) onToken(d.text) }
          else if (d.type === 'input_json_delta' && typeof d.partial_json === 'string') b._json = (b._json || '') + d.partial_json
          else if (d.type === 'thinking_delta' && typeof d.thinking === 'string') b.thinking = (b.thinking || '') + d.thinking
          else if (d.type === 'signature_delta' && typeof d.signature === 'string') b.signature = (b.signature || '') + d.signature
          else if (d.type === 'citations_delta' && d.citation) (b.citations || (b.citations = [])).push(d.citation)
          break
        }
        case 'content_block_stop': {
          const b = blocks[ev.index]
          if (b && '_json' in b) {
            const raw = b._json.trim()
            delete b._json
            if (raw) {
              try { b.input = JSON.parse(raw) } catch { b.input = {}; b._bad = true }
            } else if (!b.input || typeof b.input !== 'object') b.input = {}
          }
          break
        }
        case 'message_delta':
          if (ev.delta?.stop_reason) stop = ev.delta.stop_reason
          break
        default: // message_start, message_stop, ping y tipos nuevos
      }
    },
    content() {
      return blocks.filter(Boolean).map((b) => {
        const { _json, _bad, ...rest } = b // eslint-disable-line no-unused-vars
        if ('_json' in b) rest.input = {} // bloque sin cerrar (no debería pasar)
        return rest
      })
    },
    finish() {
      const content = this.content()
      const out = parseResponse({ content, stop_reason: stop })
      // JSON de herramienta ilegible: la entrada canónica es null -> la validación lo rechaza.
      const bad = new Set(blocks.filter((b) => b && b._bad).map((b) => String(b.id)))
      if (bad.size) out.toolCalls = out.toolCalls.map((t) => (bad.has(t.id) ? { ...t, input: null } : t))
      return out
    },
    stopReason: () => stop,
  }
}

export async function stream({ apiKey, model, system, messages, tools, signal, fetchImpl, onToken }) {
  if (!apiKey) throw new DipasError('no_key', tr('Falta la clave de Anthropic. Añádela en Ajustes de Dipas.'))
  const req = buildRequest({ apiKey, model, system, messages, tools, stream: true })
  const acc = createStreamAccumulator({ onToken, model })
  const r = await postStream({ ...req, signal, fetchImpl, providerName: NAME, errorFromResponse, model, onEvent: (ev) => acc.push(eventJson(ev.data, NAME)) })
  if (r.mode === 'json') return parseResponse(r.json)
  return acc.finish()
}

// ---------- Búsqueda web (herramienta de servidor web_search) ----------

export const supportsWeb = () => true
export const WEB_TOOL = { type: 'web_search_20250305', name: 'web_search', max_uses: 3 }
const WEB_ERRORS = {
  get too_many_requests() { return tr('límite de búsquedas alcanzado') },
  get max_uses_exceeded() { return tr('se alcanzó el máximo de búsquedas') },
  get query_too_long() { return tr('la consulta es demasiado larga') },
  get invalid_tool_input() { return tr('consulta no válida') },
  get request_too_large() { return tr('petición demasiado grande') },
  get unavailable() { return tr('servicio de búsqueda no disponible') },
}

export function buildWebRequest({ apiKey, model, system, messages, stream = true }) {
  return {
    url: API_URL,
    headers: {
      'content-type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': API_VERSION,
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: { model, max_tokens: 4096, system, messages, tools: [WEB_TOOL], ...(stream ? { stream: true } : {}) },
  }
}

// Contenido de la respuesta -> { text, sources } (citas primero, luego resultados), o lanza el error
// de la búsqueda si no hubo ningún resultado.
export function webFromContent(content) {
  const text = content.filter((b) => b?.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('').trim()
  const cited = content.flatMap((b) => (b?.type === 'text' && Array.isArray(b.citations) ? b.citations : [])).filter((c) => c?.type === 'web_search_result_location')
  const results = content.filter((b) => b?.type === 'web_search_tool_result')
  const found = results.flatMap((r) => (Array.isArray(r.content) ? r.content.filter((x) => x?.type === 'web_search_result') : []))
  const errs = results.map((r) => (r.content && !Array.isArray(r.content) ? r.content.error_code : null)).filter(Boolean)
  const sources = cleanSources([...cited, ...found].map((x) => ({ url: x.url, title: x.title })))
  if (!sources.length && errs.length) throw new DipasError('web', tr('La búsqueda web falló: {x}.', { x: WEB_ERRORS[errs[0]] || tr('error del buscador') }))
  return { text, sources }
}

export async function webSearch({ apiKey, model, system, query, signal, fetchImpl, onToken, noStream = false }) {
  if (!apiKey) throw new DipasError('no_key', tr('Falta la clave de Anthropic. Añádela en Ajustes de Dipas.'))
  let messages = [{ role: 'user', content: query }]
  let content = []
  // pause_turn: se reenvía el turno pausado tal cual, como mucho una vez.
  for (let attempt = 0; attempt < 2; attempt++) {
    const req = buildWebRequest({ apiKey, model, system, messages, stream: !noStream })
    let part
    let stop
    if (noStream) {
      const { res, json } = await postJson({ ...req, signal, fetchImpl, providerName: NAME })
      if (!res.ok) throw errorFromResponse(res.status, json, model)
      if (!Array.isArray(json?.content)) throw new DipasError('bad_response', tr('Respuesta inesperada de Anthropic.'))
      part = json.content
      stop = json.stop_reason
      const t = part.filter((b) => b?.type === 'text').map((b) => b.text || '').join('')
      if (t) onToken?.(t)
    } else {
      const acc = createStreamAccumulator({ onToken, model })
      const r = await postStream({ ...req, signal, fetchImpl, providerName: NAME, errorFromResponse, model, onEvent: (ev) => acc.push(eventJson(ev.data, NAME)) })
      if (r.mode === 'json') { part = r.json?.content || []; stop = r.json?.stop_reason } else { part = acc.content(); stop = acc.stopReason() }
    }
    content = attempt === 0 ? part : [...content, ...part]
    if (stop !== 'pause_turn') break
    messages = [...messages, { role: 'assistant', content: part }]
  }
  return { ...webFromContent(content), queries: [], entryHtml: '' }
}
