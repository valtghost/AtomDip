// Modo Local: horario de estudio pegado -> entrada de propose_habits (un hábito por tema con sus
// días y su hora; con horas distintas según el día, uno por hora). Lógica pura y determinista: lo que no entiende lo devuelve
// en `ignored` para avisar, nunca lo adivina. Los duplicados con hábitos existentes los resuelve
// buildHabitsProposal (la misma lógica que con el modelo).
//
// Formatos admitidos (con o sin tildes, mayúsculas indistintas):
//  1. "Lunes: Matemáticas 18:00-20:00, Física 20:00-21:00"   (día(s): temas separados por , ; |)
//  2. "Matemáticas: lunes y miércoles 18:00-20:00"            (tema: días [hora])
//  3. "Lun/Mié/Vie - Inglés", "L-V: Inglés 7:00", "lunes a viernes - Lectura"
//  4. Bloques: una línea "Lunes" y debajo "- Matemáticas 18:00"
//  5. Tablas con los días como encabezado de columna, separadas por tabulador, "|", ",", ";" o
//     espacios; la primera columna puede ser la hora ("18:00-20:00 | Mate | Física").
//  6. Texto libre por línea: "Inglés de lunes a viernes a las 7", "Química los martes 2 h".
import { capFirst, collapse, DAYWORD_RE, dayIndex, fold, removeSpans } from './text.js'
import { cleanText, MAX_NOTE, MAX_TITLE, normName } from '../schemas.js'
import { findDayPart, findTime, fmtTime, guess24, partOf, to24 } from './dates.js'
import { parseDuration } from './duration.js'
import { fmtDuration } from '../../timers.js'
import { cleanTitle, maskQuotes } from './titles.js'
import { splitTasks } from './tasks.js'

const ALL = [0, 1, 2, 3, 4, 5, 6]
const WEEKDAYS = [0, 1, 2, 3, 4]
const COLORS = ['sky', 'violet', 'rose', 'amber', 'orange', 'teal', 'emerald', 'slate']

const SPECIAL = [
  [/\b(?:todos\s+los\s+dias|a\s+diario|diario|diariamente|cada\s+dia|de\s+lunes\s+a\s+domingo)\b/, ALL],
  [/\b(?:entre\s+semana|dias\s+de\s+semana|dias\s+habiles|dias\s+laborables)\b/, WEEKDAYS],
  [/\b(?:los\s+)?fines?\s+de\s+semana\b/, [5, 6]],
]

const range = (a, b) => {
  const out = []
  for (let i = a; ; i = (i + 1) % 7) { out.push(i); if (i === b || out.length > 7) break }
  return out
}
const uniq = (arr) => [...new Set(arr)].sort((a, b) => a - b)

// Especificación de días "pura" (solo días y conectores). Devuelve días o null.
export function parseDaySpec(str) {
  let f = fold(str).trim().replace(/[.:]+$/, '').trim()
  if (!f) return null
  for (const [re, days] of SPECIAL) if (re.test(f) && !f.replace(re, '').replace(/[\s,y]+/g, '')) return [...days]
  f = f.replace(/^(?:(?:todos\s+)?los|las|cada|de|el|del)\s+/, '')
  const parts = f.split(/\s*[-–—]\s*/)
  // Rango: "lunes a viernes", "lun-vie", "L-V", "de lunes a viernes"
  const rm = /^(\S+)\s+(?:a|al|hasta)\s+(\S+)$/.exec(f)
  if (rm) {
    const a = dayIndex(rm[1], true)
    const b = dayIndex(rm[2], true)
    if (a != null && b != null) return uniq(range(a, b))
  }
  if (parts.length === 2 && !/[\s,/]/.test(f.replace(/\s*[-–—]\s*/, ''))) {
    const a = dayIndex(parts[0], true)
    const b = dayIndex(parts[1], true)
    if (a != null && b != null) return uniq(range(a, b))
  }
  const tokens = f.split(/[\s,/;|&+\-–—]+/).filter((t) => t && !/^(?:y|e|los|las|el|de|cada)$/.test(t))
  if (!tokens.length || tokens.length > 7) return null
  const letters = tokens.every((t) => t.replace(/\.$/, '').length === 1)
  const out = []
  let mSeen = false
  for (const t of tokens) {
    let d = dayIndex(t, letters)
    if (d == null) return null
    // "L M M J V": la segunda M es miércoles
    if (letters && t === 'm') { if (mSeen && !tokens.includes('x')) d = 2; mSeen = true }
    out.push(d)
  }
  return uniq(out)
}

