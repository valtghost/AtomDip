// Modo Local: «crea un hábito para salir a correr los lunes y miércoles por las mañanas» -> entrada
// de propose_habits con título limpio («Salir a correr»). Si faltan los días, se preguntan.
//
// parseHabit(text) -> null | { names: [{ name, goal }], days: [], daily }
import { extractTime, findDays } from './schedule.js'
import { findDayPart } from './dates.js'
import { cleanText, MAX_NOTE } from '../schemas.js'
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

export function parseHabit(rawText) {
  const text = String(rawText || '').normalize('NFC').trim()
  if (!text || /\n/.test(text)) return null
  const q = maskQuotes(text)
  const m = START.exec(fold(q.text))
  if (!m) return null
  let s = `crea un habito ${q.text.slice(m[0].length)}` // titles.js quita «crea un hábito para/de/llamado…»
  const d = habitDays(s)
  s = removeSpans(s, d.spans)
  const t = extractTime(s)
  s = removeSpans(s, t.spans)
  const names = splitTasks(s, null).map((piece) => {
    const part = findDayPart(piece)
    const name = q.title(cleanTitle(part ? removeSpans(piece, [[part.start, part.end]]) : piece))
    return { name, goal: cleanText([t.label, part?.label].filter(Boolean).join(' · '), MAX_NOTE) }
  }).filter((x) => x.name && !/^(?:un\s+)?habitos?$/.test(fold(x.name)))
  return { names, days: d.days, daily: d.daily }
}
