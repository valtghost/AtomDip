// Carpetas en el chat Local: «crea una carpeta Brazo los lunes con curl, fondos y press», varias en
// líneas («Lunes Pecho: press, fondos»), «carpeta de ingredientes para pasta para hoy: …» y «agrega
// curl a la carpeta Brazo». Si falta el nombre, las subtareas o el día, los pregunta.
//
// Cada subtarea puede llevar su hora («Física a las 3pm»). Un horario («carpeta con mi horario de ISIL») se reparte
// en una carpeta por día, con sus cursos y su hora; si no dicen los cursos, se preguntan: no se inventan.
//
// parseFolder(text, env) -> null | { folders: [{ name, time?, items, days|daily|date, schedule? }] } | { into, items }
import { fromKey } from '../../dates.js'
import { isFolder, MAX_SUBTASK_NAME } from '../../folders.js'
import { MAX_FOLDERS } from '../schemas.js'
import { padTime, splitNote } from '../../times.js'
import { findDate, findTime } from './dates.js'
import { reply, tool } from './edit.js'
import { findMatches } from './match.js'
import { extractTime, findDays, parseSchedule, parseSlots } from './schedule.js'
import { cleanTitle, maskQuotes } from './titles.js'
import { capFirst, collapse, fold, removeSpans } from './text.js'

const CREATE = /^[\s¡]*(?:(?:oye|dipas|hola|porfa(?:vor)?|por\s+favor|puedes|podrias|quiero|quisiera|necesito|ayudame\s+a)\b[\s,:]*)*(?:(?:crea|agrega|anade|pon|haz|arma|genera|prepara|organiza)(?:me|r|rme)?\b|hacer(?:me)?\b|poner(?:me)?\b)?\s*(?:(?:una|un|la|el|unas|las|mis|nuevas?|otra)\s+|\d{1,2}\s+)*carpetas?\b[\s,:]*(?:(?:llamad[ao]s?|con\s+(?:el\s+)?nombre(?:\s+de)?|que\s+se\s+llame|de\s+nombre|para\s+(?:la|el|los|las|mi)|para(?!\s+(?:hoy|manana|el)\b)|de(?:l)?)(?![a-z])[\s,:]*)*/
const INTO = /^[\s¡]*(?:agrega|anade|pon|suma|mete|incluye)(?:me|le)?\s+(.+?)\s+(?:a|en)\s+(?:(?:la|mi)\s+)?carpeta\s+(?:de\s+)?(.+?)[\s.!]*$/
const BULLET = /^\s*(?:[-*•·>]+|\d{1,2}[.)])\s+/
const WITH = /\s+(?:con|que\s+(?:tenga|incluya|contenga)|incluye)(?:\s+(?:(?:los|las|estos|estas)\s+)?(?:ejercicios|subtareas|tareas|ingredientes|cosas|pasos))?\s+/

const itemName = (s) => capFirst(collapse(s.replace(BULLET, '').replace(/^[\s,.;:\-–—]+|[\s,.;:\-–—]+$/g, ''))).slice(0, MAX_SUBTASK_NAME)
function splitItems(raw) {
  const parts = raw.split(/\s*(?:[,;•](?!\d)|\n)\s*/).filter((x) => x.trim())
  const last = parts.pop()
  const m = last && /\s+[ye]\s+(?!medi[oa]\b|cuarto\b)/i.exec(last)
  if (last) parts.push(...(m ? [last.slice(0, m.index), last.slice(m.index + m[0].length)] : [last]))
  return parts.map((p) => timed(p.replace(/^\s*(?:y|e)\s+/i, ''))).filter((x) => nameOf(x))
}
const nameOf = (x) => (typeof x === 'string' ? x : x.name)
const named = (q) => (x) => (typeof x === 'string' ? q.restore(x) : { ...x, name: q.restore(x.name) })

