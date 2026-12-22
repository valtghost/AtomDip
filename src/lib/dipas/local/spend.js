// Modo Local: gastos puntuales («lo gasté en cerveza», «tuve un accidente y gasté 300», «registra un
// gasto de 50 en taxi»). Solo interpreta y pregunta lo que falta: la categoría, el efecto y la tarjeta
// son los de propose_expense. parseExpense sirve también de salvaguarda frente a los modelos (tools.js).
//
// parseExpense(text, today) -> null (no es un gasto)
//   | { line }                                      respuesta directa (gasto fijo, fecha futura…)
//   | { income, spend }                             contó antes un ingreso: primero se registra ese
//   | { items: [{ amount|null, description }], total, half, date, needDate }
//     total: hay varios montos y no está claro cuánto fue en total.
import { fromKey } from '../../dates.js'
import { formatMoney } from '../../finance.js'
import { cleanText, MAX_CONCEPT } from '../schemas.js'
import { pickCategory } from '../spending.js'
import { reply, tool, whenLabel } from './edit.js'
import { incomeAmounts, parseIncome, pastDate } from './income.js'
import { capFirst, fold } from './text.js'

const SPENT = /(?<!\bno\s)(?<!\bno\s(?:me|lo|la|los|las|he)\s)(?:\b(?:ya|me|nos|se|te|le|les|lo|la|los|las|he|hemos)\s+)*\b(?:gaste|gastamos|(?<!\bque\s)(?:pague|compre)|pagamos|compramos|(?<=\b(?:he|hemos)\s)(?:gastado|pagado|comprado)|(?<=\bme\s)(?:cobraron|costo|costaron)|(?<=\bse\s+me\s)(?:fue|fueron)(?=\s+\d))\b/
const ORDER = /\b(?:registra|anota|apunta|agrega|anade|suma|mete|pon|registrar|anotar|agregar)(?:me|lo|la)?\s+(?:(?:un|una|el|este|otro|mi|como|nuevo)\s+)*gastos?\b|^\s*(?:(?:un|nuevo|otro)\s+)*gasto\s+(?:de|en|por)\b|\b(?:hice|tuve)\s+un\s+gasto\b/
const NOT_MINE = /^\s*(?:agenda|recuerda|elimina|borra|quita|crea(?!\w*\s.*\bgasto))\w*\b|\bcuanto\b|\b(?:habito|evento|carpeta|recordatorio)s?\b/
const RECURRING = /\bgastos?\s+fijos?\b|\b(?:cada|al|por)\s+mes\b|\btodos\s+los\s+meses\b|\bmensual(?:es|mente)?\b|\bcada\s+(?:semana|quincena|dia)\b/
const PRESENT = /\b(?:pago|gasto|me\s+cobran|pagamos|gastamos)\b/
const STOP_PAYING = /\bya\s+no\b/
const VAGUE_DATE = /\b(?:la\s+semana|el\s+mes|el\s+ano)\s+pasad[oa]\b/
const HAD = /\b(?:tenia|tengo|habia|quedan?|quedaban?)\b/
const COUNTED = /^\s+(?!nomas|gracias|pesos|antes|entonces|menos)[a-z]{4,}s\b/ // «2 cervezas»

export const EXPENSE_LINES = {
  recurring: 'Los gastos fijos se crean, cambian o pausan en Finanzas y se cargan solos su día. Aquí registro gastos puntuales, p. ej. «gasté 20 en taxi», y elimino gastos fijos.',
  future: 'Aún no lo registro: esa fecha no ha llegado. Cuando lo gastes, dímelo; si quieres, agendo un recordatorio.',
  what: '¿En qué lo gastaste?',
  date: '¿Qué día fue? P. ej. «el 15» o «ayer».',
  total: '¿Cuánto gastaste en total?',
  cancel: 'De acuerdo, no registro el gasto.',
}

// ---------- Montos ----------

const UNITS = { dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20, veintiuno: 21, veintidos: 22, veintitres: 23, veinticuatro: 24, veinticinco: 25, veintiseis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29, treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90, cien: 100, ciento: 100, doscientos: 200, trescientos: 300, cuatrocientos: 400, quinientos: 500, seiscientos: 600, setecientos: 700, ochocientos: 800, novecientos: 900, mil: 1000 }
const WORD = Object.keys(UNITS).join('|')
const NUMBER_WORDS = new RegExp(`\\b(?:${WORD})(?:\\s+(?:y\\s+)?(?:${WORD}))*\\b`, 'g')

