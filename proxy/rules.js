// Reglas del proxy: qué se admite y con qué topes. Aparte de worker.js porque el módulo de entrada de un
// Worker solo puede exportar el handler y las clases (workerd rechaza cualquier otra exportación).

export const ALLOWED_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.1-flash-lite']
export const MAX_BODY_BYTES = 256 * 1024
export const MAX_OUTPUT_TOKENS = 8192
export const DEFAULT_DAILY_LIMIT = 300

export class Refusal extends Error {
  constructor(code, status, message, headers = {}) {
    super(message)
    Object.assign(this, { code, status, headers })
  }
}
export const bad = (message) => new Refusal(400, 'INVALID_ARGUMENT', message)

const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x)
const onlyKeys = (o, keys) => isObj(o) && Object.keys(o).every((k) => keys.includes(k))

// ---------- Validación del cuerpo ----------

// Solo texto y llamadas a funciones de la app: nada de archivos, URL, imágenes ni código.
const PART_KEYS = ['text', 'thought', 'thoughtSignature', 'functionCall', 'functionResponse']
function cleanPart(p) {
  if (!onlyKeys(p, PART_KEYS)) throw bad('Parte de contenido no permitida.')
  if (p.functionResponse !== undefined && !onlyKeys(p.functionResponse, ['id', 'name', 'response'])) throw bad('Respuesta de función no permitida.')
  return p
}
function cleanContent(c) {
  if (!onlyKeys(c, ['role', 'parts']) || !Array.isArray(c.parts)) throw bad('Contenido no válido.')
  return { ...(c.role === undefined ? {} : { role: c.role }), parts: c.parts.map(cleanPart) }
}

export function cleanBody(b) {
  if (!onlyKeys(b, ['systemInstruction', 'contents', 'tools', 'toolConfig', 'generationConfig'])) throw bad('Campo no permitido en la petición.')
  if (!Array.isArray(b.contents) || !b.contents.length) throw bad('Falta el contenido.')
  const out = { contents: b.contents.map(cleanContent) }
  if (b.systemInstruction !== undefined) out.systemInstruction = cleanContent(b.systemInstruction)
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
