// «Márcame leer de ayer», «corrige lo de ayer», «pon correr como hecho»: Dipas no marca nada, y menos un
// día que ya cerró (la misma regla de toda la app, ver lib/timeline.js). Aquí solo se reconoce la petición.
//
// parseMark(text, today, habits) -> null | 'past' | 'today' | 'future' | 'other' (otro día, sin saber cuál)
import { dayState, toKey, weekdayIndex } from '../../dates.js'
import { FUTURE_LINE, PAST_LINE } from '../../timeline.js'
import { fold, MONTHS } from './text.js'

const WD = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo']
const WEEKDAY = new RegExp(`\\b(${WD.join('|')})\\b`)
const PAST = new RegExp(`\\b(?:ayer|anteayer|antier|anoche)\\b|\\b(?:dia|semana|mes|${WD.join('|')})s?\\s+(?:pasad[oa]s?|anterior(?:es)?|cerrad[oa]s?)\\b|\\bpasado\\s+(?:${WD.join('|')})\\b|\\bhace\\s+\\S+\\s+(?:dias?|semanas?)\\b`)
const FUTURE = /\bmanana\b|\bproxim[oa]s?\b|\bsiguiente\b|\bque\s+viene\b/
const DATE = new RegExp(`\\b(?:el|del)\\s+(?:dia\\s+)?(\\d{1,2})(?:\\s+de\\s+(${Object.keys(MONTHS).join('|')}))?\\b`)
const MARK = /\b(?:des)?mar(?:ca|car|que)(?:me|lo|la|los|las|melo|mela|melos|melas)?\b|\btach(?:a|ar)(?:me|lo|la)?\b|\bcompleta(?:me|lo|la|melo|mela)?\b/
const UNMARK = /\bdesmar\w+|\b(?:quit|borr|elimin)\w*\b.*\bmarcas?\b/
const DONE = /\b(?:hech|cumplid|completad|realizad|terminad)[oa]s?\b/
const PUT = /\b(?:pon|poner|pong|registr|anot|dej|cuent|dal|dar)\w*\b.*\bcomo\b/
const FIX = /\b(?:corri[gj]|correg|rectific)\w*\b|\b(?:cambi|edit|modific|arregl|sub)\w*\b.*\b(?:historial|racha|nota|marcas?)\b/
const THING = /\b(?:habitos?|subtareas?|carpetas?|todos?|todas?)\b/
const QUERY = /^\W*(?:que|cual(?:es)?|cuant[oa]s?|cuando|muestra\w*|dime)\b/
const ELSE = /\b(?:nombre|gast\w*|ingres\w*|pag(?:o|ue|os|ar)|sueldo|soles|dinero|plata|monto|finanzas)\b/
const CALENDAR = /\b(?:calendario|agenda)\b/

// «anota una recaída», «quita la recaída de ayer», «ayer recaí»: también solo hoy, y en Hoy.
const SLIP = /\brecaidas?\b|\brecai\b|\bocurrencias?\b/
const SLIP_VERB = /\b(?:registr|anot|marc|pon|agreg|sum|borr|quit|elimin|deshaz|deshac|corri[gj])\w*\b|\brecai\b/

export function parseMark(text, today, habits = []) {
  const f = fold(String(text || '').normalize('NFC')).replace(/\b(?:(?:de|por|en|a)\s+la|esta)\s+manana\b/g, ' ')
  if (QUERY.test(f) || ELSE.test(f)) return null
  if (SLIP.test(f) && SLIP_VERB.test(f)) return PAST.test(f) ? 'past' : FUTURE.test(f) ? 'future' : 'slip'
  const done = PUT.test(f) && DONE.test(f)
  const mark = MARK.test(f) || UNMARK.test(f) || done
  if (PAST.test(f)) return mark || FIX.test(f) ? 'past' : null
  const named = THING.test(f) || habits.some((h) => h.name.length > 2 && f.includes(fold(h.name)))
  if (!mark || (CALENDAR.test(f) && !DONE.test(f)) || !(DONE.test(f) || UNMARK.test(f) || named)) return null
  if (FUTURE.test(f)) return 'future'
  const d = DATE.exec(f)
  if (d) {
    const [y, m] = [today.getFullYear(), d[2] ? MONTHS[d[2]] : today.getMonth()]
    const at = new Date(y, m, Number(d[1]))
    if (at - today > 180 * 864e5) at.setFullYear(y - 1) // «el 30 de diciembre», dicho en enero
    return dayState(toKey(at), toKey(today))
  }
  const wd = WEEKDAY.exec(f)
  return wd && WD.indexOf(wd[1]) !== weekdayIndex(today) ? 'other' : 'today'
}

export const MARK_LINES = {
  past: `${PAST_LINE} ¿Qué cumples antes de que termine el día?`,
  future: FUTURE_LINE,
  other: 'Solo se marca el día en curso: lo que ya cerró no se reescribe y lo que no llega se marca cuando toque.',
  slip: 'Eso lo anotas tú en Hoy, en «Dejar y moderar», y hoy mismo se puede deshacer. Un tropiezo no borra los días limpios que ya llevas.',
  today: 'Eso lo marcas tú, con un toque en Hoy. Es tu palabra, no la mía.',
}

// Frente a los modelos: ante «márcame lo de ayer» no hay nada que proponer. Si el mensaje pide además otra
// cosa («…y agéndalo para mañana»), se deja pasar.
const WRITES = new Set(['propose_events', 'propose_habits', 'propose_folders', 'propose_move', 'rename_habit', 'propose_delete'])
const OTHER_ORDER = /\b(?:agend|muev|mov|pas[ae]|crea|recuerd|elimin|renombr|program)\w*/
export function pastGuard(name, turnText, today) {
  if (!WRITES.has(name) || OTHER_ORDER.test(fold(String(turnText || ''))) || parseMark(turnText, today) !== 'past') return ''
  return `Pide cambiar un día que ya cerró y eso no se puede. No propongas nada; dile con tono firme y motivador: «${PAST_LINE}», y ofrécele el siguiente paso de hoy.`
}