// La etiqueta de extractTime («8:00–10:00») -> hora de la subtarea; lo demás queda en su nombre.
function withTime(name, label) {
  const { time, note } = splitNote(label)
  const extra = note ? ` (${note})` : ''
  return { name: `${name.slice(0, MAX_SUBTASK_NAME - extra.length)}${extra}`, ...(time ? { time } : {}) }
}
// Solo si la hora es clara: «press 4 a 6 repeticiones» no lo es.
const CLOCK = /\b(?:a|desde)\s+las?\s|\d:\d{2}|\d\s*(?:am|pm|a\.\s?m|p\.\s?m)\b|\bde\s+la\s+(?:manana|tarde|noche)\b|\bmediodia\b/
function timed(raw) {
  if (!CLOCK.test(fold(raw))) return itemName(raw)
  const t = extractTime(raw)
  const name = itemName(removeSpans(raw, t.spans).replace(/\s+(?:de|a|los|el|en)\s*$/i, ''))
  return name && splitNote(t.label).time ? withTime(name, t.label) : itemName(raw)
}

// ---------- Horario ----------

const SCHEDULE = /^(?:(?:con|de|para)\s+)?(?:(?:el|la|mi|mis|un|los|las|todo|todas|todos)\s+)*(?=(?:horario|clases|cursos)\b)/

// Texto con cursos, días y horas -> carpetas (una por día; los días idénticos van juntos).
function scheduleFolders(name, text, q) {
  const table = parseSchedule(text)
  const slots = table.stats.table ? table.habits.map((h) => ({ name: h.name, days: h.daily ? [0, 1, 2, 3, 4, 5, 6] : h.days, label: h.goal })) : parseSlots(text, { hours: true })
  const items = (d) => slots.filter((s) => (d == null ? !s.days.length : s.days.includes(d))).map((s) => withTime(q.restore(s.name), s.label))
  const out = []
  for (let d = 0; d < 7; d++) {
    const list = items(d)
    if (!list.length) continue
    const same = out.find((f) => JSON.stringify(f.items) === JSON.stringify(list))
    if (same) same.days.push(d)
    else out.push({ name, days: [d], items: list, schedule: true })
  }
  const loose = items(null)
  if (loose.length) out.push({ name, items: loose, schedule: true })
  return out.map((f) => (f.days?.length === 7 ? { name, daily: true, items: f.items, schedule: true } : f))
}

function readSchedule(text, q) {
  const m = SCHEDULE.exec(fold(text))
  if (!m) return null
  const body = text.slice(m[0].length)
  const f = fold(body)
  const stop = [/[:\n,]/.exec(f)?.index, WITH.exec(f)?.index, ...findDays(body).spans.map(([a]) => a)].filter((x) => x != null)
  const at = stop.length ? Math.min(...stop) : body.length
  const name = cleanName(body.slice(0, at), q) || 'Horario'
  const folders = scheduleFolders(name, body.slice(at).replace(/^[\s:,]*(?:con\s+)?/i, ''), q)
  return folders.length ? folders : [{ name, items: [], schedule: true }]
}

// Cuándo: «lunes», «los lunes» o «el lunes» se repiten; «para el lunes», «este lunes», «hoy» o «21 de enero»
// son un solo día. -> { when: {days|daily|date}, rest, error }
function readWhen(s, today) {
  const d = findDate(s, today)
  const once = d && (d.kind !== 'weekday' || /^(?:este|esta|el proximo|proximo|el siguiente|este proximo)$/.test(d.article) || /\bpara\s+$/.test(fold(s.slice(0, d.start))))
  if (once && d.error) return { when: null, rest: s, error: d.error }
  if (once) return { when: { date: d.date, ...(d.statedWeekday != null ? { stated_weekday: d.statedWeekday } : {}) }, rest: removeSpans(s, [[d.start, d.end]]) }
  const w = findDays(s)
  if (!w.days.length) return { when: null, rest: s }
  return { when: w.days.length === 7 ? { daily: true } : { days: w.days }, rest: removeSpans(s, w.spans) }
}

const cleanName = (s, q) => {
  const t = collapse(s.replace(/[()[\]]/g, ' ')).replace(/^[\s,.;:\-–—·]+|[\s,.;:\-–—·]+$/g, '')
  return q.title(cleanTitle(t.replace(/\s+(?:para|los|de|el|en|cada)\s*$/i, '')))
}

