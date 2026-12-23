// Modo Local: «crea un hábito para salir a correr los lunes y miércoles por las mañanas» -> entrada
// de propose_habits con título limpio («Salir a correr»). Si faltan los días, se preguntan.
//
// parseHabit(text) -> null | { names: [{ name, goal, days? }], days: [], daily }   (days: con una hora por día)
import { extractTime, findDays, parseSlots } from './schedule.js'
import { findDayPart } from './dates.js'
import { cleanText, MAX_NOTE } from '../schemas.js'
import { parseDuration } from './duration.js'
import { cleanTitle, maskQuotes } from './titles.js'
import { splitTasks } from './tasks.js'
import { fold, removeSpans } from './text.js'

const START = /^\s*(?:(?:oye|dipas|porfa(?:vor)?|por\s+favor|hola|puedes|podrias|quiero|quisiera|necesito|ayudame\s+a)\b[\s,:]*)*(?:(?:crea|agrega|anade|pon|registra|haz|genera)(?:me)?|crear(?:me)?|agregar|anadir|poner|registrar|hacer|tener|empezar|un|nuevo)\s+(?:(?:un|el|otro|nuevo)\s+)*habitos?\b[\s,:]*/

const EVERY_DAY = /\b(?:cada\s+(?:manana|tarde|noche)|todas\s+las\s+(?:mananas|tardes|noches))\b/

export function habitDays(text) {
  const days = findDays(text)
  const daily = days.days.length === 7 || EVERY_DAY.test(fold(text))
  return { days: daily ? [] : days.days, daily, spans: days.spans }
}

const merge = (list, [a, b]) => { const p = list.at(-1); return p && a <= p[1] ? [...list.slice(0, -1), [p[0], Math.max(p[1], b)]] : [...list, [a, b]] }

export function parseHabit(rawText) {
  const text = String(rawText || '').normalize('NFC').trim()
  if (!text || /\n/.test(text)) return null
  const q = maskQuotes(text)
  const m = START.exec(fold(q.text))
  if (!m) return null
  let s = `crea un habito ${q.text.slice(m[0].length)}` // titles.js quita «crea un hábito para/de/llamado…»
  // «…con temporizador de 30 min»: la duración va al temporizador, no a la meta.
  const tm = /[\s,]+(?:y\s+)?(?:con\s+)?(?:un\s+)?(?:temporizador|timer)\b(?:\s+(?:de|por))?/.exec(fold(s))
  const dur = tm && parseDuration(s.slice(tm.index), { anywhere: true })
  const timer = dur?.seconds || 0
  if (tm) s = removeSpans(s, [[tm.index, tm.index + tm[0].length], ...(dur ? [[tm.index + dur.start, tm.index + dur.end]] : [])].reduce(merge, []))
  // «…los lunes a las 3 y los miércoles a las 5»: un hábito por hora.
  const slots = parseSlots(s)
  if (new Set(slots.map((x) => x.label).filter(Boolean)).size > 1 && slots.every((x) => x.days.length)) {
    return { names: slots.map((x) => ({ name: q.restore(x.name), goal: x.label, days: x.days, ...(timer ? { timer_minutes: timer / 60 } : {}) })), days: [], daily: false }
  }
  const d = habitDays(s)
  s = removeSpans(s, d.spans)
  const t = extractTime(s)
  s = removeSpans(s, t.spans)
  const names = splitTasks(s, null).map((piece) => {
    const part = findDayPart(piece)
    const name = q.title(cleanTitle(part ? removeSpans(piece, [[part.start, part.end]]) : piece))
    return { name, goal: cleanText([t.label, part?.label].filter(Boolean).join(' · '), MAX_NOTE) }
  }).filter((x) => x.name && !/^(?:un\s+)?habitos?$/.test(fold(x.name)))
  return { ...(dur?.error ? { error: dur.error } : {}), names: timer ? names.map((x) => ({ ...x, timer_minutes: timer / 60 })) : names, days: d.days, daily: d.daily }
}
