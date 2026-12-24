// Errores comunes de los proveedores de Dipas y utilidades de fetch compartidas.
// La clave nunca se incluye en mensajes de error ni se registra en consola: si el proveedor la
// repitiera en su mensaje, `clip` la oculta antes de recortar.
import { redactKeys } from './config.js'
import { tr } from '../../i18n.js'

export class DipasError extends Error {
  // kind: 'no_key' | 'auth' | 'billing' | 'permission' | 'region' | 'model' | 'rate' | 'overloaded'
  //     | 'network' | 'too_large' | 'invalid' | 'blocked' | 'aborted' | 'bad_response'
  //     | 'no_stream' (el navegador no deja leer el stream) | 'web' (fallo de la búsqueda web)
  constructor(kind, message, status = 0) {
    super(message)
    this.name = 'DipasError'
    this.kind = kind
    this.status = status
  }
}

// Errores tras los que se ofrece «Reintentar en modo local» (cuota/límite, red, servicio caído,
// sin saldo o región no disponible). Con Gemini, algunos pasan solos a Local: ver ../engine.js.
export const RETRY_LOCAL_KINDS = new Set(['rate', 'network', 'overloaded', 'billing', 'region'])

export const clip = (s, n) => (typeof s === 'string' ? redactKeys(s).slice(0, n) : '')

// fetch + JSON con manejo uniforme de red/abort. Devuelve { res, json }.
export async function postJson({ url, headers, body, signal, fetchImpl, providerName }) {
  const doFetch = fetchImpl || globalThis.fetch.bind(globalThis)
  let res
  try {
    res = await doFetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal })
  } catch (e) {
    if (e?.name === 'AbortError' || signal?.aborted) throw new DipasError('aborted', tr('Detenido.'))
    throw new DipasError('network', tr('No se pudo conectar con {providerName}. Revisa tu conexión a internet e inténtalo de nuevo.', { providerName }))
  }
  let json = null
  try {
    json = await res.json()
  } catch (e) {
    if (e?.name === 'AbortError' || signal?.aborted) throw new DipasError('aborted', tr('Detenido.'))
  }
  // Si se pulsó Detener mientras llegaba la respuesta, se descarta (no se ejecutan herramientas).
  if (signal?.aborted) throw new DipasError('aborted', tr('Detenido.'))
  return { res, json }
}

// Copia del esquema JSON de una herramienta solo con las palabras clave que aceptan todos los
// proveedores (Gemini usa un subconjunto de OpenAPI: no tiene exclusiveMinimum, por ejemplo).
const KEEP = new Set(['type', 'description', 'properties', 'required', 'items', 'enum', 'minimum', 'maximum', 'minItems', 'maxItems', 'maxLength', 'minLength'])
export function portableSchema(schema) {
  if (Array.isArray(schema)) return schema.map(portableSchema)
  if (!schema || typeof schema !== 'object') return schema
  const out = {}
  for (const [k, v] of Object.entries(schema)) {
    if (k === 'exclusiveMinimum' && typeof v === 'number' && out.minimum == null) { out.minimum = v; continue }
    if (!KEEP.has(k)) continue
    if (k === 'properties') out.properties = Object.fromEntries(Object.entries(v).map(([pk, pv]) => [pk, portableSchema(pv)]))
    else if (k === 'items') out.items = portableSchema(v)
    else out[k] = v
  }
  return out
}

// Resultado de herramienta como texto para los proveedores que lo piden en texto.
export const resultText = (content) => (typeof content === 'string' ? content : JSON.stringify(content))

// Motivo breve (una línea) para «La búsqueda web falló: <motivo>.». Gemini no ofrece la búsqueda en
// su capa gratuita: los rechazos de cuota/permiso/solicitud se explican así.
export function webFailLine(err, provider) {
  if (err?.kind === 'web') return err.message
  const gem = provider === 'gemini'
  const reason = {
    auth: tr('la clave no es válida'),
    billing: tr('tu cuenta no tiene saldo'),
    permission: gem ? tr('en Gemini requiere facturación activa') : tr('tu clave no tiene permiso para buscar'),
    rate: gem ? tr('cuota agotada (en Gemini requiere facturación activa)') : tr('cuota agotada'),
    invalid: gem ? tr('en Gemini requiere facturación activa o un modelo compatible') : tr('el proveedor rechazó la búsqueda'),
    region: tr('no disponible en tu país'),
    model: tr('el modelo no admite búsqueda web'),
    network: tr('sin conexión'),
    overloaded: tr('el servicio está saturado'),
    blocked: tr('el proveedor bloqueó la respuesta'),
    too_large: tr('consulta demasiado larga'),
  }[err?.kind] || tr('respuesta inesperada')
  return tr('La búsqueda web falló: {reason}.', { reason })
}
