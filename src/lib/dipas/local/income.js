// Modo Local: detectar que el usuario ganó dinero extra («hoy hice una venta», «me pagaron un
// cachuelo», «gané 150 extra») y sacar monto, concepto y fecha. Solo interpreta: la propuesta,
// su validación y la tarjeta Confirmar/Cancelar son las de propose_extra_income.
//
// parseIncome(text, today: Date) -> null (no es un ingreso)
//   | { confidence: 'high'|'low', fixed: bool, amount: cents|null, multiple: bool,
//       description, date: 'YYYY-MM-DD', error? }
//  - high: pista clara de ingreso extra (venta, cachuelo, propina, comisión, «me pagaron», «gané 150»…).
//  - low: hay dinero pero no está claro que sea ingreso extra («recibí 200»): se pregunta antes.
//  - fixed: habla del sueldo/salario/quincena: se pregunta si es extra (el fijo ya se registra solo).
// Falsos positivos que se descartan: gastos («pagué 50», «te pagué»), compras («¿me alcanza…?»),
// juegos («gané el partido»), «gané» sin monto ni dinero, preguntas («¿cuánto gané?») y futuro
// («mañana me pagan»: no es un ingreso recibido).
import { addDays, DAY_NAMES, fromKey, toKey, weekdayIndex } from '../../dates.js'
import { cleanText } from '../schemas.js'
import { findDate } from './dates.js'
import { findAmounts } from './purchase.js'
import { capFirst, collapse, fold, NUM_WORD_RE, removeSpans, toInt } from './text.js'

const CUES = [
  [/\b(?:hice|hicimos|cerre|concrete|logre|tuve|salio|saque)\s+(?:una|un|unas|unos|mi\s+primera|otra|\d+)?\s*ventas?\b|\bventas?\s+de\s+(?:s\/\.?\s*|\$\s*)?\d|\b(?:de|por)\s+(?:una|la|mi)\s+venta\b/, 'Venta'],
  [/\bvend(?:i|imos|io)\b/, 'Venta'],
  [/\bcachuel(?:o|os|ito|eando|ee)\b/, 'Cachuelo'],
  [/\bchamb(?:a|ita|eando)\b/, 'Chamba'],
  [/\bpropinas?\b/, 'Propina'],
  [/\bcomision(?:es)?\b/, 'Comisión'],
  [/\bfreelance\b|\bfreelo\b/, 'Freelance'],
  [/\bingreso\s+(?:extra|adicional)\b|\bdinero\s+extra\b|\bplata\s+extra\b/, 'Ingreso extra'],
  [/\bganancias?\b/, 'Ganancia'],
]
const PAID = /\bme\s+(?:pagaron|pago|depositaron|deposito|transfirieron|transfirio|yapearon|yapeo|plinearon|plineo)\b/
// «me dieron», «me cayó»: solo con monto, dinero o palabra clave («me dio gripe» no es un ingreso).
const GOT = /\bme\s+(?:dieron|dio|regalaron|regalo|cayo|cayeron)\b/
const EARN = /\b(?:gane|ganamos|ganado|cobre|cobramos)\b/
const WEAK = /\b(?:recibi|recibimos|me\s+llego|me\s+llegaron|hice|saque\s+de\s+ganancia)\b/
const EXTRA = /\b(?:extra|adicional|de\s+mas)\b/
const MONEY = /\b(?:plata|dinero|soles?|lucas|pesos?|dolares?|euros?|billetes?|lana|varo)\b|s\/|\$/
const EXPENSE = /\b(?:pague|pagamos|pagar|pagare|gaste|gastamos|gastar|compre|compramos|comprar|me\s+cobraron|debo|deuda|preste|di|dimos|deje|dejamos)\b/
// Intención u obligación futura sin dinero recibido («hoy tengo chamba», «busco cachuelos»).
const INTENT = /\b(?:tengo|tendre|tendremos|voy\s+a|vamos\s+a|hay\s+que|debo|necesito|quiero|quisiera|busco|buscando|ojala|espero)\b/
const PURCHASE = /\b(?:me\s+alcanza|alcanza(?:ra|ria)?|comprarme|darme\s+un\s+gusto)\b/
const GAME = /\bgan(?:e|amos|o)\s+(?:el|la|los|las|un|una)\s+(?:partido|partidos|juego|partida|carrera|torneo|campeonato|discusion|concurso|sorteo|pichanga)\b/
const FIXED = /\b(?:sueldo|salario|quincena|mensualidad|planilla|nomina|aguinaldo|gratificacion|cts|pension)\b/
const QUESTION = /\bcuanto\b|\bque\s+(?:gane|me\s+pagaron)\b/
const COUNT_NOUN = /^\s+(?:ventas?|clases?|horas?|dias?|veces|personas?|clientes?|productos?|unidades|cosas|polos|cuadros|pedidos|tortas|piezas|trabajos|articulos)\b/
const NOT_CONCEPT = /^(?:yape|plin|transferencia|deposito|efectivo|cuenta|tarjeta|banco|fin|suerte|eso|ello|ahi|aqui|hoy|ayer)$/

