// Préstamos: «me han prestado 135 y los tengo que devolver el 22 de enero». Nunca se decide solo: se
// pregunta si agregar el dinero (ingreso extra) y/o agendar la devolución o registrarla en Deudas, y se propone SOLO lo elegido
// con propose_loan. parseLoan y loanChoice también sirven de salvaguarda frente a los modelos (tools.js).
//
// parseLoan(text, today: Date) -> null
//   | { dir: 'in'|'out', future, amount|null, repay|null, due, dueError, received, lender, choice|null }
//   Dinero que YO presto ('out') no es un ingreso. choice: ya lo pidió en la misma frase.
// loanChoice(text, today) -> null | { money, reminder, due, debt? }    respuesta a la pregunta. debt sustituye al recordatorio: la cuota
//   ya se ve en el Calendario.
import { fromKey, toKey, weekdayIndex, DAY_NAMES } from '../../dates.js'
import { formatMoney } from '../../finance.js'
import { cleanText } from '../schemas.js'
import { findDate } from './dates.js'
import { incomeAmounts, pastDate } from './income.js'
import { pickIndexes, reply, tool, whenLabel } from './edit.js'
import { collapse, fold } from './text.js'

const FUTURE = /\bme\s+(?:van?\s+a|pueden?|podrian?)\s+prestar\w*|\bme\s+prestara\w*/
const LOAN = '(?:un\\s+|el\\s+|otro\\s+)?prestamo'
const IN = new RegExp(`\\bme\\s+(?:(?:han|ha|habian|habia)\\s+)?prest(?:ado|aron|o|an|a)\\b|\\b(?:pedi|pedimos|tome|he\\s+pedido|consegui)\\s+(?:\\S+\\s+){0,3}prestad[oa]s?\\b|\\b(?:pedi|saque|tome|recibi|consegui|obtuve|me\\s+(?:dieron|dio|hicieron|hizo|aprobaron|depositaron|han\\s+dado))\\s+${LOAN}\\b`)
const OUT = /\b(?:le|les|te)\s+(?:(?:he|hemos)\s+)?prest(?:e|ado|amos)\b|(?<!\bme\s)(?<!\bque\s)\bpreste\b|\bhe\s+prestado\b/
const DUE_CUE = /\b(?:devolver\w*|devuelv\w*|devolucion|regresar\w*|pag[ao]\w*|cancelar\w*|vence\w*|hasta|para|antes\s+del?)\b/g
const MONTH_END = /\b(?:fin|fines|finales)\s+de\s+mes\b/
const MONEY = /\b(?:plata|dinero|efectivo|prestamo)\b/
const THINGS = /^\s+(?!entonces|gracias)[a-z]{4,}s\b/ // «2 libros»: no es dinero

const blank = (s, a, b) => `${s.slice(0, a)}${' '.repeat(b - a)}${s.slice(b)}`

function dueIn(text, today) {
  const m = MONTH_END.exec(fold(text))
  if (m) return { date: toKey(new Date(today.getFullYear(), today.getMonth() + 1, 0)), start: m.index, end: m.index + m[0].length }
  return findDate(text, today)
}

const wrongDue = (d, today) => {
  if (d.error) return d.error
  if (d.statedWeekday != null && weekdayIndex(fromKey(d.date)) !== d.statedWeekday) return `El ${fromKey(d.date).toLocaleDateString('es', { day: 'numeric', month: 'long' })} cae en ${DAY_NAMES[weekdayIndex(fromKey(d.date))].toLowerCase()}, no en ${DAY_NAMES[d.statedWeekday].toLowerCase()}.`
  return d.date < toKey(today) ? 'Esa fecha de devolución ya pasó.' : ''
}

