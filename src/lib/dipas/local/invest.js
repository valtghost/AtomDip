// Modo Local: inversiones («mi inversión 'Oro' me generó 20», «¿cómo van mis inversiones?», «termina mi inversión Oro, la vendí por
// 150»). Solo interpreta y pregunta lo que falta; la tarjeta y el cálculo son los de get_investments, propose_investment_return
// y propose_close_investment. parseInvest sirve también de salvaguarda frente a los modelos (../investing.js).
//
// parseInvest(text, today: Date, items: [{ id, name }] activas) -> null
//   | { op: 'return'|'close'|'status', hits: [inversiones nombradas], other: nombró otra que no está, amount (centavos)|null, multiple, date, error? }
import { fromKey } from '../../dates.js'
import { incomeAmounts, pastDate } from './income.js'
import { chooseOptions, reply, tool } from './edit.js'
import { nameTokens, words } from './match.js'
import { digitize } from './spend.js'
import { fold } from './text.js'
import { quotedTexts } from './titles.js'

const WORD = /\binversion(?:es)?\b/
const MINE = /\bmis?\s+inversion(?:es)?\b/
const GAVE = /\b(?:genero|generaron|dio|dieron|rindio|rindieron|retorno|retornaron|devolvio|devolvieron|dejo|pago|pagaron|produjo)\b/
const GOT = /\b(?:recibi|gane|cobre|saque)\b|\bme\s+(?:llego|cayo)\b/
const NOT = /\b(?:gaste|pague|compre|comprar|inverti|invertir|invierto|debo|alcanza|presupuesto|bloque|agenda|recuerda|recuerdame|habito|carpeta|queda|quedan|disponible|gasto)\b/
const CLOSE = /\b(?:termin(?:a|ar|e|ala)|cierra|cierro|cerrar|cerre|finaliza|finalizar|finalice|liquida|liquidar|liquide|vendi)\b/
const STATUS = /\bcomo\s+(?:va|van|voy|esta|estan)\b|\bcuanto\b|\brecuper\w*|\b(?:estado|resumen|rendimiento|ganancia|perdida|muestra(?:me)?|ver|lista)\b/
const NAMED = /\binversion(?:es)?\s+(?:(?:en|de|del|llamada)\s+)?(?:(?:el|la|los|las)\s+)?([a-z0-9]{3,})/
const PLAIN = /^(?:me|que|ya|por|con|hoy|ayer|genero|gener\w*|dio|rindio|pago|devolvio|dejo|termin\w*|activas?|va|van|esta|estan|como|cuanto|para|vendi\w*|recuper\w*|actual|del|desde|porque|retorno|produjo)$/

const has = (text, name) => { const n = words(name).join(' '); return n.length > 1 && ` ${words(text).join(' ')} `.includes(` ${n} `) }

// Inversiones nombradas en un texto: por el nombre completo o, si ninguna, por alguna de sus palabras.
export function matchInvestments(text, items) {
  const full = items.filter((i) => has(text, i.name))
  if (full.length) return full.filter((i) => !full.some((o) => o !== i && words(o.name).length > words(i.name).length && has(o.name, i.name)))
  const said = new Set(words(text))
  return items.filter((i) => nameTokens(i.name).some((w) => w.length >= 3 && !/^inversion/.test(w) && said.has(w)))
}

// Quita los nombres: «S&P 500» no es un monto.
export function withoutNames(text, items) {
  const f = fold(text)
  let out = text
  for (const i of items) { const n = fold(i.name); for (let k = f.indexOf(n); n && k >= 0; k = f.indexOf(n, k + n.length)) out = out.slice(0, k) + ' '.repeat(n.length) + out.slice(k + n.length) }
  return out
}

