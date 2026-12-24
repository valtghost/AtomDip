// Proveedores y modelos de Dipas: el ÚNICO sitio que hay que tocar cuando cambien los modelos
// disponibles. Cada lista empieza por el modelo por defecto. En Ajustes también se puede escribir
// un modelo personalizado (se valida con `modelPattern`).
//
// Fuentes (diciembre de 2026):
//  - Gemini: https://aistudio.google.com/docs/models y /docs/pricing (capa gratuita: "Free of charge").
//    Los límites gratuitos (RPM/RPD) no se publican por modelo: se ven en AI Studio y van por proyecto.
//  - Groq: https://console.groq.com/docs/models, /docs/tool-use y /docs/rate-limits.
//  - Anthropic: https://platform.claude.com/docs/en/models/overview (de pago).
import { tr } from '../../i18n.js'

export const PROVIDER_IDS = ['local', 'gemini', 'groq', 'anthropic']
export const DEFAULT_PROVIDER = 'local' // sin elección, sin proxy y sin clave de Gemini (ver ../engine.js)

// URL del proxy de Gemini (carpeta proxy/), fijada al compilar con VITE_DIPAS_PROXY_URL. No es secreta.
// Solo https (http únicamente en desarrollo y hacia esta máquina). '' = sin proxy.
export function cleanProxyUrl(raw, { dev = false } = {}) {
  if (looksLikeKey(String(raw || ''))) return ''
  let u
  try { u = new URL(String(raw || '').trim()) } catch { return '' }
  const local = dev && u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname)
  if ((u.protocol !== 'https:' && !local) || u.username || u.password || u.search || u.hash) return ''
  return u.href.replace(/\/+$/, '')
}

// El proxy solo admite los modelos de la lista: uno personalizado se sustituye por el predeterminado.
export const proxyModel = (id) => (PROVIDERS.gemini.models.some((m) => m.id === id) ? id : defaultModel('gemini'))

