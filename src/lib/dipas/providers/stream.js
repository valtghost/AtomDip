// Streaming de los proveedores de Dipas: parser SSE propio y fetch con ReadableStream.
// Lógica pura (sin React); se prueba con streams simulados troceados arbitrariamente.
//
// Parser SSE (https://html.spec.whatwg.org/multipage/server-sent-events.html):
//  - líneas terminadas en \n, \r\n o \r (también partidas entre trozos, incluido un \r al final de un
//    trozo seguido de \n en el siguiente);
//  - "data:" se acumula (varias líneas se unen con \n); "event:" fija el tipo; ":" es comentario;
//  - una línea vacía despacha el evento; al terminar el stream se despacha lo pendiente.
//  - Los bytes se decodifican con TextDecoder({stream:true}) para no romper caracteres UTF-8
//    multibyte partidos entre trozos.
import { DipasError } from './errors.js'
import { tr } from '../../i18n.js'

export function createSSEParser(onEvent) {
  let buf = ''
  let data = []
  let event = ''
  const dispatch = () => {
    if (data.length) onEvent({ event: event || 'message', data: data.join('\n') })
    data = []
    event = ''
  }
  const line = (l) => {
    if (l === '') return dispatch()
    if (l[0] === ':') return // comentario / keep-alive
    const i = l.indexOf(':')
    const field = i < 0 ? l : l.slice(0, i)
    let value = i < 0 ? '' : l.slice(i + 1)
    if (value[0] === ' ') value = value.slice(1)
    if (field === 'data') data.push(value)
    else if (field === 'event') event = value
    // id / retry: no se usan
  }
  const drain = (final) => {
    for (;;) {
      const m = /\r\n|\r|\n/.exec(buf)
      if (!m) break
      // Un \r al final del búfer puede ser la mitad de un \r\n: esperar al siguiente trozo.
      if (!final && m[0] === '\r' && m.index === buf.length - 1) break
      const l = buf.slice(0, m.index)
      buf = buf.slice(m.index + m[0].length)
      line(l)
    }
  }
  return {
    push(chunk) { buf += chunk; drain(false) },
    end() {
      drain(true)
      if (buf) { line(buf); buf = '' }
      dispatch()
    },
  }
}

// Lee un Response como SSE. onEvent puede lanzar (p. ej. error dentro del stream): se cancela la
// lectura y el error se propaga.
export async function readSSE(res, onEvent, { signal, providerName = tr('el proveedor') } = {}) {
  const reader = res.body.getReader()
  const decoder = new TextDecoder('utf-8')
  const parser = createSSEParser(onEvent)
  try {
    for (;;) {
      if (signal?.aborted) throw new DipasError('aborted', tr('Detenido.'))
      let step
      try {
        step = await reader.read()
      } catch (e) {
        if (e?.name === 'AbortError' || signal?.aborted) throw new DipasError('aborted', tr('Detenido.'))
        throw new DipasError('network', tr('Se cortó la conexión con {providerName} a mitad de la respuesta.', { providerName }))
      }
      if (signal?.aborted) throw new DipasError('aborted', tr('Detenido.'))
      if (step.done) break
      const chunk = typeof step.value === 'string' ? step.value : decoder.decode(step.value, { stream: true })
      parser.push(chunk)
    }
    parser.push(decoder.decode())
    parser.end()
  } catch (e) {
    try { await reader.cancel() } catch {}
    throw e
  }
}

// JSON de un evento SSE; null para el terminador [DONE] de las APIs compatibles con OpenAI.
export function eventJson(data, providerName) {
  const d = data.trim()
  if (!d || d === '[DONE]') return null
  try {
    return JSON.parse(d)
  } catch {
    throw new DipasError('bad_response', tr('{providerName} envió un fragmento ilegible a mitad de la respuesta.', { providerName }))
  }
}

