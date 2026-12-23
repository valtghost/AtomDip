// Modo Local: Estadísticas («¿en qué me fue mal este mes?», «mi nota», «cierra el mes», «cambia el día de
// cierre al 15»). Solo interpreta: consultar usa get_month_stats; cerrar o cambiar el día, su tarjeta.
//
// current: periodo en curso ('YYYY-MM'); «el mes pasado» es el anterior a ese.
// parseMonthly(text, today, current) -> null | { kind: 'show', focus?, month } | { kind: 'close', month, recalc }
//   | { kind: 'day', day } | { kind: 'askDay' } | { kind: 'badDay' }
import { toKey } from '../../dates.js'
import { shiftMonth } from '../../stats.js'
import { tool } from './edit.js'
import { fold, MONTHS } from './text.js'

const MONTH_NAMES = 'enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre'
const MONTH = new RegExp(`\\b(${MONTH_NAMES})\\b(?:\\s+(?:del?\\s+)?(\\d{4}))?`)
// «cómo voy este mes» sin hablar de hábitos sigue siendo de Finanzas.
const MONEY = /\b(?:gast\w*|dinero|plata|finanzas|presupuesto|ahorr\w*|ingres\w*|sueldo|soles|saldo|compr\w*|pag\w*|cuentas)\b/
const OTHER_ORDER = /^\s*(?:agend|anot|apunt|recuerd|recorda|crea|agreg|anad|elimin|borr|renombr|temporizador|tengo\s+que|manana|hoy\s+tengo)/
const CUT_DAY = /\bdia\s+(?:de|del)\s+(?:cierre|corte)\b|\b(?:cierre|corte)\s+(?:del\s+mes|mensual)\b/
const CHANGE = /\b(?:cambi|pon|ajust|muev|mov|pas|configur|establec|quiero|fij)\w*/
const LAST_DAY = /\bultimo\s+dia\b|\bfin(?:al)?\s+de(?:l)?\s+mes\b|\bultimo\b/
const RECALC = /\b(?:recalcul\w*|vuelve\s+a\s+calcular)\b/
const CLOSE = /\b(?:cierra|cerrar|cierrame|cerremos)\s+(?:(?:el|mi|ya|de)\s+)*(?:mes|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)\b|\b(?:haz|hacer|genera|generar)(?:me)?\s+(?:el\s+)?cierre\b/
const GENERATE = /\b(?:haz|hacer|genera|generar)(?:me)?\s+(?:el|mi|un)?\s*resumen\s+(?:mensual|del?\s+mes|de\s+(?:mis\s+)?habitos)\b/
const SHOW = /\bestadisticas?\b|\bresumen\s+(?:mensual|del?\s+mes)\b|\bcumplimiento\b|\b(?:mi|que|cual)\s+(?:es\s+(?:mi\s+)?)?(?:nota|calificacion|puntaje|puntuacion)\b(?!\s+(?:le|pongo|del?\s+(?:examen|curso)))|\bcomo\s+me\s+(?:fue|va|esta\s+yendo)\b.*\b(?:mes|habitos?)\b|\bcomo\s+(?:voy|vamos)\b.*\bhabitos?\b.*\bmes\b|\bcomo\s+(?:voy|vamos)\b.*\bmes\b.*\bhabitos?\b/
const WEAK = /\b(?:en\s+que|donde)\s+(?:me\s+(?:fue|va|esta\s+yendo)\s+(?:mal|peor)|estoy\s+(?:fallando|flojeando)|falle|fallo|voy\s+(?:mal|peor)|flaqueo)\b|\bque\s+(?:me\s+cuesta|habitos?\s+(?:me\s+cuestan?|llevo\s+(?:mal|peor)|fallo|estoy\s+fallando))\b|\bhabitos?\s+(?:mas\s+)?(?:flojos?|bajos?|debiles?)\b/
const STREAK = /\bmi\s+(?:mejor\s+)?racha\b|\bque\s+racha\b|\bracha\s+(?:actual|maxima|llevo|tengo)\b|^\s*[¿]?\s*racha\s*[?]?\s*$/

