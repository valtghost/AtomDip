// Modo Local: frases de agenda -> entrada de la herramienta propose_events (la MISMA que usa el
// modelo). Aquí solo se interpreta el texto; la validación y la tarjeta son las de siempre.
import { findDate, findDayPart, findTime } from './dates.js'
import { capFirst, collapse, fold, removeSpans } from './text.js'
import { cleanText, MAX_NOTE, MAX_TITLE } from '../schemas.js'

const LEAD = /^(?:(?:oye|dipas|hola|porfa(?:vor)?|por\s+favor)\b[\s,:]*|(?:agenda(?:me|r|lo|la)?|agendar|anota(?:me|r|lo)?|apunta(?:me|r|lo)?|recuerdame|recordarme|recuerda(?:me)?|pon(?:me|er)?|programa(?:me|r)?|anade|anadir|agrega(?:me|r)?|crea(?:r)?|registra(?:r)?|guarda(?:r)?|tengo\s+que|tengo|hay\s+que|hay|voy\s+a|debo|necesito|quiero|me\s+toca|toca)\b[\s,:]*)+/
const EDGE_WORDS = /^(?:el|la|los|las|para|de|del|a|al|en|que|un|una|y|e|con|por|sobre)$/

// Limpia el título que queda tras quitar fecha y hora.
export function cleanTitle(raw) {
  let s = collapse(raw.replace(/[¿?¡!]+/g, ' ').replace(/\s+([,.;:])/g, '$1'))
  for (let i = 0; i < 6; i++) {
    const f = fold(s)
    const lead = LEAD.exec(f)
    if (lead && lead[0].length) { s = s.slice(lead[0].length); continue }
    const words = s.split(/\s+/)
    const firstF = fold(words[0] || '').replace(/[,.;:-]+$/, '')
    const lastF = fold(words[words.length - 1] || '').replace(/^[,.;:-]+/, '')
    if (words.length > 1 && EDGE_WORDS.test(firstF)) { s = words.slice(1).join(' '); continue }
    if (words.length > 1 && EDGE_WORDS.test(lastF.replace(/[,.;:-]+$/, ''))) { s = words.slice(0, -1).join(' '); continue }
    break
  }
  s = s.replace(/^[\s,.;:\-–—]+|[\s,.;:\-–—]+$/g, '')
  if (words1(s) && EDGE_WORDS.test(fold(s))) s = ''
  return cleanText(capFirst(s), MAX_TITLE)
}
const words1 = (s) => s.split(/\s+/).length === 1

// Un segmento -> { title, date, note, stated_weekday? } | { error } | null (sin fecha).
export function parseEventSegment(seg, today) {
  const d = findDate(seg, today)
  if (!d) return null
  if (d.error) return { error: d.error }
  const rest1 = removeSpans(seg, [[d.start, d.end]])
  const t = findTime(rest1)
  const rest2 = t ? removeSpans(rest1, [[t.start, t.end]]) : rest1
  const part = findDayPart(rest2)
  const rest3 = part ? removeSpans(rest2, [[part.start, part.end]]) : rest2
  const title = cleanTitle(rest3)
  const note = cleanText([t?.time, part?.label].filter(Boolean).join(' · '), MAX_NOTE)
  return { title, date: d.date, note, ...(d.statedWeekday != null ? { stated_weekday: d.statedWeekday } : {}) }
}

// Texto completo -> { events, ignored, errors, missing } (missing: fechas sin título, para preguntar). Varios eventos: uno por línea o separados por ";",
// o por " y " cuando cada lado trae su propia fecha ("el lunes dentista y el martes gimnasio").
export function parseEvents(text, today) {
  const events = []
  const ignored = []
  const errors = []
  const missing = []
  const segments = text.split(/\n|;/).map((s) => s.trim()).filter(Boolean)
  for (const seg of segments) {
    const parts = seg.split(/\s+y\s+/i)
    const parsed = parts.length > 1 ? parts.map((p) => parseEventSegment(p, today)) : null
    const list = parsed && parsed.every(Boolean) ? parsed : [parseEventSegment(seg, today)]
    // "el lunes y el martes gimnasio": el lado sin título toma el del otro lado.
    for (let i = 0; i < list.length; i++) {
      const e = list[i]
      if (e && !e.error && !e.title) {
        const donor = list.slice(i + 1).concat(list.slice(0, i).reverse()).find((x) => x && !x.error && x.title)
        if (donor) e.title = donor.title
      }
    }
    list.forEach((e, i) => {
      const src = list.length > 1 ? parts[i] : seg
      if (!e) ignored.push(src)
      else if (e.error) errors.push(e.error)
      else if (!e.title) { errors.push(`Falta qué agendar en «${cleanText(src, 60)}».`); missing.push({ date: e.date, note: e.note }) }
      else events.push(e)
    })
  }
  return { events, ignored, errors, missing }
}