// POST con streaming. Devuelve { mode: 'sse' } tras consumir el stream (cada evento va a onEvent) o
// { mode: 'json', json } si el servidor respondió JSON normal (sin streaming) — así no se repite la
// llamada. Lanza DipasError('no_stream') si la respuesta llegó pero el navegador no permite leer el
// cuerpo como stream: quien llama decide hacer UN reintento sin streaming y avisarlo.
export async function postStream({ url, headers, body, signal, fetchImpl, providerName, onEvent, errorFromResponse, model }) {
  const doFetch = fetchImpl || globalThis.fetch.bind(globalThis)
  let res
  try {
    res = await doFetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal })
  } catch (e) {
    if (e?.name === 'AbortError' || signal?.aborted) throw new DipasError('aborted', tr('Detenido.'))
    throw new DipasError('network', tr('No se pudo conectar con {providerName}. Revisa tu conexión a internet e inténtalo de nuevo.', { providerName }))
  }
  if (!res.ok) {
    let json = null
    try { json = await res.json() } catch (e) { if (e?.name === 'AbortError' || signal?.aborted) throw new DipasError('aborted', tr('Detenido.')) }
    throw errorFromResponse(res.status, json, model)
  }
  const ctype = (res.headers?.get?.('content-type') || '').toLowerCase()
  if (ctype.includes('application/json')) {
    let json = null
    try { json = await res.json() } catch (e) { if (e?.name === 'AbortError' || signal?.aborted) throw new DipasError('aborted', tr('Detenido.')) }
    if (signal?.aborted) throw new DipasError('aborted', tr('Detenido.'))
    return { mode: 'json', json }
  }
  if (!res.body || typeof res.body.getReader !== 'function') {
    throw new DipasError('no_stream', tr('Este navegador no permitió leer la respuesta de {providerName} en tiempo real.', { providerName }))
  }
  await readSSE(res, onEvent, { signal, providerName })
  return { mode: 'sse' }
}

// ---------- Fuentes web ----------

// URL segura para mostrar como enlace: solo http/https, sin credenciales, longitud razonable.
export function safeUrl(raw) {
  if (typeof raw !== 'string' || raw.length > 2048) return null
  let u
  try { u = new URL(raw.trim()) } catch { return null }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null
  if (u.username || u.password) return null
  return u.href
}

export const hostOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, '') } catch { return '' } }

// Lista de fuentes { title, url } validada y sin duplicados (máx. 8).
export function cleanSources(list) {
  const out = []
  const seen = new Set()
  for (const s of Array.isArray(list) ? list : []) {
    const url = safeUrl(s?.url)
    if (!url || seen.has(url)) continue
    seen.add(url)
    // eslint-disable-next-line no-control-regex
    const title = (typeof s.title === 'string' ? s.title : '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 140)
    out.push({ title: title || hostOf(url), url })
    if (out.length >= 8) break
  }
  return out
}

// Quita de un texto las URL que no estén entre las conocidas (fuentes reales de la búsqueda, o las que escribió
// el usuario): un modelo puede inventar enlaces. [título](url) deja el título. Sin nada que quitar, el mismo texto.
const TEXT_URL = /(?:https?:\/\/|www\.)[^\s<>"'()\[\]{}]+/gi
const urlKey = (u) => u.replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/[.,;:!?…*_]+$/, '').replace(/\/$/, '').toLowerCase()
export const urlsIn = (text) => String(text || '').match(TEXT_URL) || []
export function keepKnownUrls(text, known = []) {
  const ok = new Set(known.map(urlKey))
  const good = (u) => ok.has(urlKey(u))
  if (!urlsIn(text).some((u) => !good(u))) return text
  return text
    .replace(/\[([^\]]+)\]\(\s*((?:https?:\/\/|www\.)[^)\s]+)[^)]*\)/gi, (m, title, u) => (good(u) ? m : title))
    .replace(TEXT_URL, (u) => (good(u) ? u : tr('[enlace no verificado]')))
}