export function parseInvest(rawText, today, items = []) {
  const text = digitize(String(rawText || '').normalize('NFC').trim())
  const f = fold(text)
  const full = items.filter((i) => has(text, i.name))
  const word = WORD.test(f)
  if (!word && !(full.length && (/\bmis?\b/.test(f) || quotedTexts(text).length || /\b(?:vendi|recibi|gane)\b/.test(f)))) return null
  if (NOT.test(f)) return null
  const question = /[?¿]/.test(text) || /\bcuanto\b|\bcomo\s+v/.test(f)
  const op = question ? (STATUS.test(f) && (MINE.test(f) || full.length || /\binversiones\b/.test(f)) ? 'status' : null)
    : CLOSE.test(f) ? 'close'
    : GAVE.test(f) || GOT.test(f) ? 'return'
    : (MINE.test(f) || /^\s*(?:las\s+)?inversiones\s*$/.test(f) || full.length) && (STATUS.test(f) || /^\s*(?:mis?\s+|las\s+)?inversion(?:es)?\s*$/.test(f)) ? 'status' : null
  if (!op) return null
  const hits = matchInvestments(text, items)
  const quoted = quotedTexts(text)
  const after = NAMED.exec(f)
  const other = !hits.length && (quoted[0] || (after && !PLAIN.test(after[1]) ? after[1] : ''))
  const bare = withoutNames(text, items)
  const amounts = op === 'status' ? [] : incomeAmounts(bare, today)
  const when = op === 'status' ? { date: '' } : pastDate(bare, today)
  const zero = op === 'close' && !amounts.length && /\bpor\s+(?:nada|0|cero)\b|\bsin\s+recibir\s+nada\b|\bperdi\s+todo\b/.test(f)
  return { op, hits, other: other || '', amount: zero ? 0 : amounts.length === 1 ? amounts[0].cents : null, multiple: amounts.length > 1, date: when.date || '', ...(when.error ? { error: when.error } : {}) }
}

// ---------- Diálogo ----------

export const INVEST_LINES = {
  none: 'No tienes inversiones activas. Se registran en Finanzas › Inversiones.',
  cancel: 'De acuerdo, no cambio nada.',
}
const optionsOf = (list) => list.map((i) => ({ id: i.id, name: i.name, label: i.name }))
const which = (p) => `¿De qué inversión hablas?\n${p.options.map((o, i) => `${i + 1}. ${o.name}`).join('\n')}\nResponde con el número o el nombre.`
const howMuch = (p) => (p.op === 'close' ? `¿Cuánto recibiste al vender «${p.name}»? Escribe 0 si no recibiste nada.` : `¿Cuánto te devolvió «${p.name}»?${p.multiple ? ' Dime un solo monto.' : ''}`)
export const investPrompt = (p) => (p.need === 'choice' ? which(p) : howMuch(p))
const ask = (p, need) => { const q = { ...p, kind: 'invest', need }; return { ask: q, text: investPrompt(q) } }

function next(p) {
  if (!p.id) return ask(p, 'choice')
  if (p.amount == null) return ask(p, 'amount')
  const date = p.date ? { date: p.date } : {}
  const meta = p.picked ? { picked: p.id } : {}
  return p.op === 'close'
    ? tool('propose_close_investment', { id: p.id, sale_amount: p.amount / 100, ...date }, meta, 'Revisa las cuentas en la tarjeta y confirma para terminarla.')
    : tool('propose_investment_return', { id: p.id, amount: p.amount / 100, ...date }, meta, 'Revisa la tarjeta: se registra como ingreso extra vinculado a esa inversión.')
}

export function handleInvest(r, env) {
  const items = env.investments || []
  if (r.op === 'status') return tool('get_investments', {}, { ids: r.hits.map((i) => i.id) })
  if (!items.length) return r.op === 'close' ? reply(INVEST_LINES.none) : null // sin inversiones, un ingreso cualquiera sigue su camino
  if (r.error) return reply(r.error)
  const list = r.hits.length ? r.hits : items
  const one = list.length === 1 && !r.other ? list[0] : null
  const p = { op: r.op, id: one?.id || '', name: one?.name || '', options: optionsOf(list.slice(0, 20)), amount: r.amount, multiple: r.multiple, date: r.date }
  const out = next(p)
  return r.other && out.ask ? { ...out, text: `No encuentro «${r.other}» entre tus inversiones activas. ${out.text}` } : out
}

// Respuesta a la pregunta pendiente, o null.
export function fillInvest(p, body, c, env) {
  if (p.need === 'choice') {
    const hits = matchInvestments(body, p.options) // la lista tal como se mostró: el número no se corre si una ya no está
    const one = hits.length === 1 ? hits : chooseOptions(p.options, body, c)?.picked
    return one?.length === 1 && (env.investments || []).some((x) => x.id === one[0].id) ? next({ ...p, id: one[0].id, name: one[0].name, picked: true }) : null
  }
  if (p.op === 'close' && /^(?:0|cero|nada|no\s+recibi\s+nada)$/.test(c)) return next({ ...p, amount: 0 })
  const amounts = incomeAmounts(digitize(body), fromKey(env.today))
  return amounts.length === 1 && c.split(' ').length <= 6 ? next({ ...p, amount: amounts[0].cents, multiple: false }) : null
}
