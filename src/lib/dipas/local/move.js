// Modo Local: órdenes de mover o reprogramar. Solo interpreta el texto; a qué se refiere «lo» y qué
// hacer con un hábito semanal lo decide edit.js, y la tarjeta es la de propose_move.
//
// parseMove(text, today) -> null (no es una orden de mover)
//   | { pronoun, plural, query, hard, soft, op }
//   op: { date, days, sourceDay, sourceDate, only, time, assumed, part, stated, error }
//  - pronoun: «pásalo para mañana mejor», «muévelo al viernes», «mejor el sábado».
//  - query: «mueve el dentista al viernes», «cambia la fecha del dentista al 28».
//  - soft: puede ser una tarea y no una orden («mover los muebles el sábado», «cambiar el aceite
//    mañana»): solo cuenta si hay un hábito o evento que coincida.
import { addDays, fromKey, toKey, weekdayIndex } from '../../dates.js'
import { findDate, findDayPart, findTime } from './dates.js'
import { findDays } from './schedule.js'
import { queryTokens } from './match.js'
import { maskQuotes } from './titles.js'
import { collapse, DAY_FULL, fold, removeSpans, WEEKDAY_RE } from './text.js'

const HEAD = /^\s*(?:(?:no|ok|okay|oye|dipas|porfa(?:vor)?|por\s+favor|bueno|ah|eh|uy|perdon|pero|y|entonces|mejor|mas\s+bien|puedes|podrias|quiero|quisiera|necesito)\b[\s,.:;]*)*/
const STEM = '(?:pasar?|muev[ea]|mover|cambi[ae]r?|reprogram[ae]r?|reagend[ae]r?|pospon(?:er|ga)?|aplazar?|aplace|postergar?|postergue|trasladar?|traslade|adelantar?|adelante|atrasar?|atrase|retrasar?|recorrer?|corre)'
const PRONOUN = new RegExp(`^(?:${STEM}|deja|dejar|pon|poner)(?:me)?l([oa]s?)\\b`)
const REAGENDA = /^(?:agenda|programa|anota)l([oa]s?)\b/ // «agéndalo mejor para el lunes»: mover si hay contexto
const HARD = /^(?:mueve|reprograma|reagenda|pospon|aplaza|posterga)(?:me)?\s+(?=\S)/
const NAMED = /^(?:pasa|cambia|traslada|adelanta|atrasa|retrasa)(?:me)?\s+(?!por\b)(?=\S)/
const INFINITIVE = /^(?:pasar|mover|cambiar|reprogramar|reagendar|posponer|aplazar|postergar|trasladar|adelantar|atrasar|retrasar)\s+(?!por\b)(?=\S)/
const FILLER = /\b(?:mejor|mas\s+bien|por\s+favor|porfa(?:vor)?|nomas|entonces|si\s+puedes|solo|la\s+fecha|el\s+dia|la\s+hora|fecha|dia|hora|que\s+sea|toca|los|las|el|la|al?|del?|para|en|y|no|ya)\b/g
const SOURCE = new RegExp(`\\b(?:del?|de\\s+los)\\s+(${WEEKDAY_RE})s?(?=\\s+(?:al?|para)\\b)`)

// «al viernes», «al 28» -> «el …» (misma longitud) para reutilizar findDate.
const unAl = (s) => {
  const f = fold(s)
  let out = s
  for (const m of f.matchAll(new RegExp(`\\bal(?=\\s+(?:\\d|dia\\b|proximo\\b|siguiente\\b|${WEEKDAY_RE}))`, 'g'))) out = `${out.slice(0, m.index)}el${out.slice(m.index + 2)}`
  return out
}

// Todas las fechas de un texto, en orden de aparición.
function allDates(text, today) {
  let s = text
  const out = []
  const y = /\b(anteayer|ayer)\b/.exec(fold(s))
  if (y) {
    out.push({ date: toKey(addDays(today, y[1] === 'ayer' ? -1 : -2)), kind: 'relative', start: y.index, end: y.index + y[0].length })
    s = `${s.slice(0, y.index)}${' '.repeat(y[0].length)}${s.slice(y.index + y[0].length)}`
  }
  for (let i = 0; i < 3; i++) {
    const d = findDate(s, today)
    if (!d) break
    out.push(d)
    s = `${s.slice(0, d.start)}${' '.repeat(d.end - d.start)}${s.slice(d.end)}`
  }
  return out.sort((a, b) => a.start - b.start)
}

