// Reglas del proxy: qué se admite y con qué topes. Aparte de worker.js porque el módulo de entrada de un
// Worker solo puede exportar el handler y las clases (workerd rechaza cualquier otra exportación).

export const ALLOWED_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.1-flash-lite']
export const MAX_BODY_BYTES = 256 * 1024
// Un único archivo por petición: la voz o la foto de horario que envía la app (src/lib/dipas/media/), ya reducida.
export const MEDIA_TYPES = ['image/jpeg', 'audio/webm', 'audio/ogg', 'audio/wav']
export const MAX_MEDIA_BYTES = 1_500_000
const MAX_MEDIA_CHARS = 4 * Math.ceil(MAX_MEDIA_BYTES / 3) // en base64
export const MAX_MEDIA_BODY_BYTES = MAX_BODY_BYTES + MAX_MEDIA_CHARS // lo máximo que se llega a leer
export const MAX_OUTPUT_TOKENS = 8192
export const DEFAULT_DAILY_LIMIT = 300

export class Refusal extends Error {
  constructor(code, status, message, headers = {}) {
    super(message)
    Object.assign(this, { code, status, headers })
  }
}
export const tooLarge = () => new Refusal(413, 'PAYLOAD_TOO_LARGE', 'La petición es demasiado grande.')
export const bad = (message) => new Refusal(400, 'INVALID_ARGUMENT', message)

const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x)
const onlyKeys = (o, keys) => isObj(o) && Object.keys(o).every((k) => keys.includes(k))

// ---------- Validación del cuerpo ----------

// inlineData: solo en una petición de un único mensaje del usuario, y solo uno. fileData (archivos y URL) nunca.
function cleanMedia(contents) {
  const media = contents.flatMap((c) => c.parts).filter((p) => p.inlineData !== undefined)
  if (!media.length) return 0
  const [p] = media
  if (media.length > 1 || contents.length > 1 || contents[0].role !== 'user' || !onlyKeys(p, ['inlineData']) || !onlyKeys(p.inlineData, ['mimeType', 'data'])) throw bad('Archivo no permitido.')
  const { mimeType, data } = p.inlineData
  if (!MEDIA_TYPES.includes(mimeType) || typeof data !== 'string' || !data || /[^A-Za-z0-9+/=]/.test(data)) throw bad('Archivo no permitido.')
  if (data.length > MAX_MEDIA_CHARS) throw tooLarge()
  return data.length
}

// Solo texto, llamadas a funciones de la app y el archivo de arriba: nada de URL ni código.
const PART_KEYS = ['inlineData', 'text', 'thought', 'thoughtSignature', 'functionCall', 'functionResponse']
function cleanPart(p) {
  if (!onlyKeys(p, PART_KEYS)) throw bad('Parte de contenido no permitida.')
  if (p.functionResponse !== undefined && !onlyKeys(p.functionResponse, ['id', 'name', 'response'])) throw bad('Respuesta de función no permitida.')
  return p
}
function cleanContent(c) {
  if (!onlyKeys(c, ['role', 'parts']) || !Array.isArray(c.parts)) throw bad('Contenido no válido.')
  return { ...(c.role === undefined ? {} : { role: c.role }), parts: c.parts.map(cleanPart) }
}

// size: bytes leídos. Sin contar el archivo, el tope es el de siempre.
export function cleanBody(b, size = 0) {
  if (!onlyKeys(b, ['systemInstruction', 'contents', 'tools', 'toolConfig', 'generationConfig'])) throw bad('Campo no permitido en la petición.')
  if (!Array.isArray(b.contents) || !b.contents.length) throw bad('Falta el contenido.')
  const out = { contents: b.contents.map(cleanContent) }
  if (size - cleanMedia(out.contents) > MAX_BODY_BYTES) throw tooLarge()
  if (b.systemInstruction !== undefined) {
    out.systemInstruction = cleanContent(b.systemInstruction)
    if (out.systemInstruction.parts.some((p) => p.inlineData !== undefined)) throw bad('Archivo no permitido.')
  }
  if (b.tools !== undefined) {
    // Búsqueda web, grounding, ejecución de código, etc. pueden costar dinero: solo functionDeclarations.
    if (!Array.isArray(b.tools) || !b.tools.every((t) => onlyKeys(t, ['functionDeclarations']) && Array.isArray(t.functionDeclarations))) throw bad('Herramienta no permitida.')
    out.tools = b.tools
  }
  if (b.toolConfig !== undefined) {
    if (!onlyKeys(b.toolConfig, ['functionCallingConfig'])) throw bad('Configuración de herramientas no permitida.')
    out.toolConfig = b.toolConfig
  }
  if (b.generationConfig !== undefined && !onlyKeys(b.generationConfig, ['maxOutputTokens'])) throw bad('Configuración de generación no permitida.')
  const asked = b.generationConfig?.maxOutputTokens
  out.generationConfig = { maxOutputTokens: Number.isInteger(asked) && asked > 0 ? Math.min(asked, MAX_OUTPUT_TOKENS) : MAX_OUTPUT_TOKENS }
  return out
}

// Clave del límite por IP. En IPv6 cuenta el bloque /64: un mismo usuario puede rotar dentro de él.
export function ipKey(ip) {
  if (!ip) return 'desconocida'
  if (!ip.includes(':')) return ip
  const [head, tail] = ip.toLowerCase().split('::')
  const groups = head ? head.split(':') : []
  if (tail !== undefined) {
    const end = tail ? tail.split(':') : []
    while (groups.length + end.length < 8) groups.push('0')
    groups.push(...end)
  }
  return groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':')
}
