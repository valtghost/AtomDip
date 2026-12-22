// Modo Local: horario de estudio pegado -> entrada de propose_habits (un hábito por tema con sus
// días; la hora/duración va en la meta). Lógica pura y determinista: lo que no entiende lo devuelve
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
import { findDayPart, fmtTime, to24 } from './dates.js'
import { cleanTitle, maskQuotes } from './titles.js'
import { splitTasks } from './tasks.js'

const ALL = [0, 1, 2, 3, 4, 5, 6]
const WEEKDAYS = [0, 1, 2, 3, 4]
const SHORT = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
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

const H = '(\\d{1,2})(?:[:.h](\\d{2}))?(?:\\s*(am|pm|a\\.\\s?m\\.|p\\.\\s?m\\.|hrs?|h))?'
const RANGE_RE = new RegExp(`(?:\\bde\\s+(?:las\\s+)?)?\\b${H}\\s*(?:-|–|—|\\ba\\b|\\bhasta\\b)\\s*(?:las\\s+)?${H}(?![\\d:])`)
const SINGLE_RES = [
  new RegExp(`\\b(?:a|desde)\\s+las?\\s+${H}(?:\\s+de\\s+la\\s+(manana|tarde|noche))?(?![\\d:])`),
  /\b(\d{1,2})[:.](\d{2})\s*(am|pm|hrs?|h)?(?![\d:])/,
  /\b(\d{1,2})\s*(am|pm)(?![a-z])/,
]
const DUR_RES = [/\(?\b(\d{1,2})\s*h\s*(\d{2})\s*(?:min)?\)?/, /\(?\b(\d+(?:[.,]\d+)?)\s*(?:h|hr|hrs|horas?)\b\)?/, /\(?\b(\d{1,3})\s*(?:min|mins|minutos)\b\)?/]

const ampm = (s) => (s && /^(am|pm|a\.|p\.)/.test(s) ? s : '')

// -> { label, spans }  (label: "18:00–20:00", "7:00", "2 h", "18:00–20:00 · 2 h" o '')
export function extractTime(text) {
  const f = fold(text)
  const spans = []
  let label = ''
  const r = RANGE_RE.exec(f)
  if (r) {
    // sufijo compartido: "6-8pm"
    const s2 = ampm(r[6]) || ''
    const s1 = ampm(r[3]) || (s2 && Number(r[1]) < Number(r[4]) ? s2 : '')
    const a = to24(r[1], r[2], s1)
    const b = to24(r[4], r[5], s2)
    const explicit = r[2] || r[5] || r[3] || r[6] || /^de\s/.test(r[0])
    if (a && b && (explicit || (b.h * 60 + b.m > a.h * 60 + a.m))) {
      label = `${fmtTime(a.h, a.m)}–${fmtTime(b.h, b.m)}`
      spans.push([r.index, r.index + r[0].length])
    }
  }
  if (!label) {
    for (const re of SINGLE_RES) {
      const m = re.exec(f)
      if (!m) continue
      const t = re === SINGLE_RES[2] ? to24(m[1], null, m[2]) : to24(m[1], m[2], m[4] || ampm(m[3]))
      if (!t) continue
      label = fmtTime(t.h, t.m)
      spans.push([m.index, m.index + m[0].length])
      break
    }
  }
  const rest = removeSpans(f, spans)
  for (const re of DUR_RES) {
    const m = re.exec(rest)
    if (!m) continue
    let dur
    if (re === DUR_RES[0]) dur = `${Number(m[1])} h ${m[2]} min`
    else if (re === DUR_RES[1]) dur = `${m[1].replace('.', ',')} h`
    else dur = `${Number(m[1])} min`
    // índices de `rest` coinciden con `f` solo si no se quitó nada antes; buscar en f
    const idx = f.indexOf(m[0])
    if (idx >= 0) spans.push([idx, idx + m[0].length])
    label = label ? `${label} · ${dur}` : dur
    break
  }
  return { label, spans }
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
  if (!h) { h = { name, days: new Set(), labels: new Map() }; out.map.set(key, h); out.order.push(key) }
  for (const d of days) {
    h.days.add(d)
    if (label && !h.labels.has(d)) h.labels.set(d, label)
  }
}

function goalOf(h) {
  const labels = [...new Set(h.labels.values())]
  if (!labels.length) return ''
  if (labels.length === 1) return cleanText(labels[0], MAX_NOTE)
  const per = [...h.labels.entries()].sort((a, b) => a[0] - b[0]).map(([d, l]) => `${SHORT[d]} ${l}`).join(' · ')
  return cleanText(per.length <= MAX_NOTE ? per : `${labels[0]} (varía según el día)`, MAX_NOTE)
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
    if (fd.days.length) {
      const subjects = freeSubjects(removeSpans(stripped, [...fd.spans, ...t.spans]))
      if (subjects.length) {
        if (/–/.test(t.label)) stats.timeRange = true
        if (fd.days.length > 1) stats.multiDay = true
        for (const s of subjects) add(out, s.name, fd.days, t.label || s.note)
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
  const habits = out.order.map((key, idx) => {
    const h = out.map.get(key)
    const days = [...h.days].sort((a, b) => a - b)
    return { name: h.name, goal: goalOf(h), color: COLORS[idx % COLORS.length], ...(days.length === 7 ? { daily: true } : { days }) }
  })
  return { habits, ignored: out.ignored, stats }
}
