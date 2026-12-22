// Modo Local: frases de agenda -> entrada de la herramienta propose_events (la MISMA que usa el
// modelo). Aquí solo se interpreta el texto; la validación y la tarjeta son las de siempre.
// Los títulos los limpia titles.js y las tareas unidas por «y» o comas las separa tasks.js.
import { findDate, findDayPart, findTime } from './dates.js'
import { removeSpans } from './text.js'
import { cleanText, MAX_NOTE } from '../schemas.js'
import { cleanTitle, maskQuotes } from './titles.js'
import { looksLikeTask, splitTasks } from './tasks.js'

const BULLET = /^\s*(?:[-*•·>]+|\d{1,2}[.)])\s+/

// Un segmento -> { d (fecha o null), title, note, part } (sin decidir todavía la fecha heredada).
function readSegment(seg, today, title) {
  const d = findDate(seg, today)
  const rest1 = d ? removeSpans(seg, [[d.start, d.end]]) : seg
  const t = findTime(rest1)
  const rest2 = t ? removeSpans(rest1, [[t.start, t.end]]) : rest1
  const own = findDayPart(rest2)
  const part = own || (d && !d.error && findDayPart(seg.slice(d.start, d.end))) // «esta noche»: fecha y momento
  const rest3 = own ? removeSpans(rest2, [[part.start, part.end]]) : rest2
  return {
    d, src: seg,
    title: title(cleanTitle(rest3)),
    note: cleanText([t?.time, part?.label].filter(Boolean).join(' · '), MAX_NOTE),
    // «hoy por la tarde tengo que…»: el momento va antes de la primera tarea y vale para todas.
    leadPart: part && (!own || !cleanTitle(rest2.slice(0, own.start))) ? part.label : '',
  }
}

const eventOf = (r, d) => ({ title: r.title, date: d.date, note: r.note, ...(d.statedWeekday != null ? { stated_weekday: d.statedWeekday } : {}) })

// Títulos de las tareas de un texto (sin fecha): «actualizar mi cv y hacer videos» -> 2 títulos.
export function taskTitles(text, today) {
  const q = maskQuotes(text)
  return q.text.split(/\n|;/).map((l) => l.replace(BULLET, '').trim()).filter(Boolean)
    .flatMap((l) => splitTasks(l, today)).map((s) => readSegment(s, today, q.title)).filter((r) => r.title).map((r) => ({ title: r.title, note: r.note }))
}

// Texto completo -> { events, ignored, errors, missing } (missing: fechas sin título, para preguntar).
// Fechas: cada tarea usa la suya; si no trae, la de la tarea anterior de la frase (la inicial, «hoy»,
// vale para todas) o, si solo se dijo al final, esa. Una lista en varias líneas hereda igual.
export function parseEvents(text, today) {
  const events = []
  const ignored = []
  const errors = []
  const missing = []
  const q = maskQuotes(text)
  let ctx = null // fecha heredable de las líneas anteriores
  let header = null // «Mañana:» o «Hoy tengo que:» a la espera de sus líneas
  let open = false
  for (const raw of q.text.split(/\n|;/)) {
    const line = raw.replace(BULLET, '').trim()
    if (!line) continue
    const list = splitTasks(line, today).map((s) => readSegment(s, today, q.title))
    const bad = list.find((r) => r.d?.error)
    if (bad) { errors.push(bad.d.error); continue }
    const first = list.find((r) => r.d)
    if (!first) {
      if (ctx && (open || raw.trim() !== line || looksLikeTask(line, today))) { for (const r of list) if (r.title) { events.push(eventOf(r, ctx)); header = null } } else ignored.push(q.restore(line))
      continue
    }
    if (list.length === 1 && (!list[0].title || /:\s*$/.test(line))) {
      if (header) missing.push(header)
      ctx = list[0].d
      header = { date: ctx.date, note: list[0].note, src: q.restore(line) }
      open = true
      continue
    }
    open = false
    let cur = first.d
    list.forEach((r, i) => {
      if (r.d) cur = r.d
      if (i > 0 && !r.note && list[0].leadPart) r.note = list[0].leadPart
      // «el lunes y el martes gimnasio»: el lado sin título toma el del otro lado.
      if (!r.title) r.title = list.slice(i + 1).concat(list.slice(0, i).reverse()).find((x) => x.title)?.title || ''
      if (r.title) events.push(eventOf(r, cur))
      else missing.push({ date: cur.date, note: r.note, src: q.restore(r.src) })
    })
    ctx = cur
  }
  if (header) missing.push(header)
  for (const m of missing) errors.push(`Falta qué agendar en «${cleanText(m.src, 60)}».`)
  return { events, ignored, errors, missing }
}
