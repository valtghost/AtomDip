// Modo Local: crear una meta («quiero ahorrar 500 para el 30 de junio», «crea una meta: terminar el curso con mi hábito de inglés para marzo»).
// Solo interpreta y pregunta lo que falta; las reglas y la tarjeta son las de propose_goal (goaling.js).
import { formatMoney } from '../../finance.js'
import { linkable, MAX_LINKS } from '../../goals.js'
import { fromKey } from '../../dates.js'
import { amountsIn } from '../goaling.js'
import { findDate } from './dates.js'
import { chooseOptions, reply, tool } from './edit.js'
import { findMatches } from './match.js'
import { digitize } from './spend.js'
import { capFirst, collapse, fold, removeSpans } from './text.js'

export const GOAL_LINES = {
  cancel: 'De acuerdo, no creo la meta.',
  edit: 'Una meta solo se corrige el día en que se creó; después no se rebaja ni se pospone. Puedo darla por cumplida o abandonarla: «cumplí la meta …», «abandona la meta …».',
  type: '¿La meta es ahorrar un monto o lograr algo con tus hábitos? Responde «ahorro» u «objetivo».',
  title: '¿Qué quieres lograr? Dímelo en una frase, p. ej. «terminar el curso de inglés».',
  amount: '¿Cuánto quieres ahorrar?',
  date: '¿Para qué día es la fecha límite? Desde mañana no se podrá cambiar. (p. ej. «30 de junio»)',
  future: 'La fecha límite debe ser desde mañana. ¿Para qué día?',
  noHabits: 'Una meta así se sostiene con tus hábitos y aún no tienes ninguno. Crea uno primero, p. ej. «crea el hábito estudiar inglés todos los días».',
  card: 'Revisa la tarjeta y confirma para crear la meta. Desde mañana no se podrá cambiar.',
}
const MAKE = /\b(?:crea(?:me|r)?|nueva|pon(?:me|er|gamos)?|agrega(?:me|r)?|anade(?:me)?|anadir|quiero|hazme|hacer|fija(?:me|r)?|registra(?:r)?|anota(?:me|r)?|proponme|definir|establece(?:r)?)\s+(?:tener\s+|crear\s+|hacer\s+|poner(?:me)?\s+)?(?:(?:una|la|mi|otra)\s+)?(?:nueva\s+)?meta\b/
const SAVE = /^\s*(?:(?:quiero|necesito|quisiera|me\s+gustaria|voy\s+a|me\s+propongo|mi\s+meta\s+es|ayudame\s+a)\s+)(?:poder\s+)?(?:ahorrar|juntar)\b/
const TOUCH = /\b(?:elimina(?:r)?|borra(?:r)?|quita(?:r)?|cumpli|completa(?:r)?|abandona(?:r)?|pospon(?:er|me)?|aplaza(?:r)?|cambia(?:r)?|mueve|mover|edita(?:r)?)\s+(?:(?:la|mi|una|esa|esta)\s+)?(?:fecha\s+(?:limite\s+)?de\s+(?:la|mi)\s+)?meta\b/

const deadline = (text, env) => findDate(text, fromKey(env.today))

// -> null | { touch: true } | { type, title, amount, date, error?, ids }
export function parseGoal(text, env) {
  const f = fold(text)
  if (TOUCH.test(f)) return { touch: true }
  const make = MAKE.exec(f)
  const save = SAVE.exec(f)
  if (!make && (!save || /[?¿]/.test(text))) return null
  const flat = digitize(text)
  const d = deadline(flat, env)
  const [amount] = amountsIn(flat, env.today)
  const type = save || /\b(?:ahorr\w*|juntar)\b/.test(f) ? 'saving' : make && amount && /\b(?:de|por)\s*$/.test(fold(flat).slice(0, amount.start)) && !linkedIds(flat, env).ids.length ? 'saving' : ''
  // El título: lo que queda sin la orden, el monto, la fecha ni «con mi hábito de…».
  const link = type === 'saving' ? null : linkedIds(flat, env)
  const lead = make ? [make.index, make.index + make[0].length] : [save.index, save.index + save[0].length]
  const spans = [lead, d && [d.start, d.end], type === 'saving' && amount && [amount.start, amount.end], link?.span].filter(Boolean)
  const title = clean(removeSpans(digitizeSafe(text, flat), spans))
  return { type: type || (title || link?.ids.length ? 'habits' : ''), title, amount: type === 'saving' ? amount?.cents || null : null, date: d?.date || '', ...(d?.error ? { error: d.error } : {}), ids: link?.ids || [] }
}
// digitize cambia la longitud solo si había un monto en palabras: los tramos son los de ese texto.
const digitizeSafe = (text, flat) => (flat.length === text.length ? text : flat)

