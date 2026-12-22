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
  if (s === 'pm' || s === 'tarde' || s === 'noche') { if (hh > 12) return null; if (hh < 12) hh += 12 }
  else if (s === 'am' || s === 'manana') { if (hh > 12) return null; if (hh === 12) hh = 0 }
  if (hh > 23) return null
  return { h: hh, m: mm }
}

const SUF = '(am|pm|a\\.\\s?m\\.|p\\.\\s?m\\.|hrs?|h)'
const TIME_RES = [
  // a las 4, a las 4:30 pm, a las 7 de la tarde, desde las 9
  new RegExp(`\\b(?:a|desde)\\s+las?\\s+(\\d{1,2})(?:[:.h](\\d{2}))?(?:\\s*${SUF})?(?:\\s+de\\s+la\\s+(manana|tarde|noche))?(?![\\d:])`),
  new RegExp(`\\b(\\d{1,2})[:.](\\d{2})(?:\\s*${SUF})?(?:\\s+de\\s+la\\s+(manana|tarde|noche))?(?![\\d:])`),
  new RegExp(`\\b(\\d{1,2})\\s*(am|pm|a\\.\\s?m\\.|p\\.\\s?m\\.)(?![a-z])`),
]

// Primera hora del texto: { time:'16:00', start, end } o null. "a las 4" sin am/pm queda "4:00".
export function findTime(text) {
  const f = fold(text)
  for (const re of TIME_RES) {
    const m = re.exec(f)
    if (!m) continue
    const t = re === TIME_RES[2] ? to24(m[1], null, m[2]) : to24(m[1], m[2], m[4] || m[3])
    if (!t) continue
    return { time: fmtTime(t.h, t.m), start: m.index, end: m.index + m[0].length }
  }
  const noon = /\b(?:al|a)\s+mediodia\b/.exec(f)
  if (noon) return { time: '12:00', start: noon.index, end: noon.index + noon[0].length }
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
