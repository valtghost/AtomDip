// Qué motor atiende y qué pasa si falla (lógica pura; la usa useDipas.js).
import { DEFAULT_PROVIDER, proxyModel, PROXY_URL } from './providers/config.js'
import { RETRY_LOCAL_KINDS } from './providers/errors.js'
import { tr } from '../i18n.js'

// Motor en uso. La elección explícita (settings.provider) manda, también si es Local. Sin elección
// (null): Gemini si hay clave guardada o proxy; si no, Local. La clave propia tiene prioridad.
// -> { provider, auto, via: 'key'|'proxy'|null, ready, needsNotice }
export function resolveEngine(settings, proxyUrl = PROXY_URL) {
  const auto = settings.provider === null
  const provider = settings.provider ?? (settings.keys.gemini || proxyUrl ? 'gemini' : DEFAULT_PROVIDER)
  const via = provider === 'local' ? null : settings.keys[provider] ? 'key' : provider === 'gemini' && proxyUrl ? 'proxy' : null
  return { provider, auto, via, ready: provider === 'local' || via !== null, needsNotice: via === 'proxy' && !settings.proxyOk }
}

// Datos de conexión de un turno. `via` se fija al empezarlo: si la clave se borra a mitad, no se pasa
// al proxy sin avisar (el adaptador responde «falta la clave»).
export function routeFor(settings, { provider, via }, proxyUrl = PROXY_URL) {
  if (provider === 'local') return { apiKey: '', model: '' }
  const model = settings.models[provider]
  return via === 'proxy' ? { apiKey: '', proxyUrl, model: proxyModel(model) } : { apiKey: settings.keys[provider], model }
}

// Cuota, red o servicio caído: con Gemini se responde en Local sin preguntar.
const FALLBACK_REASON = { get rate() { return tr('cuota') }, get network() { return tr('red') }, get overloaded() { return tr('servicio saturado') } }

// Tras un error: 'local' (responder en Local ya), 'offer' (botón «Reintentar en modo local») o 'none'.
// - Si ya se vio texto, no se relanza solo: podría duplicar la respuesta.
// - Tras resolver una tarjeta tampoco se ofrece: repetir el mensaje volvería a proponer lo ya hecho.
// - Clave inválida, permisos, etc. se quedan como error.
export function afterFailure({ provider, kind, sawText, resumed }) {
  if (provider === 'local' || resumed || !RETRY_LOCAL_KINDS.has(kind)) return 'none'
  return provider === 'gemini' && FALLBACK_REASON[kind] && !sawText ? 'local' : 'offer'
}

export const fallbackLine = (kind) => tr('Gemini no respondió ({x}). Respondí en modo Local.', { x: FALLBACK_REASON[kind] })