// Cuándo: fecha, días de la semana y hora que pide el texto, y lo que sobra (posible nombre).
export function parseWhen(raw, today) {
  let s = unAl(raw)
  const op = { date: '', days: [], sourceDay: null, sourceDate: '', only: /\bsolo\b|\bunicamente\b/.test(fold(s)), time: '', assumed: false, part: '' }
  const src = SOURCE.exec(fold(raw))
  if (src) op.sourceDay = DAY_FULL[src[1]]
  const t = findTime(s)
  if (t) { op.time = t.time; op.assumed = t.assumed; s = blank(s, t) }
  const p = findDayPart(s)
  if (p) { op.part = p.label; s = blank(s, p) }
  const dates = allDates(s, today)
  const bad = dates.find((d) => d.error)
  if (bad) op.error = bad.error
  const target = dates[dates.length - 1]
  if (target && !target.error) {
    op.date = target.date
    if (dates.length > 1 && !dates[0].error) op.sourceDate = dates[0].date
    if (target.statedWeekday != null && weekdayIndex(fromKey(target.date)) !== target.statedWeekday) op.stated = target.statedWeekday
  }
  // Días de la semana: «al viernes», «a lunes y miércoles», «todos los días». «el próximo viernes» o
  // «este viernes» es una fecha concreta, no un cambio de días.
  const after = src ? blank(s, { start: src.index, end: src.index + src[0].length }) : s
  const fd = findDays(after)
  if ((!target || target.kind === 'weekday') && !/\b(?:este|esta|proximo|proxima|siguiente|que\s+viene)\b/.test(fold(after))) op.days = fd.days
  const rest = collapse(fold(removeSpans(s, [...dates.map((d) => [d.start, d.end])])).replace(/[¿?¡!.,;:…«»"'()]+/g, ' '))
  const spans = []
  for (const m of fold(rest).matchAll(FILLER)) spans.push([m.index, m.index + m[0].length])
  const left = collapse(removeSpans(rest, spans))
  const dayless = collapse(removeSpans(left, findDays(left).spans).replace(/(?:^|\s)y(?=\s|$)/g, ' '))
  return { op, left: dayless }
}
const blank = (s, { start, end }) => `${s.slice(0, start)}${' '.repeat(end - start)}${s.slice(end)}`
export const hasWhen = (op) => !!(op.date || op.days.length || op.time || op.part || op.error)

export function parseMove(rawText, today) {
  const q = maskQuotes(String(rawText || '').normalize('NFC'))
  const all = collapse(q.text)
  const head = HEAD.exec(fold(all))[0]
  const text = all.slice(head.length)
  const f = fold(text)
  const make = (rest, extra) => {
    const { op, left } = parseWhen(rest, today)
    const query = queryTokens(q.restore(left)).length ? collapse(q.restore(left)) : ''
    return { pronoun: false, plural: false, soft: false, hard: false, query, op, ...extra }
  }

  let m = PRONOUN.exec(f)
  if (m) {
    const r = make(text.slice(m[0].length), { pronoun: true, plural: /s$/.test(m[1]), hard: true })
    if (/^(?:deja|pon)/.test(f) && !hasWhen(r.op)) return null
    return r
  }
  if ((m = REAGENDA.exec(f))) {
    const r = make(text.slice(m[0].length), { pronoun: true, plural: /s$/.test(m[1]), soft: true })
    return hasWhen(r.op) && !r.query ? r : null
  }
  if ((m = HARD.exec(f))) return named(make(text.slice(m[0].length), { hard: true }))
  if ((m = NAMED.exec(f) || INFINITIVE.exec(f))) {
    const r = named(make(text.slice(m[0].length), { soft: INFINITIVE.test(f) }))
    return hasWhen(r.op) ? r : null
  }
  // «mejor el sábado», «mañana mejor», «no, el viernes»: solo una fecha con una corrección.
  if (/\b(?:mejor|mas\s+bien)\b/.test(fold(all)) || /^\s*no\b/.test(head)) {
    const r = make(all, { pronoun: true, bare: true })
    return hasWhen(r.op) && !r.query && !parseWhen(all, today).left ? r : null
  }
  return null
}
// «mueve eso al viernes», «pasa la fecha para mañana» = el último.
const named = (r) => (!r.query || /^(?:eso|esto|ese|esa|este|esta)$/.test(r.query) ? { ...r, query: '', pronoun: true } : r)
