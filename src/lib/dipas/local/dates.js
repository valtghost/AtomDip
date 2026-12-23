// Fechas y horas en español para el modo Local (lógica pura, determinista).
//
// Reglas (documentadas también en el README):
//  - "hoy" (también "esta tarde", "esta noche"), "mañana", "pasado mañana"; "en 3 días", "en dos semanas", "dentro de un mes".
//  - "el lunes" / "lunes" / "el próximo lunes" / "el lunes que viene": el siguiente lunes DESPUÉS de
//    hoy (si hoy es lunes, el de la semana que viene). "este lunes": hoy si hoy es lunes, si no el
//    siguiente. "el lunes de la próxima semana": el lunes de la semana siguiente (lun–dom).
//  - "21 de enero", "lunes 21 de enero", "21/01", "21/01/2027", "21-01-27": sin año = la próxima vez
//    que ocurra (hoy incluido); el 29 de febrero sin año busca el próximo año bisiesto.
//  - "el 21" / "el día 21": el próximo día 21 (este mes si no ha pasado, si no el siguiente mes que
//    lo tenga). "el lunes 21": igual, y se anota el día de la semana dicho (stated_weekday) para que
//    la validación compruebe que coincide.
//  - Con año explícito, una fecha inexistente (30 de febrero) es un error, no se corrige.
import { addDays, toKey, weekdayIndex } from '../../dates.js'
import { fold, MONTH_RE, MONTHS, NUM_WORD_RE, toInt, WEEKDAY_RE, DAY_FULL } from './text.js'

const real = (y, m, d) => {
  const dt = new Date(y, m, d)
  return dt.getFullYear() === y && dt.getMonth() === m && dt.getDate() === d ? dt : null
}

// Próxima fecha (>= hoy) con ese día y mes; null si no existe en los próximos 8 años.
function nextMonthDay(today, m, d) {
  const t0 = toKey(today)
  for (let y = today.getFullYear(); y <= today.getFullYear() + 8; y++) {
    const dt = real(y, m, d)
    if (dt && toKey(dt) >= t0) return dt
  }
  return null
}

// Próximo día N del mes (>= hoy), saltando meses que no lo tienen.
function nextDayOfMonth(today, d) {
  const t0 = toKey(today)
  for (let i = 0; i < 14; i++) {
    const base = new Date(today.getFullYear(), today.getMonth() + i, 1)
    const dt = real(base.getFullYear(), base.getMonth(), d)
    if (dt && toKey(dt) >= t0) return dt
  }
  return null
}

// Hoy + n meses (mismo día, o el último del mes si no existe: 31 ene + 1 mes = 28/29 feb).
function addMonths(today, n) {
  const base = new Date(today.getFullYear(), today.getMonth() + n, 1)
  const last = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate()
  return new Date(base.getFullYear(), base.getMonth(), Math.min(today.getDate(), last))
}

function nextWeekday(today, wd, { includeToday = false } = {}) {
  const cur = weekdayIndex(today)
  let diff = (wd - cur + 7) % 7
  if (diff === 0 && !includeToday) diff = 7
  return addDays(today, diff)
}

const fullYear = (y) => (y.length === 2 ? 2000 + Number(y) : Number(y))