const NOT_NAME = /^(?:hoy|ayer|anteayer|hola|oye|si|no|ya|dipas|que|el|la|los|las|un|una|y|bueno|ok|lunes|martes|miercoles|jueves|viernes|sabado|domingo)$/
function lenderOf(text) {
  const WHO = '(mi\\s+\\p{L}+|\\p{Lu}\\p{L}+)'
  const res = [
    new RegExp(`${WHO}\\s+me\\s+(?:ha\\s+)?prest`, 'u'),
    new RegExp(`\\bprest(?:ó|o|ado)\\s+${WHO}`, 'u'),
    new RegExp(`(?:prestad[oa]s?|[Pp]r[eé]stamo)\\b.*?\\sa\\s+${WHO}`, 'u'),
    new RegExp(`(?:[Ll]es?|[Tt]e)\\s+(?:he\\s+)?prest.*?\\sa\\s+${WHO}`, 'u'),
  ]
  for (const re of res) {
    const w = re.exec(text)?.[1]
    if (w && !NOT_NAME.test(fold(w))) return cleanText(w, 30)
  }
  return ''
}

export function parseLoan(rawText, today) {
  const text = String(rawText || '').normalize('NFC').trim()
  const f = fold(text)
  const future = FUTURE.test(f)
  const hit = FUTURE.exec(f) || IN.exec(f) || OUT.exec(f)
  if (!hit || /\bcuanto\b/.test(f)) return null
  const dir = future || IN.test(f) ? 'in' : 'out'

  // Devolución: la fecha tras «devolver», «para», «hasta»…; antes de eso, cuándo lo recibió.
  let s = text
  let due = ''
  let dueError = ''
  let dueStart = -1
  const cues = [...f.matchAll(DUE_CUE)]
  for (const cue of cues) {
    const at = cue.index + cue[0].length
    const d = dueIn(text.slice(at), today)
    if (!d) continue
    dueStart = cue.index
    dueError = wrongDue(d, today)
    if (!dueError) due = d.date
    s = blank(s, at + d.start, at + d.end)
    break
  }
  // «El 22 de enero tengo que devolver 135 que me prestaron».
  if (!due && !dueError && cues.length && cues[0].index < hit.index) {
    const d = dueIn(text.slice(0, cues[0].index), today)
    if (d) { dueStart = d.start; dueError = wrongDue(d, today); if (!dueError) due = d.date; s = blank(s, d.start, d.end) }
  }
  // Una fecha suelta es la de devolución si queda más cerca en el futuro que en el pasado.
  if (!due && !dueError) {
    const d = findDate(s, today)
    const ahead = d?.kind === 'absolute' ? Math.round((fromKey(d.date) - today) / 86400000) : 0
    if (ahead > 0 && ahead < 183) { dueStart = d.start; dueError = wrongDue(d, today); if (!dueError) due = d.date; s = blank(s, d.start, d.end) }
  }
  let received = toKey(today)
  const got = pastDate(s, today)
  if (got.start >= 0) { s = blank(s, got.start, got.end); if (!got.error) received = got.date }

  const fs = fold(s)
  const amounts = incomeAmounts(s, null).filter((a) => !THINGS.test(fs.slice(a.end)) && !/^[a-z]/.test(fs.slice(a.end)))
  if (!amounts.length && !MONEY.test(f)) return null // «me prestaron un libro»
  const interest = amounts.length === 2 && dueStart >= 0 && amounts[1].start > dueStart && amounts[0].start < dueStart
  // Ya dijo qué quiere en la misma frase («…, agéndame la devolución»).
  const money = /\b(?:agrega|registra|suma|anade)(?:me|lo|la|los)?\b(?!\s+que\b)/.test(f)
  const reminder = /\b(?:agenda|recuerda)(?:me|lo|la|los|melo)?\b(?!\s+que\s+me\s+(?:han\s+)?prest)/.test(f)
  return {
    dir, future,
    amount: amounts.length === 1 || interest ? amounts[0].cents : null,
    repay: interest ? amounts[1].cents : null,
    due, dueError, received, lender: lenderOf(text),
    choice: money || reminder ? { money, reminder } : null,
  }
}

// ---------- Elección ----------

