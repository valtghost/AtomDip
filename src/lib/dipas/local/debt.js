// Modo Local: deudas propias («¿cuánto me falta pagar de la laptop?», «aboné 100 a la laptop», «pagué la cuota de la laptop»). Solo
// interpreta y pregunta lo que falta; las cifras y la tarjeta son las de get_debts y propose_debt_payment. parseDebt sirve también de
// salvaguarda frente a los modelos (../debting.js). Un préstamo que se acaba de recibir es de loan.js.
//
// parseDebt(text, today: Date, items: [{ id, name }] activas) -> null
//   | { op: 'pay'|'status'|'new', hits: [deudas nombradas], other: nombró otra que no está, amount (centavos)|null, pay: 'installment'|'all'|'', multiple, date, error? }
import { fromKey } from '../../dates.js'
import { incomeAmounts, pastDate } from './income.js'
import { chooseOptions, reply, tool } from './edit.js'
import { matchInvestments as matchNames, withoutNames } from './invest.js'
import { digitize } from './spend.js'
import { fold } from './text.js'
import { words } from './match.js'

const WORD = /\bdeudas?\b/
const CUOTA = /\b(?:cuotas?|mensualidad)\b/
const ABONO = /\b(?:abone|abonar|abono|amortice)\b/
const PAID = /\b(?:pague|page|cancele|liquide|adelante|termine\s+de\s+pagar|pagado)\b/
const NOT = /\b(?:tengo\s+que|debo\s+(?:pagar|abonar)|hay\s+que|voy\s+a|quiero|recuerda(?:me)?|recordarme|agenda(?:me)?|habito|carpeta|me\s+pagaron|me\s+abonaron|prest\w+)\b/
const NEW = /\b(?:registra(?:r|me)?|crea(?:r|me)?|anade|anadir|agrega(?:r|me)?|anota(?:r|me)?|nueva|tengo\s+una)\b/
const STATUS = /\bcuanto\b|\bcomo\s+v|\bmis?\s+deudas?\b|\b(?:muestra(?:me)?|ver|lista|estado|resumen)\b|^\s*(?:las\s+)?deudas\s*$/
const OWE = /\bcuanto\s+debo\b(?!\s+(?:ahorrar|gastar|apartar|invertir|beber|tomar|dormir|estudiar))|\bcuanto\s+(?:me\s+)?falta\s+(?:por\s+|para\s+)?(?:terminar\s+de\s+)?pagar\b|\bque\s+debo\b(?=\s*[?]?\s*$)/
const NAMED = /\b(?:cuota|deuda|abon[eo]|mensualidad|pagar|\d)\s+(?:a|al|de|del|en|por)\s+(?:(?:el|la|los|las|mi)\s+)?([a-z]{3,})/
const PLAIN = /^(?:hoy|ayer|anteayer|este|esta|mes|soles?|dolares?|euros?|pesos?|deudas?|cuotas?|todo|toda|enero|febrero|marzo|abril|mayo|junio|julio|agosto|setiembre|septiembre|octubre|noviembre|diciembre|lunes|martes|miercoles|jueves|viernes|sabado|domingo)$/
const full = (text, items) => items.filter((i) => { const n = words(i.name).join(' '); return n.length > 1 && ` ${words(text).join(' ')} `.includes(` ${n} `) })