const W = `(${WEEKDAY_RE})`
const RES = {
  // [el|este] [lunes[,]] [el día] 21 de enero [de 2027]
  full: new RegExp(`\\b(?:(?:para\\s+el|el|este|del)\\s+)?(?:${W}\\s*,?\\s+)?(?:(?:el\\s+)?dia\\s+)?(\\d{1,2}|primero)\\s+de\\s+(${MONTH_RE})\\.?(?:\\s+(?:de|del)\\s+(\\d{4}))?\\b`),
  // [el] [lunes] 21/01[/2027] o 21-01-2027
  numeric: new RegExp(`\\b(?:(?:para\\s+el|el)\\s+)?(?:${W}\\s+)?(\\d{1,2})(?:\\/(\\d{1,2})(?:\\/(\\d{4}|\\d{2}))?|-(\\d{1,2})-(\\d{4}|\\d{2}))(?![\\d/:-])`),
  pasado: /\bpasado\s+manana\b/,
  manana: /\bmanana\b/,
  hoy: /\b(?:hoy|esta\s+(?:manana|tarde|noche))\b/,
  offset: new RegExp(`\\b(?:en|dentro\\s+de)\\s+(\\d{1,3}|${NUM_WORD_RE})\\s+(dias?|semanas?|mes(?:es)?)\\b`),
  weekdayNum: new RegExp(`\\b(?:(?:para\\s+el|el|este)\\s+)?${W}\\s+(\\d{1,2})\\b(?!\\s*(?::|\\.\\d|h\\b|hrs?\\b|horas|am\\b|pm\\b|de\\s+la|\\/|[-–—]\\s*\\d|a\\s+\\d))`),
  weekday: new RegExp(`\\b(?:(el\\s+proximo|la\\s+proxima|el\\s+siguiente|este\\s+proximo|proximo|este|esta|el)\\s+)?${W}(\\s+(?:que\\s+viene|proximo|de\\s+la\\s+(?:proxima|otra|siguiente)\\s+semana))?\\b`),
  dayNum: /\b(?:para\s+el|el|del)\s+(?:dia\s+)?(\d{1,2})\b(?!\s*(?::|\.\d|\/|h\b|hrs?\b|horas|am\b|pm\b|de\s+(?!la\b)\w|%|\d))/,
}

// Busca la primera expresión de fecha en `text`. today: Date local.
// Devuelve null o { date:'YYYY-MM-DD', statedWeekday?, start, end, kind } o { error, start, end }.
export function findDate(text, today) {
  const f = fold(text)
  let m

  if ((m = RES.full.exec(f))) {
    const wd = m[1] != null ? DAY_FULL[m[1]] : undefined
    const day = toInt(m[2])
    const mon = MONTHS[m[3]]
    const span = { start: m.index, end: m.index + m[0].length, kind: 'absolute' }
    if (m[4]) {
      const dt = real(Number(m[4]), mon, day)
      if (!dt) return { ...span, error: `El ${day} de ${monthName(mon)} de ${m[4]} no existe.` }
      return { ...span, date: toKey(dt), statedWeekday: wd }
    }
    const dt = day >= 1 && day <= 31 ? nextMonthDay(today, mon, day) : null
    if (!dt) return { ...span, error: `El ${day} de ${monthName(mon)} no es una fecha válida.` }
    return { ...span, date: toKey(dt), statedWeekday: wd }
  }

  if ((m = RES.numeric.exec(f))) {
    const wd = m[1] != null ? DAY_FULL[m[1]] : undefined
    const day = Number(m[2])
    const mon = Number(m[3] ?? m[5]) - 1
    const yr = m[4] ?? m[6]
    if (mon >= 0 && mon <= 11 && day >= 1 && day <= 31) {
      const span = { start: m.index, end: m.index + m[0].length, kind: 'absolute' }
      if (yr) {
        const dt = real(fullYear(yr), mon, day)
        if (!dt) return { ...span, error: `La fecha ${m[2]}/${m[3] ?? m[5]}/${yr} no existe.` }
        return { ...span, date: toKey(dt), statedWeekday: wd }
      }
      const dt = nextMonthDay(today, mon, day)
      if (!dt) return { ...span, error: `La fecha ${m[2]}/${m[3]} no existe.` }
      return { ...span, date: toKey(dt), statedWeekday: wd }
    }
  }

  if ((m = RES.pasado.exec(f))) return { date: toKey(addDays(today, 2)), start: m.index, end: m.index + m[0].length, kind: 'relative' }
  // "mañana" como fecha, no "por/en/de la mañana", "esta mañana" ni "cada mañana" (parte del día).
  {
    const re = new RegExp(RES.manana.source, 'g')
    while ((m = re.exec(f))) {
      if (/\b(?:la|esta|cada|una)\s+$/.test(f.slice(Math.max(0, m.index - 6), m.index))) continue
      return { date: toKey(addDays(today, 1)), start: m.index, end: m.index + m[0].length, kind: 'relative' }
    }
  }
  if ((m = RES.hoy.exec(f))) return { date: toKey(today), start: m.index, end: m.index + m[0].length, kind: 'relative' }
  if ((m = RES.offset.exec(f))) {
    const n = toInt(m[1])
    const unit = m[2]
    if (n != null && n >= 0 && n <= 1000) {
      const dt = unit.startsWith('dia') ? addDays(today, n) : unit.startsWith('semana') ? addDays(today, n * 7) : addMonths(today, n)
      return { date: toKey(dt), start: m.index, end: m.index + m[0].length, kind: 'relative' }
    }
  }

  if ((m = RES.weekdayNum.exec(f))) {
    const day = Number(m[2])
    if (day >= 1 && day <= 31) {
      const dt = nextDayOfMonth(today, day)
      if (dt) return { date: toKey(dt), statedWeekday: DAY_FULL[m[1]], start: m.index, end: m.index + m[0].length, kind: 'absolute' }
    }
  }

  if ((m = RES.weekday.exec(f))) {
    const art = (m[1] || '').replace(/\s+/g, ' ')
    const wd = DAY_FULL[m[2]]
    const tail = (m[3] || '').trim()
    let dt
    if (/semana/.test(tail)) dt = addDays(today, 7 - weekdayIndex(today) + wd) // semana siguiente (lun–dom)
    else if (art === 'este' || art === 'esta') dt = nextWeekday(today, wd, { includeToday: true })
    else dt = nextWeekday(today, wd)
    return { date: toKey(dt), start: m.index, end: m.index + m[0].length, kind: 'weekday', article: art }
  }

  if ((m = RES.dayNum.exec(f))) {
    const day = Number(m[1])
    if (day >= 1 && day <= 31) {
      const dt = nextDayOfMonth(today, day)
      if (dt) return { date: toKey(dt), start: m.index, end: m.index + m[0].length, kind: 'daynum' }
    }
  }
  return null
}