function clean(s) {
  let t = collapse(s.replace(/[.,;:!¡"«»]+/g, ' '))
  for (let i = 0; i < 6; i++) t = t.replace(/^(?:de\s+ahorros?|de\s+objetivos?|para|de|del|por|que\s+sea|es|a|y|con|en|antes|un\s+total|un(?:[oa]s?)?)(?:\s+|$)/i, '').replace(/(?:^|\s+)(?:para|de|del|antes|hasta|el|la|a|en|con|y|por|como\s+l[ií]mite)$/i, '').trim()
  return capFirst(t)
}

// «con mi hábito de inglés», «con leer y correr»: solo si coincide con hábitos que ya existen.
function linkedIds(text, env) {
  const f = fold(text)
  const m = /\bcon\s+(?:(?:mis?|los?|el)\s+)?(?:habitos?\s+(?:de\s+)?)?/.exec(f)
  if (!m) return { ids: [], span: null }
  const d = deadline(text, env)
  const stop = [d && d.start > m.index ? d.start : text.length, f.indexOf(' para ', m.index) > 0 ? f.indexOf(' para ', m.index) : text.length].reduce((a, b) => Math.min(a, b))
  const pool = linkable(env.habits || [])
  const ids = text.slice(m.index + m[0].length, stop).split(/\s+y\s+|,/).map((q) => findMatches(pool, q)).filter((r) => r.clear).map((r) => r.candidates[0].id)
  return ids.length ? { ids: [...new Set(ids)].slice(0, MAX_LINKS), span: [m.index, stop] } : { ids: [], span: null }
}

const options = (env) => linkable(env.habits || []).slice(0, 20).map((h) => ({ id: h.id, name: h.name, label: h.name }))
const habitQuestion = (opts) => `¿Qué hábito la sostiene?\n${opts.map((o, i) => `${i + 1}. ${o.label}`).join('\n')}\nResponde con el número o el nombre; pueden ser varios, hasta ${MAX_LINKS}.`
export const goalPrompt = (p) => (p.need === 'habits' ? habitQuestion(p.options) : GOAL_LINES[p.need])
const ask = (p, need, more = {}) => { const q = { ...p, kind: 'goal', need, ...more }; return { ask: q, text: goalPrompt(q) } }

export function goalNext(p, env) {
  if (p.error) { const { error, ...rest } = p; return { ...ask({ ...rest, date: '' }, 'date'), text: `${error} ${GOAL_LINES.date}` } }
  if (!p.type) return ask(p, 'type')
  if (p.type === 'saving') {
    if (!p.amount) return ask(p, 'amount')
  } else {
    if (!options(env).length) return reply(GOAL_LINES.noHabits)
    if (!p.title) return ask(p, 'title')
    if (!p.ids.length) return ask(p, 'habits', { options: options(env) })
  }
  if (!p.date) return ask(p, 'date')
  if (p.date <= env.today) return { ...ask({ ...p, date: '' }, 'date'), text: GOAL_LINES.future }
  const input = p.type === 'saving' ? { type: 'saving', title: p.title || `Ahorrar ${formatMoney(p.amount, env.currency)}`, amount: p.amount / 100 } : { type: 'habits', title: p.title, habit_ids: p.ids }
  return tool('propose_goal', { ...input, deadline: p.date }, {}, GOAL_LINES.card)
}
export const handleGoal = (g, env) => (g.touch ? reply(GOAL_LINES.edit) : goalNext(g, env))

// Respuesta a lo que faltaba. null: el mensaje no lo completa.
export function fillGoal(p, body, c, env) {
  if (p.need === 'type') {
    const type = /\b(?:ahorr\w*|juntar|dinero|plata|monto)\b/.test(c) ? 'saving' : /\b(?:objetivos?|habitos?|lograr|algo)\b/.test(c) ? 'habits' : ''
    return type ? goalNext({ ...p, type }, env) : null
  }
  if (p.need === 'title') { const title = clean(body); return title ? goalNext({ ...p, title }, env) : null }
  if (p.need === 'habits') {
    const r = chooseOptions(p.options, body, c)
    if (r?.narrowed) return ask(p, 'habits', { options: r.narrowed })
    if (!r?.picked?.length) return null
    return r.picked.length > MAX_LINKS ? { ...ask(p, 'habits'), text: `Una meta admite hasta ${MAX_LINKS} hábitos. ${habitQuestion(p.options)}` } : goalNext({ ...p, ids: r.picked.map((o) => o.id) }, env)
  }
  const flat = digitize(body)
  const d = deadline(flat, env)
  if (p.need === 'amount') {
    const list = amountsIn(flat, env.today)
    return list.length === 1 ? goalNext({ ...p, amount: list[0].cents, date: p.date || d?.date || '' }, env) : null
  }
  return d ? goalNext({ ...p, date: d.date || '', ...(d.error ? { error: d.error } : {}) }, env) : null
}