// Días mencionados dentro de texto libre. Devuelve { days, spans }.
export function findDays(text) {
  const f = fold(text)
  const days = []
  const spans = []
  const taken = (s, e) => spans.some(([a, b]) => s < b && e > a)
  for (const [re, ds] of SPECIAL) {
    const m = new RegExp(re.source, 'g').exec(f)
    if (m) { days.push(...ds); spans.push([m.index, m.index + m[0].length]) }
  }
  const rangeRe = new RegExp(`\\b(?:de\\s+)?(${DAYWORD_RE})\\s*(?:-|–|—|\\ba\\b|\\bal\\b|\\bhasta\\b)\\s*(${DAYWORD_RE})(?![a-z])`, 'g')
  let m
  while ((m = rangeRe.exec(f))) {
    if (taken(m.index, m.index + m[0].length)) continue
    const a = dayIndex(m[1])
    const b = dayIndex(m[2])
    if (a == null || b == null) continue
    days.push(...range(a, b))
    spans.push([m.index, m.index + m[0].length])
  }
  const oneRe = new RegExp(`\\b(?:(?:todos\\s+)?los\\s+|cada\\s+|el\\s+)?(${DAYWORD_RE})(?![a-z])`, 'g')
  while ((m = oneRe.exec(f))) {
    if (taken(m.index, m.index + m[0].length)) continue
    const d = dayIndex(m[1])
    if (d == null) continue
    days.push(d)
    spans.push([m.index, m.index + m[0].length])
  }
  return { days: uniq(days), spans }
}

// ---------- Horas y duración ----------

const H = '(\\d{1,2})(?:[:.h](\\d{2}))?(?:\\s*(am|pm|a\\.\\s?m\\.|p\\.\\s?m\\.|hrs?|h)(?![a-z]))?'
const RANGE_RE = new RegExp(`(?:\\bde\\s+(?:las\\s+)?)?\\b${H}\\s*(?:-|–|—|\\ba\\b|\\bhasta\\b)\\s*(?:las\\s+)?${H}(?:\\s+de\\s+la\\s+(manana|tarde|noche))?(?![\\d:])`)
const ampm = (s) => (s && /^(am|pm|a\.|p\.)/.test(s) ? s : '')
const mask = (s, spans) => spans.reduce((t, [a, b]) => `${t.slice(0, a)}${' '.repeat(b - a)}${t.slice(b)}`, s)

// -> { label, spans, assumed }  (label: "18:00–20:00", "7:00", "2 h", "18:00–20:00 · 2 h" o ''). La
// herramienta reparte después la etiqueta: la hora a su campo y la duración al temporizador (schemas.js).
export function extractTime(text) {
  const f = fold(text)
  const spans = []
  let label = ''
  let assumed = false
  const r = RANGE_RE.exec(f)
  if (r) {
    // sufijo compartido: "6-8pm", "de 3 a 5 de la tarde"
    const s2 = ampm(r[6]) || r[7] || (/^h/.test(r[6] || '') ? r[6] : '')
    const s1 = r[3] || (s2 && Number(r[1]) < Number(r[4]) ? s2 : '')
    const raw = [to24(r[1], r[2]), to24(r[4], r[5])]
    const a = guess24(r[1], r[2], s1, { loose: !r[2], part: partOf(f) })
    let b = to24(r[4], r[5], s2)
    const mins = (t) => t.h * 60 + t.m
    const explicit = r[2] || r[5] || r[3] || r[6] || r[7] || /^de\s/.test(r[0])
    if (a && b && raw[0] && raw[1] && (explicit || mins(raw[1]) > mins(raw[0]))) {
      if (!ampm(r[6]) && mins(b) <= mins(a) && b.h < 12 && mins(b) + 720 > mins(a)) b = { h: b.h + 12, m: b.m }
      label = `${fmtTime(a.h, a.m)}–${fmtTime(b.h, b.m)}`
      assumed = a.assumed
      spans.push([r.index, r.index + r[0].length])
    }
  }
  if (!label) {
    const t = findTime(text)
    if (t) { label = t.time; assumed = t.assumed; spans.push([t.start, t.end]) }
  }
  const rest = mask(text, spans)
  const d = parseDuration(rest)
  if (d && !d.error) {
    // «(2 h)»: los paréntesis se van con ella.
    const open = /\(\s*$/.exec(rest.slice(0, d.start))
    const close = /^\s*\)/.exec(rest.slice(d.end))
    spans.push(open && close ? [open.index, d.end + close[0].length] : [d.start, d.end])
    label = [label, fmtDuration(d.seconds)].filter(Boolean).join(' · ')
  }
  return { label, spans, assumed }
}