const MONEY_N = 'dinero|plata|ingreso|monto|efectivo|disponible|finanzas'
const DEBT_N = 'deudas?|recordatorios?|devolucion|calendario|evento|pago|aviso'
const NEG = new RegExp(`\\b(?:no|sin|menos|excepto|salvo|ni)\\s+(?:(?:me|lo|la|el|los|las|quiero|agregues|agregar|agendes|agendar|registres|registrar|sumes|sumar|anadas|pongas|guardes|toques|a|al|de)\\s+)*(?:(${MONEY_N})|(${DEBT_N}))\\b`, 'g')
const ONLY = /\b(?:solo|solamente|unicamente|nomas)\b/
const BOTH = /\b(?:ambas?|ambos|(?:las|los)\s+(?:dos|2)|todo|todas)\b/
const FILLER = /^(?:solo|solamente|unicamente|nomas|nada|mas|no|sin|menos|excepto|salvo|ni|el|la|los|las|lo|de|del|al|a|en|mi|mis|me|y|e|o|pero|que|por|para|favor|porfa|porfavor|quiero|quisiera|prefiero|mejor|haz|hazlo|pon|ponlo|ponla|dale|si|ok|tu|ese|esa|este|esta|eso|opcion|opciones|cosas|numero|una?|uno|primer[oa]|segund[oa]|con|como|prestamo|prestado|prestaron|devolver|tengo|dos|ambas?|ambos|todo|todas|agregues|agregar|agendes|agendar|registres|registrar|sumes|sumar|anadas|anadir|pongas|guardes|toques|agrega(?:me|lo|la)?|registra(?:me|lo|la)?|suma(?:me|lo|la)?|anade(?:me|lo|la)?|agenda(?:me|lo|la)?|anota(?:me|lo|la)?|recuerda(?:me|melo|lo)?|recordar(?:me|melo)?|soles|\d+)$/

// «3», «1 y 3», «regístrala en Deudas», «agrega el dinero y ponla en deudas».
const AS_DEBT = /\b(?:en|a)\s+(?:mis\s+)?deudas\b|\bregistra(?:r|la|lo|me)?\s+(?:como\s+)?(?:(?:la|una|mi)\s+)?deuda\b|\bcomo\s+deuda\b/
function debtChoice(text, today) {
  const f = normalizeChoice(text)
  if (/\bno\b|\bsin\b/.test(f)) return null
  const third = /^(?:(?:solo|la|el|opcion|numero)\s+)*(?:3|tres|tercera)$/.test(f)
  const both = /^(?:(?:la|el|opcion|numero)\s+)*(?:(?:1|uno|una|primera)\s*(?:y|e|\+)?\s*(?:la\s+)?(?:3|tres|tercera)|(?:3|tres|tercera)\s*(?:y|\+)?\s*(?:la\s+)?(?:1|uno|una|primera))$/.test(f)
  if (!third && !both && !AS_DEBT.test(f)) return null
  const d = AS_DEBT.test(f) ? dueIn(text, today) : null
  return { money: both || new RegExp(`\\b(?:${MONEY_N})\\b`).test(f.replace(/\ben\s+finanzas\b/, '')), reminder: false, due: d && !d.error && d.date >= toKey(today) ? d.date : '', debt: true }
}
const normalizeChoice = (s) => collapse(fold(s).replace(/[^a-z0-9+]+/g, ' '))