// «Lunes Pecho: press, fondos» · «Brazo los lunes con curl y press» · «Lunes: Pecho: press»
function readEntry(line, q, today) {
  let head = line
  let tail = ''
  const cut = (m) => { head = line.slice(0, m.index); tail = line.slice(m.index + m[0].length) }
  let m = /:(?!\d)/.exec(line)
  if (m) cut(m)
  else if ((m = WITH.exec(fold(line)))) cut(m)
  let w = readWhen(head, today)
  // «Gym los lunes a las 6pm con…»: la hora de toda la carpeta.
  const t0 = findTime(w.rest)
  if (t0) w = { ...w, rest: removeSpans(w.rest, [[t0.start, t0.end]]) }
  let name = cleanName(w.rest, q)
  if (!name && w.when && tail) {
    // Solo había días antes de los dos puntos: el nombre viene después.
    const m2 = /:(?!\d)/.exec(tail)
    name = cleanName(m2 ? tail.slice(0, m2.index) : tail, q)
    tail = m2 ? tail.slice(m2.index + 1) : ''
  } else if (!w.when && !w.error && tail) {
    // «…: pasta, tomate y queso para hoy»
    const t = readWhen(tail, today)
    if (t.when) { w = t; tail = t.rest.replace(/\s+(?:para|los|el|en)\s*$/i, '') }
  }
  return { name, ...(t0 ? { time: padTime(t0.time) } : {}), items: splitItems(tail).map(named(q)), ...(w.when || {}), ...(w.error ? { error: w.error } : {}) }
}

export function parseFolder(rawText, env) {
  const raw = String(rawText || '').normalize('NFC').trim()
  if (!/\bcarpetas?\b/.test(fold(raw)) || /[?¿]\s*$/.test(raw)) return null
  const q = maskQuotes(raw)
  const text = q.text.trim()
  const f = fold(text)
  const into = !/\n/.test(text) && INTO.exec(f)
  if (into && !/^(?:un|una|otra|\d+)?\s*(?:nueva\s+)?carpetas?\b/.test(into[1])) {
    const at = f.indexOf(into[1])
    const end = f.lastIndexOf(into[2])
    return { into: q.restore(text.slice(end, end + into[2].length)), items: splitItems(text.slice(at, at + into[1].length)).map(named(q)) }
  }
  const m = CREATE.exec(f)
  if (!m) return null
  const today = fromKey(env.today)
  const sched = readSchedule(text.slice(m[0].length), q)
  if (sched) return { folders: sched }
  const lines = text.slice(m[0].length).split(/\n/).map((l) => l.trim()).filter(Boolean)
  const folders = []
  for (const line of lines) {
    const cur = folders.at(-1)
    if (cur && (BULLET.test(line) || (!/:(?!\d)/.test(line) && !readWhen(line, today).when))) { cur.items.push(...splitItems(line).map(named(q))); continue }
    folders.push(readEntry(line.replace(BULLET, ''), q, today))
  }
  // «Crea carpetas para mi gym:» era solo el encabezado.
  if (folders.length > 1 && !folders[0].items.length && !folders[0].days && !folders[0].daily && !folders[0].date) folders.shift()
  return { folders: folders.length ? folders : [{ name: '', items: [] }] }
}

// ---------- Diálogo ----------

const PASTA = ['Pasta', 'Salsa de tomate', 'Ajo', 'Cebolla', 'Aceite de oliva', 'Queso rallado', 'Sal']
const isPasta = (name) => /\b(?:pasta|fideos|tallarines|espaguetis?|spaghetti)\b/.test(fold(name)) && /\b(?:ingredientes?|cocinar|preparar|receta|compras?)\b/.test(fold(name))
const hasWhen = (f) => !!(f.days || f.daily || f.date)
const list = (names) => names.map((n) => `«${n}»`).join(', ')
const ask = (p, need, text) => ({ ask: { ...p, kind: 'folder', need }, text })

