// Búsqueda difusa y determinista de hábitos y eventos por nombre (lógica pura, sin React).
// La usan el modo Local (borrar «el hábito de correr») y la herramienta find_items de los modelos.
//
// - Normaliza: minúsculas, sin tildes ni signos.
// - Ignora artículos y preposiciones (el, de, mi…) y, si queda algo más, palabras genéricas
//   (hábito, evento, cita, clase…): «la clase de inglés» busca «inglés».
// - Cada palabra buscada se compara con las del nombre: igual (1), prefijo (0,85 / 0,75) o misma
//   raíz (0,7: «dibujo» ~ «dibujar», «correr» ~ «corriendo» no, pero «corre» sí).
// - Una errata de una letra en palabras de 6 o más cuenta como parecida (0,65).
// - Nombre citado cortado («Crea un hábito para salir a…»): si lo escrito es el principio del nombre
//   (12 caracteres o más) suma 0,8, para que gane a otros que solo comparten palabras.
// - Un elemento es candidato si la media de sus palabras buscadas llega a 0,6. Puntuación final =
//   media + 0,2 × parte del nombre cubierta (+1 si el nombre coincide entero). Se quedan los que
//   están a menos de 0,35 del mejor: si queda uno (o una coincidencia exacta única) es una
//   coincidencia clara; si quedan varios, hay que preguntar cuál.
import { fromKey } from '../../dates.js'
import { freqLabel, isScheduled } from '../../habits.js'
import { isFolder, kindOf } from '../../folders.js'
import { fmtDuration } from '../../timers.js'
import { fmtTime, noteOf, readFormat, sortItems, timeOf } from '../../times.js'
import { normName } from '../schemas.js'

const isOnce = (h) => (h.freq.type === 'once' ? 1 : 0)

const STOP = new Set(['el', 'la', 'los', 'las', 'lo', 'un', 'una', 'unos', 'unas', 'de', 'del', 'al', 'a', 'en', 'y', 'e', 'o', 'mi', 'mis', 'tu', 'tus', 'su', 'sus', 'para', 'por', 'con', 'que', 'se', 'me'])
const GENERIC = new Set(['habito', 'habitos', 'evento', 'eventos', 'actividad', 'actividades', 'recordatorio', 'recordatorios', 'tarea', 'tareas', 'pendiente', 'pendientes', 'cita', 'citas', 'clase', 'clases', 'curso', 'carpeta', 'carpetas', 'sesion', 'llamado', 'llamada', 'nombre'])

export const words = (s) => normName(s).replace(/[^a-z0-9ñ ]+/g, ' ').split(/\s+/).filter(Boolean)

// Palabras significativas de una búsqueda.
export function queryTokens(q) {
  const base = words(q).filter((w) => !STOP.has(w))
  const specific = base.filter((w) => !GENERIC.has(w))
  return specific.length ? specific : base
}
export const nameTokens = (n) => words(n).filter((w) => !STOP.has(w))

const root = (t) => (t.length > 4 ? t.replace(/(?:ando|iendo|ar|er|ir|os|as|es|o|a|s)$/, '') : t)

export function tokenScore(q, n) {
  if (q === n) return 1
  if (q.length >= 3 && n.startsWith(q)) return 0.85
  if (n.length >= 3 && q.startsWith(n)) return 0.75
  const rq = root(q)
  const rn = root(n)
  if (rq.length >= 4 && rn.length >= 4 && (rq === rn || rq.startsWith(rn) || rn.startsWith(rq))) return 0.7
  if (q.length >= 6 && n.length >= 6 && oneTypo(q, n)) return 0.65
  return 0
}

// ¿Difieren en una sola letra (cambiada, de más o de menos)?
function oneTypo(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false
  let i = 0
  while (i < a.length && i < b.length && a[i] === b[i]) i++
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1)
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1)
}

const isPrefix = (query, name) => {
  const q = words(query).join(' ')
  return q.length >= 12 && words(name).join(' ').startsWith(q)
}

export function scoreName(query, name) {
  const Q = queryTokens(query)
  const N = nameTokens(name)
  if (!Q.length || !N.length) return 0
  const used = new Set()
  let sum = 0
  for (const q of Q) {
    let best = 0
    let bi = -1
    N.forEach((n, i) => { const s = tokenScore(q, n); if (s > best) { best = s; bi = i } })
    sum += best
    if (bi >= 0) used.add(bi)
  }
  const mean = sum / Q.length
  if (mean < 0.6) return 0
  const exact = Q.join(' ') === N.join(' ') || words(query).filter((w) => !STOP.has(w)).join(' ') === N.join(' ')
  return mean + 0.2 * (used.size / N.length) + (exact ? 1 : isPrefix(query, name) ? 0.8 : 0)
}