export function parseDebt(rawText, today, items = []) {
  const text = digitize(String(rawText || '').normalize('NFC').trim())
  const f = fold(text)
  const word = WORD.test(f)
  const hits = matchNames(text, items)
  const after = NAMED.exec(fold(withoutNames(text, items)))
  const other = !hits.length && after && !PLAIN.test(after[1]) ? after[1] : ''
  const out = (op, x = {}) => ({ op, hits, other, amount: null, pay: '', multiple: false, date: '', ...x })
  const question = /[?¿]/.test(text) || /\bcuanto\b/.test(f)
  if (question) return !/\bprest/.test(f) && (OWE.test(f) || (word && STATUS.test(f)) || (CUOTA.test(f) && hits.length && /\bcuant[ao]s?\b/.test(f))) ? out('status') : null
  if (NOT.test(f)) return null
  const paying = ABONO.test(f) || PAID.test(f)
  if (word && !paying) return NEW.test(f) ? out('new') : STATUS.test(f) ? out('status') : null
  // «Pagué 50 de luz» es un gasto: hace falta que hable de una deuda, un abono o una cuota, o que la nombre entera.
  if (!paying || !items.length || !(word || ABONO.test(f) || CUOTA.test(f) || full(text, items).length)) return null
  if (other && !word) return null // «pagué la cuota del gym»
  const several = /\b\d+\s+cuotas\b/.test(f)
  const bare = withoutNames(text, items).replace(/\b\d+(\s+cuotas)\b/gi, ' $1').replace(/\b(cuota)\s+(?:n[°º.]?\s*)?\d{1,2}\b(?![.,]\d)/gi, '$1')
  const amounts = incomeAmounts(bare, today)
  const when = pastDate(bare, today)
  const all = /\b(?:toda|todo|completa|completo|entera|termine\s+de\s+pagar|liquide)\b/.test(f)
  return out('pay', { amount: amounts.length === 1 ? amounts[0].cents : null, multiple: amounts.length > 1, pay: several ? '' : all ? 'all' : CUOTA.test(f) ? 'installment' : '', date: when.date || '', ...(when.error ? { error: when.error } : {}) })
}

// ---------- Diálogo ----------

export const DEBT_LINES = {
  cancel: 'De acuerdo, no registro ningún abono.',
  create: 'Las deudas se registran en Finanzas › Deudas, con su monto, tasa, cuotas y fecha de pago. Desde aquí te digo cuánto falta y registro abonos.',
}
export const debtPrompt = (p) => (p.need === 'choice'
  ? `¿A qué deuda?\n${p.options.map((o, i) => `${i + 1}. ${o.name}`).join('\n')}\nResponde con el número o el nombre.`
  : `¿Cuánto abonaste a «${p.name}»?${p.multiple ? ' Dime un solo monto.' : ''} También puedes decir «la cuota» o «todo».`)
const ask = (p, need) => { const q = { ...p, kind: 'debt', need }; return { ask: q, text: debtPrompt(q) } }

function next(p) {
  if (!p.id) return ask(p, 'choice')
  if (p.amount == null && (!p.pay || p.multiple)) return ask(p, 'amount')
  return tool('propose_debt_payment', { id: p.id, ...(p.amount != null ? { amount: p.amount / 100 } : { pay: p.pay }), ...(p.date ? { date: p.date } : {}) }, p.picked ? { picked: p.id } : {}, 'Revisa qué cambia en la tarjeta y confirma para registrar el abono.')
}

export function handleDebt(r, env) {
  const items = env.debts || []
  if (r.op === 'status') return tool('get_debts', {}, { ids: r.hits.map((d) => d.id) })
  if (r.op === 'new') return reply(DEBT_LINES.create)
  if (r.error) return reply(r.error)
  const list = r.hits.length ? r.hits : items
  const one = list.length === 1 && !r.other ? list[0] : null
  const out = next({ id: one?.id || '', name: one?.name || '', options: list.slice(0, 20).map((d) => ({ id: d.id, name: d.name, label: d.name })), amount: r.amount, pay: r.pay, multiple: r.multiple, date: r.date })
  return r.other && out.ask ? { ...out, text: `No encuentro «${r.other}» entre tus deudas activas. ${out.text}` } : out
}

// Respuesta a la pregunta pendiente, o null.
export function fillDebt(p, body, c, env) {
  if (p.need === 'choice') {
    const hits = matchNames(body, p.options) // la lista tal como se mostró: el número no se corre si una ya no está
    const one = hits.length === 1 ? hits : chooseOptions(p.options, body, c)?.picked
    return one?.length === 1 && (env.debts || []).some((x) => x.id === one[0].id) ? next({ ...p, id: one[0].id, name: one[0].name, picked: true }) : null
  }
  if (/^(?:(?:solo\s+)?(?:la|una|mi)\s+)?cuota$/.test(c)) return next({ ...p, pay: 'installment', multiple: false })
  if (/^(?:todo|toda|todo\s+lo\s+que\s+falta|completa|completo)$/.test(c)) return next({ ...p, pay: 'all', multiple: false })
  const amounts = incomeAmounts(digitize(body), fromKey(env.today))
  return amounts.length === 1 && c.split(' ').length <= 6 ? next({ ...p, amount: amounts[0].cents, multiple: false }) : null
}