// «gasté veinte soles» -> «gasté 20 soles». Solo tras el verbo o ante la moneda, o si es toda la respuesta.
export function digitize(text) {
  const f = fold(text)
  let out = ''
  let last = 0
  for (const m of f.matchAll(NUMBER_WORDS)) {
    const end = m.index + m[0].length
    const isMoney = /^\s+(?:soles?|lucas|pesos?|dolares?|euros?)\b/.test(f.slice(end)) || /\b(?:gaste|pague|gastamos|pagamos|gasto\s+de|cobraron|costo)\s+(?:como\s+|unos\s+|casi\s+)?$/.test(f.slice(0, m.index)) || f.trim() === m[0]
    if (!isMoney) continue
    let total = 0
    let part = 0
    for (const w of m[0].split(/\s+/)) { if (w === 'y') continue; if (w === 'mil') { total += (part || 1) * 1000; part = 0 } else part += UNITS[w] }
    out += text.slice(last, m.index) + (total + part)
    last = end
  }
  return out + text.slice(last)
}

// Montos de un gasto: sin horas, fechas, cantidades («2 cervezas») ni el dinero del que salió («de los 50 que tenía»).
function spentAmounts(text, today) {
  const f = fold(text)
  const all = incomeAmounts(text, today).filter((a) => !/\bde\s+(?:los|las|mis|esos)\s+(?:s\/\.?\s*)?$/.test(f.slice(0, a.start)))
  const isCount = (a) => /\d$/.test(a.text) && COUNTED.test(f.slice(a.end))
  return { amounts: all.filter((a) => !isCount(a)), counted: all.some(isCount) || /\bcada\s+un[oa]\b|\bc\/u\b/.test(f) }
}

// ---------- Concepto ----------

const LEADING = new Set('en de del por para con el la los las un una unos unas mi mis todo toda todos todas eso esa ese esos plata dinero lo que gane me dieron mitad como casi total hoy ayer soles sol y e fue fueron a al resto demas ya se le nos tuve tuvimos hubo oye dipas hola pues bueno uso use extra gasto'.split(' '))
const ENDING = new Set('que porque pero cuando pues ponlo ponla registralo registrala anotalo anotala asi entonces es va'.split(' '))
const TRAILING = new Set('por en de del y e a al con para el la los las un una nomas nada mas ya solo solamente pasado me lo'.split(' '))
const CUT = '¦'