// Similitud por bigramas (Dice), para sugerir el nombre más parecido cuando no hay candidatos.
function bigrams(s) {
  const t = ` ${s} `
  const out = []
  for (let i = 0; i < t.length - 1; i++) out.push(t.slice(i, i + 2))
  return out
}
function dice(a, b) {
  const A = bigrams(a)
  const B = bigrams(b)
  if (!A.length || !B.length) return 0
  const pool = [...B]
  let hit = 0
  for (const g of A) { const i = pool.indexOf(g); if (i >= 0) { hit++; pool.splice(i, 1) } }
  return (2 * hit) / (A.length + B.length)
}

// Etiqueta corta para listas y preguntas: «Dibujar (hábito · Vie)», «Dentista (evento · lun, 21 dic 2026)».
export function itemLabel(h) {
  if (h.freq.type === 'once') return `${h.name} (${isFolder(h) ? 'carpeta' : 'evento'} · ${fromKey(h.freq.date).toLocaleDateString('es', { weekday: 'short', day: 'numeric', month: 'short' })}${clock(h)})`
  return `${h.name} (${isFolder(h) ? 'carpeta' : 'hábito'} · ${freqLabel(h.freq)}${clock(h)})`
}
const clock = (h) => (timeOf(h) ? ` · ${fmtTime(timeOf(h), readFormat())}` : '')

// habits: lista del store. query: texto (puede ir vacío si hay fecha). date: 'YYYY-MM-DD' opcional.
// Devuelve { candidates: [habit], clear: bool, exact: habit|null, closest: habit|null, dateMiss: bool }.
//  - Con fecha: solo eventos de ese día y hábitos que caen ese día. Si con la fecha no hay nada pero
//    sin ella sí, se usan esos (dateMiss: true) para decir «ese día no está, encontré…».
//  - Sin texto (solo fecha): todos los de ese día.
export function findMatches(habits, query, { date = '', limit = 10 } = {}) {
  const list = Array.isArray(habits) ? habits : []
  const hasQuery = queryTokens(query || '').length > 0
  const onDate = (h) => !date || isScheduled(h, fromKey(date))
  const rank = (pool) => pool
    .map((h) => ({ h, s: hasQuery ? scoreName(query, h.name) : 1 }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || isOnce(b.h) - isOnce(a.h) || a.h.name.localeCompare(b.h.name, 'es'))
  let ranked = rank(list.filter(onDate))
  let dateMiss = false
  if (!ranked.length && date && hasQuery) {
    ranked = rank(list)
    dateMiss = ranked.length > 0
  }
  if (!ranked.length) {
    let closest = null
    if (hasQuery) {
      const q = queryTokens(query).join(' ')
      let best = 0
      for (const h of list) { const d = dice(q, nameTokens(h.name).join(' ')); if (d > best) { best = d; closest = h } }
      if (best < 0.35) closest = null
    }
    return { candidates: [], clear: false, exact: null, closest, dateMiss: false }
  }
  const top = ranked[0].s
  const kept = ranked.filter((x) => x.s >= top - 0.35).slice(0, limit).map((x) => x.h)
  const exacts = ranked.filter((x) => x.s >= 2).map((x) => x.h)
  const exact = exacts.length === 1 ? exacts[0] : null
  // Sin texto, solo con fecha: claro solo si ese día hay un único elemento.
  return { candidates: exact ? [exact] : kept, clear: !!exact || kept.length === 1, exact, closest: null, dateMiss }
}

// Para find_items: candidatos con lo necesario para identificarlos (sin inventar ids).
export function describeItem(h, doneCount = 0) {
  return {
    id: h.id,
    name: h.name,
    type: kindOf(h),
    ...(h.freq.type === 'once' ? { date: h.freq.date } : { days: freqLabel(h.freq) }),
    ...(timeOf(h) ? { time: timeOf(h) } : {}),
    ...(noteOf(h) ? { goal: noteOf(h) } : {}),
    ...(h.timer ? { timer: fmtDuration(h.timer) } : {}),
    ...(isFolder(h) ? { subtasks: sortItems(h.items).map((i) => (i.time ? `${i.time} ${i.name}` : i.name)) } : {}),
    completed_days: doneCount,
  }
}