// Montos plausibles del ingreso (sin horas ni cantidades de cosas: «2 ventas», «a las 10»).
export function incomeAmounts(text, today) {
  const f = fold(text)
  return findAmounts(text, today).filter((a) => {
    if (COUNT_NOUN.test(f.slice(a.end))) return false
    if (/\ba\s+las?\s+$|\bde\s+las?\s+$/.test(f.slice(Math.max(0, a.start - 7), a.start))) return false
    if (/^\s*(?:am|pm|hrs?|horas?|h)\b/.test(f.slice(a.end))) return false
    return true
  })
}

// Fecha del ingreso: hoy por defecto; «ayer», «anteayer»; una fecha dicha se toma en PASADO
// («el viernes» = el viernes pasado; «el 18» = el último día 18). Nunca futura; máximo 1 año atrás.
export function pastDate(text, today) {
  const f = fold(text)
  const todayKey = toKey(today)
  const min = toKey(addDays(today, -366))
  let m
  if ((m = /\b(?:anteayer|antier|antes\s+de\s+ayer)\b/.exec(f))) return { date: toKey(addDays(today, -2)), start: m.index, end: m.index + m[0].length }
  if ((m = new RegExp(`\\bhace\\s+(\\d{1,2}|${NUM_WORD_RE})\\s+(dias?|semanas?)\\b`).exec(f))) return { date: toKey(addDays(today, -toInt(m[1]) * (m[2].startsWith('semana') ? 7 : 1))), start: m.index, end: m.index + m[0].length }
  if ((m = /\b(?:ayer|anoche)\b/.exec(f))) return { date: toKey(addDays(today, -1)), start: m.index, end: m.index + m[0].length }
  const d = findDate(text, today)
  if (!d) return { date: todayKey, start: -1, end: -1 }
  if (d.error) return { error: d.error, start: d.start, end: d.end }
  let key = d.date
  if (key > todayKey) {
    const dt = fromKey(key)
    if (d.kind === 'weekday') key = toKey(addDays(dt, -7))
    else if (d.kind === 'daynum' || /^[^\d/-]*\d{1,2}$/.test(f.slice(d.start, d.end))) { // «el 14», «el lunes 14»
      const prev = new Date(dt.getFullYear(), dt.getMonth() - 1, dt.getDate())
      key = prev.getDate() === dt.getDate() ? toKey(prev) : ''
    } else if (d.kind === 'absolute' && !/\d{4}|\d{1,2}[/-]\d{1,2}[/-]\d{2}\b/.test(f.slice(d.start, d.end))) {
      const prev = new Date(dt.getFullYear() - 1, dt.getMonth(), dt.getDate())
      key = prev.getMonth() === dt.getMonth() ? toKey(prev) : ''
    } else key = ''
    if (!key || key > todayKey) return { error: 'No registro ingresos con fecha futura.', future: true, start: d.start, end: d.end }
  }
  if (key < min) return { error: 'Esa fecha es de hace más de un año; regístralo desde Finanzas.', old: true, start: d.start, end: d.end }
  const real = weekdayIndex(fromKey(key))
  if (d.statedWeekday != null && real !== d.statedWeekday) return { error: `El ${fromKey(key).toLocaleDateString('es', { day: 'numeric', month: 'long' })} fue ${DAY_NAMES[real].toLowerCase()}, no ${DAY_NAMES[d.statedWeekday].toLowerCase()}.`, start: d.start, end: d.end }
  return { date: key, start: d.start, end: d.end }
}