// «Física martes 3»: en un horario de clases es la hora (en otro sitio sería la fecha, el martes 3).
const bareHour = (s) => s.replace(/(\b(?:lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bados?|domingos?))\s+(1[0-2]|[1-9])\s*$/i, '$1 a las $2')

// La hora que quedó en una propuesta, ¿se supuso? Mira lo que escribió el usuario: si dijo esa hora sin
// aclarar («a las 3») y en ningún momento la aclaró («3 pm», «15:00»), sí. Vale igual para Local y modelos.
export function assumedTime(text, time) {
  if (!time) return false
  const same = (t) => { const [h, m] = t.split(':').map(Number); return h % 12 === Number(time.slice(0, 2)) % 12 && m === Number(time.slice(3)) }
  // Decide la última línea que la menciona: un «3pm» de otro mensaje no aclara este «a las 3».
  for (const line of String(text || '').split(/\n/).reverse()) {
    let found = false
    for (const s of [line, ...line.split(/[,;]|\s+y\s+(?!media\b|cuarto\b)/i)]) {
      const t = extractTime(bareHour(s))
      const start = /^\d{1,2}:\d{2}/.exec(t.label)?.[0]
      if (!start || !same(start)) continue
      if (!t.assumed) return false
      found = true
    }
    if (found) return true
  }
  return false
}

// ---------- Temas ----------

const SKIP_SUBJECT = /^(?:libre|descanso|nada|receso|break|recreo|x|-+|—|–|\.+|n\/a)$/
const FILLER = /^(?:los|las|el|la|de|del|y|e|a|al|cada|todos|dias?|semana|horas?|hrs?|en|por|para|con)$/

export function cleanSubject(raw) {
  let s = collapse(raw.replace(/^\s*(?:[-*•·>]+|\d{1,2}[.)])\s+/, '').replace(/[()[\]]/g, ' '))
  for (let i = 0; i < 8; i++) {
    const words = s.split(/\s+/)
    if (words.length > 1 && FILLER.test(fold(words[0]).replace(/[,.;:]+$/, ''))) { s = words.slice(1).join(' '); continue }
    if (words.length > 1 && FILLER.test(fold(words[words.length - 1]).replace(/^[,.;:]+|[,.;:]+$/g, ''))) { s = words.slice(0, -1).join(' '); continue }
    break
  }
  s = s.replace(/^[\s,.;:\-–—/|+]+|[\s,.;:\-–—/|+]+$/g, '').replace(/\s*,\s*,+/g, ',')
  const f = fold(s)
  if (!/[a-z]/.test(f) || f.length < 2 || SKIP_SUBJECT.test(f) || FILLER.test(f)) return ''
  return cleanText(capFirst(s), MAX_TITLE)
}

const isHeaderish = (line) => /\b(horario|cronograma|semana|plan|estudio|clases|materias|te paso|mi )/.test(fold(line)) && !findDays(line).days.length

// Separador "tema/días" de una línea: ":" que no esté entre dígitos, o " - " / " – " / " — ".
function splitSep(line) {
  const m = /(?<!\d):(?!\d)|\s[-–—]\s/.exec(line)
  if (!m) return null
  return [line.slice(0, m.index), line.slice(m.index + m[0].length)]
}

// ---------- Tablas ----------

const SEPS = [/\t/, /\s*\|\s*/, /\s*,\s*/, /\s*;\s*/, /\s{2,}/, /\s+/]
const isTimeCell = (c) => !!c && extractTime(c).label !== '' && !cleanSubject(removeSpans(c, extractTime(c).spans))