function conceptOf(text) {
  const src = text.replace(/\bde\s+(?:los|las|mis|esos)\s+\d[\d.,]*(?:\s+(?:soles|lucas|pesos))?(?:\s+que\s+\S+)?/gi, ' ').replace(/\bcon\s+(?:la\s+|mi\s+)?(?:tarjeta|efectivo|yape|plin|cr[eé]dito|d[eé]bito)\b/gi, ' ').replace(/([,.;:!?¡¿()"«»\n]+)/g, ` ${CUT} `)
  const out = []
  for (const w of src.split(/\s+/).filter(Boolean)) {
    const f = fold(w)
    if (!out.length && (w === CUT || LEADING.has(f) || /^\d+$/.test(f))) continue
    if (w === CUT || ENDING.has(f)) break
    out.push(w)
    if (out.length === 6) break
  }
  while (out.length && TRAILING.has(fold(out.at(-1)))) out.pop()
  return cleanText(capFirst(out.join(' ')), MAX_CONCEPT)
}
const mask = (text, spans) => [...spans].sort((a, b) => b[0] - a[0]).reduce((s, [a, b]) => `${s.slice(0, a)} ${CUT} ${s.slice(b)}`, text)

// ---------- Interpretar ----------

export function parseExpense(rawText, today) {
  const text = digitize(String(rawText || '').normalize('NFC').trim())
  const f = fold(text)
  const order = ORDER.exec(f)
  if (NOT_MINE.test(f) || (/[?¿]/.test(text) && !order)) return null
  const verb = SPENT.exec(f) || order
  if (RECURRING.test(f) && !STOP_PAYING.test(f) && (order || PRESENT.test(f) || verb)) return { line: EXPENSE_LINES.recurring }
  if (!verb) return null

  const at = verb.index + verb[0].length
  const before = text.slice(0, verb.index)
  const after = text.slice(at)
  const tail = spentAmounts(after, today)
  const head = tail.amounts.length || HAD.test(fold(before)) ? { amounts: [], counted: false } : spentAmounts(before, today)
  // «Gané 20 de una venta y lo gasté en cerveza»: son dos movimientos.
  if (head.amounts.length && parseIncome(before, today)?.amount) return { income: before.replace(/[\s,;]*(?:\b[ye]\s*)?$/, ''), spend: text.slice(verb.index).trim() }

  const when = pastDate(text, today)
  if (when.future) return { line: EXPENSE_LINES.future }
  if (when.error) return { line: when.old ? when.error : `${when.error} ${EXPENSE_LINES.date}` }
  const vague = when.start < 0 && VAGUE_DATE.exec(f)
  const span = when.start >= 0 ? [when.start, when.end] : vague ? [vague.index, vague.index + vague[0].length] : null
  const spansIn = (from, to, amounts) => [
    ...amounts.map((a) => [a.start, a.end]),
    ...(span && span[0] >= from && span[1] <= to ? [[span[0] - from, span[1] - from]] : []),
  ]
  const base = { date: when.date, needDate: !!vague, half: /\bla\s+mitad\b/.test(f), total: false }

  // «20 en cerveza y 15 en taxi»: un gasto por monto. Si no se separan bien, se pregunta el total.
  if (tail.amounts.length > 1) {
    const parts = tail.amounts.map((a, i) => {
      const end = tail.amounts[i + 1]?.start ?? after.length
      const piece = mask(after.slice(a.end, end), spansIn(at + a.end, at + end, []))
      return /^\s*(?:en|de|por|para)\s/i.test(piece) ? { amount: a.cents, description: conceptOf(piece) } : null
    })
    if (!tail.counted && parts.length <= 5 && parts.every((p) => p?.description)) return { ...base, items: parts }
  }
  const amounts = tail.amounts.length ? tail.amounts : head.amounts
  const description = conceptOf(mask(after, spansIn(at, text.length, tail.amounts))) || conceptOf(mask(before, spansIn(0, verb.index, head.amounts)))
  const total = amounts.length > 1 || (amounts.length > 0 && tail.counted)
  return { ...base, total, items: [{ amount: amounts.length === 1 && !total ? amounts[0].cents : null, description }] }
}

// ---------- Diálogo ----------

const ask = (p, need, text) => ({ ask: { ...p, need }, text })
const howMuch = (p) => (p.total ? EXPENSE_LINES.total : p.description ? `¿Cuánto gastaste en «${p.description}»?` : '¿Cuánto gastaste?')

const callFor = (p) => tool('propose_expense', {
  ...(p.recent ? { use_recent_income: p.half ? 'half' : 'all' } : { amount: p.amount / 100 }),
  description: p.description, date: p.date,
})

function next(p, env) {
  const recent = !p.amount && !p.total ? env.recentIncome : null
  if (!p.amount && !recent) return ask(p, 'amount', howMuch(p))
  if (!p.description) return ask(p, 'what', EXPENSE_LINES.what)
  if (p.needDate) return ask(p, 'date', EXPENSE_LINES.date)
  const { category } = pickCategory({ description: p.description, text: p.text }, env.categories || [])
  const lines = [recent
    ? `No dijiste el monto: te sugiero ${formatMoney(p.half ? Math.round(recent.amount / 2) : recent.amount, env.currency || 'MXN')}, ${p.half ? 'la mitad de lo que' : 'lo que'} ${recent.amount < recent.total ? 'queda del ingreso' : 'registraste como ingreso'} «${recent.description}». Cámbialo en la tarjeta si no fue eso.`
    : 'Revisa la tarjeta y confirma para registrar el gasto.']
  if (p.date !== env.today) lines.push(`Lo anoto con fecha de ${whenLabel(p.date, env.today).replace(/^el /, '')}.`)
  if (!category) lines.push('Elige tú la categoría: no me queda claro si es una necesidad o un gusto.')
  return { ...callFor({ ...p, recent: !!recent }), text: lines.join(' ') }
}

// income(text): cómo atiende el diálogo un ingreso extra.
export function handleExpense(ex, text, env, income) {
  if (ex.line) return reply(ex.line)
  if (ex.income) {
    const out = income(ex.income)
    return { ...out, text: `${out.text} Primero el ingreso; cuando lo confirmes, dime «${ex.spend}» y preparo el gasto.` }
  }
  const { items, ...rest } = ex
  if (items.length === 1) return next({ kind: 'expense', ...rest, ...items[0], text }, env)
  if (ex.needDate) return reply('¿Qué día fueron? Dímelo otra vez con la fecha, p. ej. «el 15 gasté 20 en taxi y 15 en pan».')
  return { text: `Son ${items.length} gastos, cada uno en su tarjeta: revisa la categoría y confirma.`, toolCalls: items.flatMap((i) => callFor({ ...rest, ...i }).toolCalls), stop: 'tool_use' }
}

export function fillExpense(p, body, env) {
  const today = fromKey(env.today)
  if (/[?¿\n]/.test(body) || parseExpense(body, today)) return null
  const text = digitize(body)
  if (p.need === 'date') {
    const d = pastDate(text, today)
    if (d.error) return ask(p, 'date', `${d.future ? 'Esa fecha no ha llegado.' : d.error} ${EXPENSE_LINES.date}`)
    return d.start >= 0 ? next({ ...p, date: d.date, needDate: false }, env) : null
  }
  if (body.split(/\s+/).length > 8) return null
  if (p.need === 'amount') {
    const { amounts, counted } = spentAmounts(text, today)
    return amounts.length === 1 && !counted ? next({ ...p, amount: amounts[0].cents, total: false }, env) : null
  }
  const description = conceptOf(text)
  return description ? next({ ...p, description, text: `${p.text || ''}, ${body}` }, env) : null
}

export const expensePrompt = (p) => (p.need === 'amount' ? howMuch(p) : EXPENSE_LINES[p.need])
export const expenseRetry = (p) => (p.need === 'amount' ? 'No vi el monto. ¿Cuánto gastaste? (p. ej. «20»)' : expensePrompt(p))