export function monthIn(f, today, now) {
  if (/\bmes\s+(?:pasado|anterior)\b/.test(f)) return shiftMonth(now, -1)
  const m = MONTH.exec(f)
  if (!m) return ''
  const n = String(MONTHS[m[1]] + 1).padStart(2, '0')
  if (m[2]) return `${m[2]}-${n}`
  const y = today.getFullYear()
  return `${y}-${n}` <= now ? `${y}-${n}` : `${y - 1}-${n}` // sin año: el último que hubo
}

function dayIn(f) {
  if (LAST_DAY.test(f)) return 'last'
  const n = /\b(\d{1,2})\b/.exec(f)
  return n ? Number(n[1]) : null
}
const dayResult = (day) => (day === null ? { kind: 'askDay' } : day === 'last' || (day >= 1 && day <= 28) ? { kind: 'day', day } : { kind: 'badDay' })

// «cierra el mes de finanzas», «estadísticas de finanzas»: aquí sí se habla de la nota de Finanzas.
const FINANCE = /\b(?:finanzas|presupuesto)\b/
const FINANCE_CLOSE = /\b(?:cierra|cerrar|cierrame)\s+(?:(?:mis|las)\s+)?finanzas\b/
function parseFinance(f, month) {
  if (RECALC.test(f)) return { kind: 'close', month, recalc: true, scope: 'finance' }
  if (CLOSE.test(f) || FINANCE_CLOSE.test(f)) return { kind: 'close', month, recalc: false, scope: 'finance' }
  return /\b(?:estadisticas?|cumplimiento|nota|racha)\b/.test(f) ? { kind: 'show', month, scope: 'finance' } : null
}

export function parseMonthly(text, today, current = toKey(today).slice(0, 7)) {
  const f = fold(String(text || '').normalize('NFC'))
  if (OTHER_ORDER.test(f)) return null
  if (FINANCE.test(f)) return parseFinance(f, monthIn(f, today, current))
  if (MONEY.test(f)) return null
  const month = monthIn(f, today, current)
  if (CUT_DAY.test(f)) {
    if (CHANGE.test(f) && /\bdia\b|\d|\bcambi/.test(f)) return dayResult(dayIn(f.replace(CUT_DAY, ' ')))
    if (/\bdia\b|\bcuando\b/.test(f)) return { kind: 'show', focus: 'day', month: '' }
  }
  if (RECALC.test(f) && (month || /\b(?:mes|cierre|resumen|nota)\b/.test(f))) return { kind: 'close', month, recalc: true }
  if (CLOSE.test(f)) return { kind: 'close', month, recalc: false }
  if (GENERATE.test(f)) return { kind: 'close', month, recalc: false, orShow: true }
  if (STREAK.test(f)) return { kind: 'show', focus: 'streak', month: '' }
  if (WEAK.test(f) || SHOW.test(f)) return { kind: 'show', month }
  return null
}

const BAD_DAY = 'El día de cierre va del 1 al 28, o el último día del mes (así vale también en febrero). ¿Cuál pongo?'
const ask = (text) => ({ ask: { kind: 'closingDay', need: 'day' }, text })
export const CLOSING_DAY_ASK = '¿A qué día lo cambio? Del 1 al 28, o «último día del mes».'

// env.monthDue: el mes terminado que falta cerrar ('' si no hay).
export function handleMonthly(p, env) {
  const scope = p.scope ? { scope: p.scope } : {}
  if (p.kind === 'askDay') return ask(CLOSING_DAY_ASK)
  if (p.kind === 'badDay') return ask(BAD_DAY)
  if (p.kind === 'day') return tool('propose_closing_day', { day: String(p.day) }, {}, 'Revisa la tarjeta y confirma para cambiar el día de cierre.')
  if (p.kind === 'close' && !(p.orShow && !p.month && !env.monthDue)) return tool('propose_month_closing', { ...scope, ...(p.month ? { month: p.month } : {}), ...(p.recalc ? { recalculate: true } : {}) }, {}, p.recalc ? 'Revisa la tarjeta: recalcular reemplaza la nota guardada.' : 'Revisa la tarjeta y confirma para cerrar el mes.')
  return tool('get_month_stats', { ...scope, ...(p.month ? { month: p.month } : {}) }, { focus: p.focus || '' })
}

export function fillMonthly(body) {
  const f = fold(body)
  if (/[?¿\n]/.test(body) || f.split(/\s+/).length > 6) return null
  const day = dayIn(f)
  return day === null ? null : handleMonthly(dayResult(day), {})
}