function headerOf(line) {
  for (const sep of SEPS) {
    const cells = line.replace(/^\s*\|\s*|\s*\|\s*$/g, '').split(sep).map((c) => c.trim())
    if (cells.length < 2) continue
    const days = cells.map((c) => (c ? (parseDaySpec(c)?.length === 1 ? parseDaySpec(c)[0] : null) : null))
    // "L M M J V": la segunda M es miércoles (si no hay X)
    const ms = cells.map((c, k) => (fold(c) === 'm' ? k : -1)).filter((k) => k >= 0)
    if (ms.length === 2 && !cells.some((c) => fold(c) === 'x')) days[ms[1]] = 2
    const nDays = days.filter((d) => d != null).length
    const firstLabel = days[0] == null && (!cells[0] || /^(?:hora|horario|horas|tema|materia|curso|bloque|#)$/.test(fold(cells[0])))
    if (nDays >= 2 && (nDays === cells.length || (firstLabel && nDays === cells.length - 1))) return { sep, cells, days, timeCol: firstLabel }
  }
  return null
}

function parseTable(lines, start, header, out) {
  let i = start + 1
  for (; i < lines.length; i++) {
    const line = lines[i]
    if (!line.trim()) break
    let cells = line.replace(/^\s*\|\s*|\s*\|\s*$/g, '').split(header.sep).map((c) => c.trim())
    let rowTime = ''
    if (header.timeCol) {
      rowTime = cells[0] ? extractTime(cells[0]).label : ''
      cells = cells.slice(1)
    } else if (cells.length === header.cells.length + 1 && isTimeCell(cells[0])) {
      rowTime = extractTime(cells[0]).label
      cells = cells.slice(1)
    }
    const dayCols = header.timeCol ? header.days.slice(1) : header.days
    if (cells.length > dayCols.length || (header.sep.source === '\\s+' && cells.length !== dayCols.length)) { out.ignored.push(line.trim()); continue }
    let any = false
    cells.forEach((c, k) => {
      if (!c) return
      const t = extractTime(c)
      const subject = cleanSubject(removeSpans(c, t.spans))
      if (!subject) return
      add(out, subject, [dayCols[k]], t.label || rowTime)
      any = true
    })
    if (!any && cells.some((c) => cleanSubject(c))) out.ignored.push(line.trim())
  }
  return i
}

// ---------- Acumulador ----------

function add(out, name, days, label) {
  const key = normName(name)
  let h = out.map.get(key)
  if (!h) { h = { name, slots: [] }; out.map.set(key, h); out.order.push(key) }
  for (const d of days) if (!h.slots.some((s) => s.day === d && s.label === label)) h.slots.push({ day: d, label: label || '' })
}

// Un hábito tiene una sola hora: con horas distintas según el día sale uno por hora, con sus días. Si solo
// se dijo una, vale para todos sus días.
function groupsOf(h) {
  const labels = [...new Set(h.slots.map((s) => s.label).filter(Boolean))]
  const days = (list) => [...new Set(list.map((s) => s.day))].sort((a, b) => a - b)
  if (labels.length < 2) return [{ goal: cleanText(labels[0] || '', MAX_NOTE), days: days(h.slots) }]
  return [...new Set(h.slots.map((s) => s.label))].map((l) => ({ goal: cleanText(l, MAX_NOTE), days: days(h.slots.filter((s) => s.label === l)) }))
}

const BULLETS = /^\s*(?:[-*•·>]+|\d{1,2}[.)])\s+/

// «Cálculo lunes 8 a 10 y miércoles 10 a 12, Física martes 3pm» -> [{ name, days, label }]. Cada tramo toma lo
// que no dice (el tema o los días) del anterior; days: [] si nunca se dijo ninguno.
// hours: un número suelto tras el día es una hora (horarios de clases).
export function parseSlots(text, { hours = false } = {}) {
  const pieces = []
  for (const line of String(text || '').replace(/\r/g, '').split(/\n|;/)) {
    if (!line.trim()) continue
    let first = true
    for (const part of line.replace(BULLETS, '').split(/,(?!\d)/)) {
      // «y» separa solo si a cada lado hay una hora («lunes a las 3 y miércoles a las 5»), no «lunes y miércoles».
      let cur = ''
      for (const s of part.split(/(\s+y\s+)/i)) {
        if (cur && /^\s+y\s+$/i.test(s)) { cur += '\u0001'; continue }
        const [a, b] = cur.split('\u0001')
        if (b === '' && a != null && !(extractTime(a).label && extractTime(s).label)) cur = `${a} y ${s}`
        else if (b === '') { pieces.push({ s: a, first }); first = false; cur = s } else cur += s
      }
      pieces.push({ s: cur.replace('\u0001', ''), first })
      first = false
    }
  }
  const out = []
  let days = []
  let name = ''
  let waiting = [] // «lunes, miércoles Cálculo…»: días a la espera de su tema
  for (const { s: raw, first } of pieces) {
    const s = hours ? bareHour(raw) : raw
    const fd = findDays(s)
    const t = extractTime(s)
    const subject = cleanSubject(cleanTitle(removeSpans(s, [...fd.spans, ...t.spans]).replace(/[()[\]:]/g, ' ')))
    if (fd.days.length) { days = uniq([...waiting, ...fd.days]); waiting = [] }
    if (!subject && !t.label) { waiting = days; if (first) name = ''; continue }
    if (subject) name = subject
    waiting = []
    if (name) out.push({ name, days, label: t.label })
  }
  return out
}

// Texto libre («tengo que correr y estirar los lunes») -> temas con título limpio, uno por tarea. El
// momento («por las mañanas») va a la nota; lo que esté entre comillas se conserva tal cual.
export function freeSubjects(raw) {
  const q = maskQuotes(raw)
  return splitTasks(q.text, null).map((s) => {
    const part = findDayPart(s)
    const name = q.title(cleanTitle((part ? removeSpans(s, [[part.start, part.end]]) : s).replace(/[()[\]]/g, ' ')))
    return { name, note: part?.label || '' }
  }).filter((x) => cleanSubject(x.name))
}

// Texto -> { habits: [{ name, goal, color, days }], ignored: [líneas], stats }
export function parseSchedule(text) {
  const out = { map: new Map(), order: [], ignored: [] }
  const lines = text.replace(/\r/g, '').split('\n')
  const stats = { parsedLines: 0, table: false, multiDay: false, timeRange: false, separator: false, plural: false }
  let current = null // días del bloque actual ("Lunes" en una línea y temas debajo)
  let blockBullets = null // si los temas del bloque llevan viñeta, una línea sin viñeta no es un tema
  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i]
    const line = rawLine.trim()
    if (!line) { current = null; continue }
    const header = headerOf(line)
    if (header) {
      stats.table = true
      const before = out.order.length
      i = parseTable(lines, i, header, out) - 1
      if (out.order.length > before) stats.parsedLines += 1
      continue
    }
    const stripped = line.replace(/^\s*(?:[-*•·>]+|\d{1,2}[.)])\s+/, '')
    if (/\b(?:los|cada)\s+/.test(fold(stripped)) && findDays(stripped).days.length) stats.plural = true
    const sep = splitSep(stripped)
    let handled = false
    if (sep) {
      const [left, right] = sep
      const leftDays = parseDaySpec(left)
      if (leftDays) {
        stats.separator = true
        if (leftDays.length > 1) stats.multiDay = true
        if (!right.trim()) { current = leftDays; blockBullets = null; continue }
        let got = 0
        for (const item of right.split(/\s*[,;|]\s*|\s+\+\s+/)) {
          const t = extractTime(item)
          if (/–/.test(t.label)) stats.timeRange = true
          const subject = cleanSubject(removeSpans(item, t.spans))
          if (subject) { add(out, subject, leftDays, t.label); got++ }
        }
        if (got) { stats.parsedLines++; handled = true }
      } else {
        const fd = findDays(right)
        const leftHasDays = findDays(left).days.length > 0
        if (fd.days.length && !leftHasDays) {
          const subject = cleanSubject(left)
          if (subject) {
            const t = extractTime(right)
            if (/–/.test(t.label)) stats.timeRange = true
            if (fd.days.length > 1) stats.multiDay = true
            stats.separator = true
            add(out, subject, fd.days, t.label)
            stats.parsedLines++
            handled = true
          }
        }
      }
    }
    if (handled) continue
    const pure = parseDaySpec(stripped)
    if (pure) { current = pure; blockBullets = null; continue }
    const fd = findDays(stripped)
    const t = extractTime(stripped)
    // Varias horas en la misma línea: «tenis los lunes a las 3 y los miércoles a las 5».
    const slots = fd.days.length > 1 ? parseSlots(stripped) : []
    if (new Set(slots.map((x) => x.label).filter(Boolean)).size > 1 && slots.every((x) => x.days.length)) {
      stats.multiDay = true
      for (const x of slots) add(out, x.name, x.days, x.label)
      stats.parsedLines++
      continue
    }
    if (fd.days.length) {
      const subjects = freeSubjects(removeSpans(stripped, [...fd.spans, ...t.spans]))
      if (subjects.length) {
        if (/–/.test(t.label)) stats.timeRange = true
        if (fd.days.length > 1) stats.multiDay = true
        for (const s of subjects) add(out, s.name, fd.days, [t.label, s.note].filter(Boolean).join(' · '))
        stats.parsedLines++
        continue
      }
    } else if (current) {
      const bullet = stripped !== line
      if (blockBullets === null) blockBullets = bullet
      const subject = cleanSubject(removeSpans(stripped, t.spans))
      if (subject && bullet === blockBullets) {
        if (/–/.test(t.label)) stats.timeRange = true
        add(out, subject, current, t.label)
        stats.parsedLines++
        continue
      }
    }
    if (!current && isHeaderish(line)) continue // título del horario: se ignora en silencio
    if (/[a-z]/i.test(fold(line))) out.ignored.push(line)
  }
  const habits = out.order.flatMap((key, idx) => groupsOf(out.map.get(key)).map(({ goal, days }) => (
    { name: out.map.get(key).name, goal, color: COLORS[idx % COLORS.length], ...(days.length === 7 ? { daily: true } : { days }) })))
  return { habits, ignored: out.ignored, stats }
}
