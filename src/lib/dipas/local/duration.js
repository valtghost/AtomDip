// Duraciones en español («una hora», «hora y media», «1h30», «45 min», «media hora», «90 segundos»).
// Lógica pura.
import { fmtDuration, isDuration, MAX_TIMER } from '../../timers.js'
import { fold } from './text.js'

const UNITS = { un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9 }
const TEENS = { diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20 }
const TENS = { treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90 }
const U = Object.keys(UNITS).join('|')
const WORD = `veinti(?:${U})|(?:${Object.keys(TENS).join('|')})(?:\\s+y\\s+(?:${U}))?|${Object.keys(TEENS).join('|')}|${U}`
const NUM = `\\d{1,5}(?:[.,]\\d{1,2})?|${WORD}`

export function numberOf(s) {
  if (/^\d/.test(s)) return Number(s.replace(',', '.'))
  if (s.startsWith('veinti')) return 20 + UNITS[s.slice(6)]
  const [a, b] = s.split(/\s+y\s+/)
  return (TENS[a] ?? TEENS[a] ?? UNITS[a]) + (b ? UNITS[b] : 0)
}

const TOKEN = new RegExp(`(?<![\\w:.,/])(?:(${NUM})\\s*)?(?:(h(?:oras?|oritas?|rs?)?)|(min(?:s|utos?|utitos?)?)|(s(?:eg(?:s|undos?)?)?))(?![a-z])\\.?`, 'g')
const FRACTIONS = [[/\btres\s+cuartos\s+de\s+hora\b/, 2700], [/\b(?:un\s+)?cuarto\s+de\s+hora\b/, 900], [/\bmedia\s+hor(?:a|ita)\b/, 1800], [/\bmedio\s+minuto\b/, 30]]
// «en una hora voy a leer» o «a las 9 h» dicen cuándo, no cuánto.
const NOT_LENGTH = /\b(?:en|dentro\s+de|hace|cada|faltan?|tras|antes\s+de|(?:a|hasta|desde)(?:\s+las?)?)\s+(?:(?:unos|unas|como)\s+)?$/

// «15 minutos antes» tampoco es una duración: es cuándo.
const NOT_AFTER = /^\s*(?:antes|despues|mas\s+tarde|tarde\b|de\s+(?:anticipacion|retraso|antelacion))/

// -> null | { seconds, start, end } | { error, start, end }
// anywhere: acepta también «en 20 minutos» (respuesta a «¿cuánto tiempo?» o frase con «temporizador»).
export function parseDuration(text, { anywhere = false } = {}) {
  const f = fold(String(text || ''))
  const ok = (start) => anywhere || !NOT_LENGTH.test(f.slice(0, start))
  const done = (seconds, start, end) => {
    const s = Math.round(seconds)
    return isDuration(s) ? { seconds: s, start, end } : { error: s > MAX_TIMER ? `El temporizador llega como máximo a ${fmtDuration(MAX_TIMER)}.` : 'El temporizador debe durar al menos 1 segundo.', start, end }
  }
  const clock = /(?<![\d:])(\d{1,2}):([0-5]\d):([0-5]\d)(?![\d:])/.exec(f)
  if (clock) return done(clock[1] * 3600 + clock[2] * 60 + Number(clock[3]), clock.index, clock.index + clock[0].length)
  for (const [re, seconds] of FRACTIONS) {
    const m = re.exec(f)
    if (m && ok(m.index) && !/\by\s+$/.test(f.slice(0, m.index))) return done(seconds, m.index, m.index + m[0].length)
  }
  let cur = null
  const re = new RegExp(TOKEN.source, 'g')
  for (let m; (m = re.exec(f));) {
    const mult = m[2] ? 3600 : m[3] ? 60 : 1
    let end = m.index + m[0].length
    const joined = cur && mult < cur.mult && /^\s*(?:,|y|con)?\s*$/.test(f.slice(cur.end, m.index))
    if (cur && !joined) break
    let extra = 0
    const half = /^\s+y\s+(media?|medio|tres\s+cuartos|cuarto|pico)\b(?!\s+hora)/.exec(f.slice(end))
    // «1h30» y «1 h 30»: los minutos pueden ir sin unidad.
    const loose = m[2] && m[1] ? /^\s*(?:y\s+)?([0-5]?\d)(?![\d:.,/]|\s*[a-z%])|^\s*([0-5]\d)(?=m(?:in)?\b)/.exec(f.slice(end)) : null
    if (half) {
      extra = half[1] === 'pico' ? 0 : half[1] === 'cuarto' ? mult / 4 : half[1] === 'tres cuartos' ? mult * .75 : mult / 2
      end += half[0].length
    } else if (loose) {
      extra = Number(loose[1] ?? loose[2]) * 60
      end += loose[0].length
      const unit = /^\s*m(?:in(?:utos?)?)?\b/.exec(f.slice(end))
      if (unit) end += unit[0].length
    }
    if (!m[1] && !half) continue // «hora» suelta
    if (!cur && !ok(m.index)) continue
    const value = (m[1] ? numberOf(m[1]) : 1) * mult + extra
    cur = { seconds: (cur?.seconds || 0) + value, start: cur?.start ?? m.index, end, mult }
    re.lastIndex = end
  }
  if (cur && !anywhere && NOT_AFTER.test(f.slice(cur.end))) return null
  return cur && done(cur.seconds, cur.start, cur.end)
}

// Respuesta a «¿cuánto tiempo?»: también un número suelto, en minutos.
export function parseReply(text) {
  const d = parseDuration(text, { anywhere: true })
  if (d) return d
  const f = fold(String(text || '')).replace(/[¡!.]+/g, ' ').trim()
  const m = new RegExp(`^(?:de\\s+|unos\\s+|pon(?:le)?\\s+|como\\s+)?(${NUM})$`).exec(f)
  return m ? parseDuration(`${numberOf(m[1])} min`) : null
}