export function loanChoice(rawText, today) {
  if (/[?¿\n]/.test(rawText)) return null
  const asDebt = String(rawText).length <= 120 && !parseLoan(rawText, today) && debtChoice(rawText, today)
  if (asDebt) return asDebt
  const text = collapse(String(rawText).normalize('NFC').replace(/[¡!.,;:"«»]+/g, ' '))
  const full = fold(text)
  const noun = new RegExp(`\\b(?:${MONEY_N}|${DEBT_N})\\b`)
  // «agenda la deuda para el 25»: fecha nueva. Sin sustantivo, «el 2» es la opción 2, no una fecha.
  const d = noun.test(full) ? dueIn(text, today) : null
  const f = d && !d.error ? collapse(blank(full, d.start, d.end)) : full
  if (!f || f.split(' ').some((w) => !FILLER.test(w) && !noun.test(w))) return null
  const out = (money, reminder) => ({ money, reminder, due: reminder && d && !d.error && d.date >= toKey(today) ? d.date : '' })

  const neg = [...f.matchAll(NEG)]
  if (neg.length) {
    const noMoney = neg.some((m) => m[1])
    const noDebt = neg.some((m) => m[2])
    return noMoney && noDebt ? null : out(!noMoney, !noDebt)
  }
  if (BOTH.test(f)) return out(true, true)
  const iM = f.search(new RegExp(`\\b(?:${MONEY_N})\\b`))
  const iR = f.search(new RegExp(`\\b(?:${DEBT_N})\\b`))
  if (iM >= 0 && iR >= 0) return ONLY.test(f) && !/\sy\s/.test(f) ? out(iM < iR, iR < iM) : out(true, true)
  // «agrega el dinero y agéndalo»
  const addIt = /\b(?:agrega|registra|suma|anade)(?:lo|la)\b/.test(f) && !/\bcalendario\b/.test(f)
  const planIt = /\b(?:agenda|anota|recuerda)(?:lo|la|me|melo)\b/.test(f)
  if (iM >= 0) return out(true, planIt)
  if (iR >= 0) return out(addIt, true)
  const idx = pickIndexes(f.replace(new RegExp(ONLY, 'g'), ' ').trim(), 2)
  if (idx) return out(idx.includes(0), idx.includes(1))
  if (/\b(?:agenda|recuerda|recordar)(?:me|melo|lo|la)?\b/.test(f)) return out(addIt, true)
  return /\b(?:agrega|registra|suma|anade)(?:me|lo|la)?\b/.test(f) ? out(true, false) : null
}

// Último préstamo contado en los mensajes recientes y aún sin tarjeta (p. ej. preguntó Gemini y este
// turno responde Local, o se recargó la página).
export function recentLoan(messages, today) {
  for (const m of (messages || []).slice(-6).reverse()) {
    if (m.role === 'proposal') return null
    const loan = m.role === 'user' && parseLoan(m.text, today)
    if (loan) return loan.dir === 'in' && !loan.future ? loan : null
  }
  return null
}

// ---------- Diálogo ----------

const money = (cents, env) => formatMoney(cents, env.currency)
export const LOAN_LINES = {
  amount: '¿De cuánto fue el préstamo?',
  due: '¿Qué día lo tienes que devolver?',
  collect: '¿Qué día te recuerdo cobrarlo? Responde con la fecha o «no».',
  future: 'Aún no lo has recibido, así que no lo sumo a tu dinero. Cuando te lo presten, dime el monto y la fecha de devolución.',
  cancel: 'De acuerdo, no registro ni agendo nada.',
  retry: 'Responde «1» (agregar el dinero), «2» (agendar la devolución), «3» (registrarla en Deudas), «ambas» (1 y 2) o «1 y 3».',
}

export function loanQuestion(p, env) {
  const m = money(p.amount, env)
  const when = p.due ? `, ${whenLabel(p.due, env.today)}` : ' (te pregunto el día)'
  return `Te prestaron ${m}${p.due ? ` y ${p.repay ? `devuelves ${money(p.repay, env)}` : 'los devuelves'} ${whenLabel(p.due, env.today)}` : ''}. ¿Qué hago?\n1. Agregar ${m} como dinero disponible en Finanzas\n2. Agendar el recordatorio de devolución en el Calendario${when}\n3. Registrarla en Deudas, en vez del recordatorio: verás cuánto falta y su fecha\nResponde «1», «2», «3», «ambas» (1 y 2) o «1 y 3».`
}

const ask = (p, need, text) => ({ ask: { ...p, need }, text })

function next(p, env) {
  if (!p.amount) return ask(p, 'amount', LOAN_LINES.amount)
  if (!p.choice) return ask(p, 'choice', `${p.dueError ? `${p.dueError} ` : ''}${loanQuestion(p, env)}`)
  if ((p.choice.reminder || p.choice.debt) && !p.due) return ask(p, 'due', `${p.dueError ? `${p.dueError} ` : ''}${LOAN_LINES.due}`)
  const { money: add, reminder, debt } = p.choice
  const base = debt ? `${add ? 'El dinero suma a tu disponible y a la base de tu presupuesto; al devolverlo, el abono lo compensa.' : 'No agrego dinero a Finanzas.'} Elige en la tarjeta si es deuda buena o mala.` : add ? 'El préstamo suma a tu disponible y también a la base de tu presupuesto, como cualquier ingreso extra.' : 'Solo agendo la devolución: no agrego dinero a Finanzas.'
  return tool('propose_loan', {
    amount: p.amount / 100, add_money: add, add_reminder: reminder, ...(debt ? { add_debt: true } : {}),
    ...(add ? { received_date: p.received } : {}),
    ...(reminder || debt ? { due_date: p.due } : {}),
    ...((reminder || debt) && p.repay ? { repay_amount: p.repay / 100 } : {}),
    ...(p.lender ? { lender: p.lender } : {}),
  }, {}, `${add && (reminder || debt) ? 'Revisa las dos partes (puedes desmarcar una) y confirma.' : 'Revisa la tarjeta y confirma.'} ${base}`)
}

const collect = (p, env) => tool('propose_events', { events: [{ title: `Cobrar préstamo${p.lender ? ` a ${p.lender}` : ''}`, date: p.due, note: p.amount ? money(p.amount, env) : '' }] }, {}, 'Revisa la tarjeta y confirma para agendarlo.')

export function handleLoan(loan, env) {
  const p = { kind: 'loan', ...loan }
  if (loan.dir === 'out') {
    const why = 'Prestar dinero es una salida, no un ingreso: no lo sumo. Si quieres descontarlo, dime después, p. ej., «registra un gasto de 100 en préstamo».'
    return ask(p, 'collect', loan.due ? `${why} ¿Agendo un recordatorio para cobrarlo ${whenLabel(loan.due, env.today)}?` : `${why} ${LOAN_LINES.collect}`)
  }
  return loan.future ? reply(LOAN_LINES.future) : next(p, env)
}

const YES = /^(?:si|sip|claro|dale|ok|okay|vale|ya|hazlo|agendalo|agendala|de acuerdo|si por favor|por favor)$/

export function fillLoan(p, body, c, env) {
  const today = fromKey(env.today)
  if (parseLoan(body, today)) return null // cuenta otro préstamo (o lo repite completo)
  if (p.need === 'choice') {
    const choice = loanChoice(body, today)
    return choice && next({ ...p, choice, due: choice.due || p.due, dueError: '' }, env)
  }
  if (p.need === 'amount') {
    const amounts = incomeAmounts(body, today)
    return amounts.length === 1 && c.split(' ').length <= 5 ? next({ ...p, amount: amounts[0].cents }, env) : null
  }
  if (p.need === 'collect' && p.due && YES.test(c)) return collect(p, env)
  // Falta la fecha: solo la fecha, sin otra petición dentro.
  const d = dueIn(body, today)
  const rest = d && collapse(fold(blank(body, d.start, d.end)).replace(/[^a-z0-9]+/g, ' ')).replace(/\b(?:el|para|a|en|los?|dia|devuelvo|devolver|tengo|que|seria|es|si|agendalo|cobrarlo|recuerdame|hasta)\b/g, '').trim()
  if (!d || rest) return null
  const bad = wrongDue(d, today)
  if (bad) return ask(p, p.need, `${bad} ¿Qué día es?`)
  return p.need === 'collect' ? collect({ ...p, due: d.date }, env) : next({ ...p, due: d.date, dueError: '' }, env)
}

export function loanPrompt(p, env) {
  if (p.need === 'choice') return loanQuestion(p, env)
  if (p.need === 'collect') return p.due ? `¿Agendo el recordatorio para cobrarlo ${whenLabel(p.due, env.today)}? Responde «sí» o «no».` : LOAN_LINES.collect
  return LOAN_LINES[p.need]
}
export const loanRetry = (p, env) => (p.need === 'choice' ? LOAN_LINES.retry : p.need === 'amount' ? 'No vi el monto. ¿De cuánto fue? (p. ej. «135»)' : p.need === 'due' ? 'No reconocí el día. ¿Cuándo lo devuelves? (p. ej. «el 22 de enero»)' : loanPrompt(p, env))