// Concepto: «por la clase de guitarra» > «vendí mi bicicleta» > palabra clave (venta, cachuelo…).
function concept(text, cue, spans) {
  const clean = (s) => cleanText(capFirst(collapse(s.replace(/[.,;:!?¡¿«»"()]+/g, ' '))), 60)
  const cut = (s) => {
    const words = s.split(/\s+/).filter(Boolean)
    const out = []
    for (const w of words) {
      const fw = fold(w)
      if (/\d/.test(w) || /^(?:s\/|soles?|lucas|pesos?|dolares?|euros?|hoy|ayer|anteayer|antier|en|a|y|que|pero|el|la)$/.test(fw) && out.length) break
      if (/^(?:el|la|los|las|un|una|unos|unas|mi|mis|su|sus)$/.test(fw) && !out.length) continue
      out.push(w)
      if (out.length >= 5) break
    }
    return out.join(' ')
  }
  const masked = removeSpans(text, spans)
  const fm = fold(masked)
  const por = /\bpor\s+/.exec(fm)
  if (por) {
    const c = cut(masked.slice(por.index + por[0].length))
    if (c && !NOT_CONCEPT.test(fold(c))) return clean(c)
  }
  const sold = /\bvend(?:i|imos|io)\s+/.exec(fm)
  if (sold) {
    const c = cut(masked.slice(sold.index + sold[0].length))
    if (c && !NOT_CONCEPT.test(fold(c))) return clean(`Venta de ${c.charAt(0).toLocaleLowerCase('es')}${c.slice(1)}`)
  }
  if (cue) return cue
  return ''
}

export function parseIncome(rawText, today) {
  const text = String(rawText || '').normalize('NFC').trim()
  if (!text) return null
  const f = fold(text)
  if (PURCHASE.test(f) || QUESTION.test(f)) return null
  const cueHit = CUES.find(([re]) => re.test(f))
  const amounts = incomeAmounts(text, today)
  const hasAmount = amounts.length > 0
  const paid = PAID.test(f) || (GOT.test(f) && (hasAmount || MONEY.test(f) || !!cueHit))
  const earn = EARN.test(f) && (hasAmount || MONEY.test(f) || EXTRA.test(f) || !!cueHit)
  if (GAME.test(f) && !hasAmount) return null
  if (EXPENSE.test(f) && !paid) return null
  if (/[?¿]/.test(text) && !hasAmount) return null
  const strong = !!cueHit || paid || earn
  const weak = !strong && hasAmount && (WEAK.test(f) || (EXTRA.test(f) && MONEY.test(f)))
  if (!strong && !weak) return null
  if (INTENT.test(f) && !paid && !EARN.test(f) && !hasAmount) return null
  const fixed = FIXED.test(f) && !(cueHit && cueHit[1] !== 'Ingreso extra') && !EXTRA.test(f)
  const when = pastDate(text, today)
  if (when.future) return null // «mañana me pagan la venta»: no es un ingreso recibido (quizá algo que agendar)
  if (when.error) return { confidence: 'high', fixed: false, amount: null, multiple: false, description: '', date: '', error: when.error }
  const spans = [...amounts.map((a) => [a.start, a.end]), ...(when.start >= 0 ? [[when.start, when.end]] : [])]
  const description = concept(text, cueHit?.[1] || '', spans)
  // «hice 2 ventas de 50»: ¿50 cada una o en total? Se pregunta el total (nunca se multiplica).
  const counted = findAmounts(text, today).some((a) => a.cents > 100 && COUNT_NOUN.test(f.slice(a.end)))
  return {
    confidence: strong ? 'high' : 'low',
    fixed,
    amount: amounts.length === 1 && !counted ? amounts[0].cents : null,
    multiple: amounts.length > 1 || (counted && amounts.length > 0),
    description,
    date: when.date,
  }
}