const askItems = (f) => (f.schedule ? `¿Qué cursos van en «${f.name}», qué días y a qué hora? P. ej. «Cálculo lunes y miércoles 8 a 10, Física martes 3pm».` : `¿Qué pongo dentro de «${f.name}»? Sepáralo con comas.`)

function next(p) {
  const { folders } = p
  if (folders.length > MAX_FOLDERS) return reply(`Son ${folders.length} carpetas y el máximo por tarjeta es ${MAX_FOLDERS}. Envíalas en partes.`)
  const bad = folders.find((f) => f.error)
  if (bad) return reply(`${bad.error} Escríbelo de nuevo con la fecha corregida.`)
  if (folders.some((f) => !f.name)) return ask(p, 'name', '¿Cómo se llama la carpeta?')
  for (const f of folders) if (!f.items.length && isPasta(f.name)) { f.items = [...PASTA]; p.template = true }
  const bare = folders.find((f) => !f.items.length)
  if (bare) return ask(p, 'items', askItems(bare))
  const loose = folders.filter((f) => !hasWhen(f))
  if (loose.length) return ask(p, 'when', `¿Qué día le toca a ${list(loose.map((f) => f.name))}? P. ej. «hoy», «los lunes» o «lunes y jueves».`)
  return tool('propose_folders', { folders: folders.map(({ error: _e, schedule: _s, ...f }) => f) }, {},
    p.template ? 'Uso una lista básica de ingredientes (no la busqué en la web): desmarca lo que no uses y confirma.' : 'Revisa la tarjeta: puedes desmarcar carpetas o subtareas antes de confirmar.')
}

export function handleFolder(p, env) {
  if (!p.into) return next(p)
  const r = findMatches((env.habits || []).filter(isFolder), p.into)
  if (!r.candidates.length) return reply(`No encuentro la carpeta «${p.into}». Para crearla: «crea una carpeta ${p.into} los lunes con ${p.items.map(nameOf).join(', ')}».`)
  if (!r.clear) return reply(`Hay varias carpetas parecidas: ${list(r.candidates.map((h) => h.name))}. Repítelo con el nombre completo.`)
  const h = r.candidates[0]
  const when = h.freq.type === 'once' ? { date: h.freq.date } : h.freq.type === 'daily' ? { daily: true } : { days: h.freq.days }
  return tool('propose_folders', { folders: [{ name: h.name, ...when, items: p.items }] }, {}, `Revisa la tarjeta y confirma para agregarlo a «${h.name}».`)
}

export function fillFolder(p, body, env) {
  if (/[?¿]/.test(body)) return null
  const q = maskQuotes(body)
  if (p.need === 'name') {
    const name = cleanName(q.text, q)
    return name ? next({ ...p, folders: p.folders.map((f) => (f.name ? f : { ...f, name })) }) : null
  }
  if (p.need === 'items') {
    const at = p.folders.findIndex((f) => !f.items.length)
    if (p.folders[at]?.schedule) {
      const list = scheduleFolders(p.folders[at].name, q.text, q)
      return list.length ? next({ ...p, folders: p.folders.flatMap((f, i) => (i === at ? list : [f])) }) : null
    }
    const items = splitItems(q.text).map(named(q))
    return items.length ? next({ ...p, folders: p.folders.map((f, i) => (i === at ? { ...f, items } : f)) }) : null
  }
  const w = readWhen(q.text, fromKey(env.today))
  const t = findTime(w.rest)
  if (t) w.rest = removeSpans(w.rest, [[t.start, t.end]])
  if (w.error) return ask(p, 'when', `${w.error} ¿Qué día es?`)
  if (!w.when || collapse(w.rest).split(' ').length > 5) return null
  return next({ ...p, folders: p.folders.map((f) => (hasWhen(f) ? f : { ...f, ...w.when, ...(t && !f.time ? { time: padTime(t.time) } : {}) })) })
}

export function folderPrompt(p) {
  if (p.need === 'name') return '¿Cómo se llama la carpeta?'
  return p.need === 'items' ? askItems(p.folders.find((f) => !f.items.length)) : '¿Qué día le toca? P. ej. «hoy», «los lunes» o «todos los días».'
}