const MONTH_NAMES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
export const monthName = (m) => MONTH_NAMES[m]

// ---------- Horas ----------

const pad = (n) => String(n).padStart(2, '0')
export const fmtTime = (h, min) => `${h}:${pad(min)}`

// Convierte hora + sufijo a 24 h. Devuelve null si no es válida.
export function to24(h, min, suffix) {
  let hh = Number(h)
  const mm = min == null ? 0 : Number(min)
  const s = (suffix || '').replace(/[\s.]/g, '')
  if (mm > 59) return null
  if (s === 'noche' && hh === 12) hh = 0
  else if (s === 'pm' || s === 'tarde' || s === 'noche' || s === 'mediodia') { if (hh > 12) return null; if (hh < 12) hh += 12 }
  else if (s === 'am' || s === 'manana' || s === 'madrugada') { if (hh > 12) return null; if (hh === 12) hh = 0 }
  if (hh > 23) return null
  return { h: hh, m: mm }
}

// «a las 3» no dice si es de la mañana o de la tarde. Se SUPONE (y la tarjeta lo avisa, ver assumedTime):
// de 1 a 6, de la tarde; de 7 a 11, de la mañana. Escrita como reloj («7:30») se toma tal cual, salvo de
// 1:00 a 5:59. Con «am/pm», «de la tarde», un cero delante («03:00») o más de 12 no hay nada que suponer.
// loose: «a las 3», «8 a 10» · part: momento dicho en otra parte de la frase («por la tarde»).
export function guess24(h, min, suffix, { loose = true, part = '' } = {}) {
  const n = Number(h)
  const own = (suffix || '').replace(/[\s.]/g, '')
  if (own || n > 12 || n === 0 || /^0/.test(h)) { const t = to24(h, min, own); return t && { ...t, assumed: false } }
  if (part) { const t = to24(h, min, part); if (t) return { ...t, assumed: false } }
  const t = to24(h, min)
  if (!t || n === 12) return t && { ...t, assumed: false }
  if (n <= (loose ? 6 : 5)) return { h: n + 12, m: t.m, assumed: true }
  return { ...t, assumed: loose }
}