export const PROVIDERS = {
  local: {
    id: 'local',
    get label() { return tr('Local (sin IA)') },
    get short() { return tr('Local') },
    get tag() { return tr('Gratis · sin conexión') },
    needsKey: false,
    models: [],
  },
  gemini: {
    id: 'gemini',
    label: 'Google Gemini',
    short: 'Gemini',
    get tag() { return tr('Capa gratuita') },
    needsKey: true,
    keyUrl: 'https://aistudio.google.com/apikey',
    keyUrlText: 'aistudio.google.com/apikey',
    // Dos formatos: «AQ.» (auth keys, los que AI Studio crea desde el 28-05-2026) y «AIza» (standard,
    // el clásico). Ambos se envían igual, en x-goog-api-key: https://aistudio.google.com/docs/api-key
    keyPrefixes: ['AQ.', 'AIza'],
    keyPlaceholder: 'AQ.… o AIza…',
    // Solo letras, números, punto y guion (va en la ruta de la URL: …/models/<modelo>:generateContent).
    modelPattern: /^[a-z0-9][a-z0-9.-]{1,79}$/i,
    models: [
      // Flash-Lite 3.5: el que la documentación recomienda para proyectos nuevos en la familia Lite,
      // estable, con function calling y capa gratuita. Rápido y con más margen de uso gratuito que Flash.
      { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite', get note() { return tr('Recomendado · gratis') } },
      { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash', get note() { return tr('Más capaz · gratis') } },
      { id: 'gemini-3.6-flash', label: 'Gemini 3.6 Flash', get note() { return tr('Gratis') } },
      { id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash-Lite', get note() { return tr('Gratis') } },
    ],
  },
  groq: {
    id: 'groq',
    label: 'Groq',
    short: 'Groq',
    get tag() { return tr('Plan gratuito') },
    needsKey: true,
    keyUrl: 'https://console.groq.com/keys',
    keyUrlText: 'console.groq.com/keys',
    keyPrefixes: ['gsk_'],
    keyPlaceholder: 'gsk_…',
    modelPattern: /^[a-z0-9][a-z0-9._/-]{1,79}$/i,
    models: [
      // Modelo de producción con tool use; límites gratuitos publicados: 10 RPM, 100 RPD, 8K TPM.
      { id: 'openai/gpt-oss-120b', label: 'GPT-OSS 120B', get note() { return tr('Recomendado · gratis') } },
      { id: 'llama-3.3-70b-versatile', label: 'Llama 3.3 70B', get note() { return tr('Gratis') } },
      { id: 'openai/gpt-oss-20b', label: 'GPT-OSS 20B', get note() { return tr('Más rápido · gratis') } },
      { id: 'qwen/qwen3.8-27b', label: 'Qwen 3.8 27B', get note() { return tr('Preview · gratis') } },
    ],
  },
  anthropic: {
    id: 'anthropic',
    label: 'Anthropic Claude',
    short: 'Claude',
    get tag() { return tr('De pago (opcional)') },
    needsKey: true,
    keyUrl: 'https://console.anthropic.com/',
    keyUrlText: 'console.anthropic.com',
    keyPrefixes: ['sk-ant-'],
    keyPlaceholder: 'sk-ant-…',
    modelPattern: /^[a-z0-9][a-z0-9.-]{1,79}$/i,
    models: [
      { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', get note() { return tr('Recomendado') } },
      { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5', get note() { return tr('Más barato') } },
    ],
  },
}

export const AI_PROVIDERS = PROVIDER_IDS.filter((p) => PROVIDERS[p].needsKey)
export const isProvider = (p) => PROVIDER_IDS.includes(p)
export const defaultModel = (p) => PROVIDERS[p]?.models[0]?.id || ''

// ¿Empieza la clave como las de este proveedor?
export const hasKeyPrefix = (provider, key) => (PROVIDERS[provider]?.keyPrefixes || []).some((x) => key.startsWith(x))

// Formas de clave reconocibles dentro de un texto. «AQ.» es corto y puede aparecer en texto normal:
// se exige que empiece palabra y que lo que sigue sea largo y mezcle mayúsculas, minúsculas y cifras.
export const KEY_PATTERNS = [
  /sk-ant-[A-Za-z0-9_-]{8,}/,
  /AIza[0-9A-Za-z_-]{20,}/,
  /\bAQ\.(?=[\w-]*\d)(?=[\w-]*[a-z])(?=[\w-]*[A-Z])[\w-]{20,}/,
  /gsk_[A-Za-z0-9]{16,}/,
]
export const looksLikeKey = (text) => KEY_PATTERNS.some((re) => re.test(text))
const KEYS_RE = new RegExp(KEY_PATTERNS.map((re) => re.source).join('|'), 'g')
export const redactKeys = (text) => text.replace(KEYS_RE, '[clave oculta]')

// Modelo válido para el proveedor: de la lista o personalizado con el formato permitido.
export function validateModel(provider, raw) {
  const info = PROVIDERS[provider]
  if (!info || !info.needsKey) return { ok: false, error: tr('Proveedor sin modelos.') }
  const id = typeof raw === 'string' ? raw.trim().replace(/^models\//, '') : ''
  if (!id) return { ok: false, error: tr('Escribe el nombre del modelo.') }
  // El modelo va en la URL: una clave pegada aquí por error no debe acabar en ella.
  if (looksLikeKey(id) || AI_PROVIDERS.some((p) => hasKeyPrefix(p, id))) return { ok: false, error: tr('Eso parece una clave API, no un modelo. Pégala en el campo de la clave.') }
  if (!info.modelPattern.test(id)) {
    return { ok: false, error: provider === 'groq' ? tr('Nombre de modelo no válido (solo letras, números, punto, guion, _ y /; copia el nombre exacto de la documentación).') : tr('Nombre de modelo no válido (solo letras, números, punto y guion; copia el nombre exacto de la documentación).') }
  }
  return { ok: true, value: id }
}

// ¿Puede este motor/modelo buscar en la web? (capacidades nativas del proveedor; sin proxys).
//  - Gemini: Grounding with Google Search en todos los modelos de la lista; NO está en la capa
//    gratuita (requiere facturación; 5.000 búsquedas/mes sin costo en Gemini 3+, luego de pago).
//  - Groq: browser_search solo en openai/gpt-oss-120b y openai/gpt-oss-20b.
//  - Anthropic: herramienta web_search (de pago).
//  - Gemini a través del proxy: no (el proxy rechaza la búsqueda, que es de pago).
// -> { ok: true } | { ok: false, line }   line = aviso de una línea.
export function webSupport(provider, model, via = 'key') {
  if (via === 'proxy') return { ok: false, line: tr('Búsqueda web no disponible con el Gemini compartido. Guarda tu propia clave en Ajustes para usarla.') }
  if (provider === 'local') return { ok: false, line: tr('Búsqueda web no disponible con Local. Elige Gemini, Groq (GPT-OSS) o Claude en Ajustes.') }
  if (provider === 'groq' && !/^openai\/gpt-oss-(?:120b|20b)$/.test(String(model || ''))) return { ok: false, line: tr('Búsqueda web no disponible con este modelo de Groq. Elige GPT-OSS 120B o 20B en Ajustes.') }
  if (!PROVIDERS[provider]) return { ok: false, line: tr('Búsqueda web no disponible.') }
  return { ok: true }
}

// Voz y fotos de horarios: solo Gemini (los cuatro modelos de la lista admiten audio e imagen; con clave propia o proxy).
export function mediaSupport(provider) {
  return provider === 'gemini' ? { ok: true } : { ok: false, line: tr('La voz y las fotos necesitan Gemini: elígelo en Ajustes de Dipas. {short} solo lee lo que escribes.', { short: PROVIDERS[provider]?.short || tr('Este motor') }) }
}

export const PROXY_URL = cleanProxyUrl(import.meta.env?.VITE_DIPAS_PROXY_URL, { dev: !!import.meta.env?.DEV })

export const WEB_NOTE = {
  get gemini() { return tr('Búsqueda web con Google: requiere facturación activa en tu proyecto (no está en la capa gratuita; Google incluye 5.000 búsquedas al mes sin costo y luego cobra).') },
  get groq() { return tr('Búsqueda web con browser_search: solo con GPT-OSS 120B o 20B.') },
  get anthropic() { return tr('Búsqueda web con la herramienta de Anthropic: cuesta 10 USD por cada 1.000 búsquedas, además de los tokens.') },
}