export const partOf = (f) => (/\b(?:por|en|de|durante|todas|esta)\s+(?:las?\s+)?(tarde|noche|madrugada)s?\b/.exec(f) || /\b(?:por|en|durante|todas|esta)\s+(?:las?\s+)?(manana)s?\b/.exec(f) || /\bcada\s+(manana|tarde|noche)\b/.exec(f))?.[1] || ''

const SUF = '(am|pm|a\\.\\s?m\\.?|p\\.\\s?m\\.?|hrs?|h)(?![a-z])'
const OF = '(?:de\\s+la|del)\\s+(manana|tarde|noche|madrugada|mediodia)\\b'
const HOUR_WORDS = { una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12 }
const HW = Object.keys(HOUR_WORDS).join('|')
const HALF = '(?:\\s+y\\s+(media|cuarto)\\b)?'
const TIME_RES = [
  // a las 4, a la 1, a las 4:30 pm, a las 7 de la tarde, a las 3 y media, desde las 9
  new RegExp(`\\b(?:a|desde|tipo)\\s+las?\\s+(\\d{1,2})(?:[:.h](\\d{2}))?${HALF}(?:\\s*${SUF})?(?:\\s+${OF})?(?![\\d:])`),
  // a las tres (en letras: solo si ahí acaba la hora; «a las dos amigas» no lo es)
  new RegExp(`\\b(?:a|desde|tipo)\\s+las?\\s+(${HW})()${HALF}()(?:\\s+${OF})?(?=\\s*(?:$|[,.;)]|en\\s+punto|y\\b|los\\b|el\\b|cada\\b|todos\\b|hoy\\b|manana\\b|con\\b|para\\b|por\\b))`),
  new RegExp(`\\b(\\d{1,2})[:.](\\d{2})()(?:\\s*${SUF})?(?:\\s+${OF})?(?![\\d:])`),
  new RegExp(`\\b(\\d{1,2})()()\\s*(am|pm|a\\.\\s?m\\.|p\\.\\s?m\\.)(?![a-z])`),
  // 3 de la tarde, tres de la tarde, 12 del mediodía
  new RegExp(`\\b(\\d{1,2}|${HW})()${HALF}()\\s+${OF}`),
]

// Primera hora del texto: { time:'16:00', assumed, start, end } o null. assumed: se supuso mañana o tarde.
export function findTime(text) {
  const f = fold(text)
  for (const [i, re] of TIME_RES.entries()) {
    const m = re.exec(f)
    if (!m) continue
    const min = m[3] === 'media' ? '30' : m[3] === 'cuarto' ? '15' : m[2] || null
    const rest = `${f.slice(0, m.index)} ${f.slice(m.index + m[0].length)}`
    const t = guess24(String(HOUR_WORDS[m[1]] ?? m[1]), min, m[5] || m[4], { loose: i !== 2, part: partOf(rest) })
    if (!t) continue
    return { time: fmtTime(t.h, t.m), assumed: t.assumed, start: m.index, end: m.index + m[0].length }
  }
  const noon = /\b(?:(?:al?|en\s+el)\s+)?(medio\s?dia|media\s?noche)\b/.exec(f)
  if (noon) return { time: /noche/.test(noon[1]) ? '0:00' : '12:00', assumed: false, start: noon.index, end: noon.index + noon[0].length }
  return null
}

// "por la tarde", "en la mañana", "durante las mañanas", "de noche": parte del día (se guarda en la
// nota, sin hora).
export function findDayPart(text) {
  const m = /\b(?:por|en|de|durante|todas)\s+las?\s+(manana|tarde|noche|madrugada)(s?)\b|\bcada\s+(manana|tarde|noche)\b|\b(?:de|esta)\s+(noche)\b|\besta\s+(manana|tarde)\b/.exec(fold(text))
  if (!m) return null
  const word = (m[1] || m[3] || m[4] || m[5]).replace('manana', 'mañana')
  return { label: m[2] || m[3] ? `por las ${word}s` : `por la ${word}`, start: m.index, end: m.index + m[0].length }
}
