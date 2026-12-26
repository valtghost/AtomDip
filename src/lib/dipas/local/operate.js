// Modo Local: inversiones, suscripciones y metas que ya existen («crea una inversión de 300 en Bitcoin», «pausa Netflix», «cumplí la meta X»).
// Solo interpreta y, si hay duda, pregunta; las reglas y la tarjeta son las de propose_investment, propose_subscription y propose_goal_change.
// Va por turnos sin memoria, salvo la elección de una lista: lo que falta se pide con un ejemplo completo.
import { fromKey } from '../../dates.js'
import { amountsIn } from '../goaling.js'
import { matchFixedExpenses } from '../spending.js'
import { digitize } from './spend.js'
import { findDate } from './dates.js'
import { chooseOptions, reply, tool } from './edit.js'
import { GOAL_LINES } from './goal.js'
import { fold, MONTHS } from './text.js'

const REVIEW = 'Revisa la tarjeta y confirma.'
const NEW = String.raw`\b(?:crea(?:me|r)?|registra(?:me|r)?|agrega(?:me|r)?|anade(?:me)?|anadir|anota(?:me|r)?|nueva)\s+(?:(?:una?|la|mi)\s+)?(?:nueva\s+)?`
const DROP = /\b(?:elimina(?:r|me)?|borra(?:r|me)?|quita(?:r|me)?)\b/
const EDIT = /\b(?:cambia(?:r|le)?|corrige|corregir|edita(?:r)?|actualiza(?:r)?|sube(?:le)?|baja(?:le)?)\b/
const RENAME = /\b(?:(?:para\s+)?que\s+se\s+llame|(?:cambia\S*|ponle)\s+(?:el\s+)?nombre\b.*?\s(?:a|por))\s+(.+)$/i
const PAUSE = /^\s*(?:por\s+favor\s+)?(?:pausa(?:r|me)?|suspende(?:r)?|congela(?:r)?|pon\s+en\s+pausa)\b/
const RESUME = /^\s*(?:por\s+favor\s+)?(?:reanuda(?:r)?|reactiva(?:r)?|activa(?:r)?|quita\s+la\s+pausa)\b/
const RECURRING = /\bsuscripcion(?:es)?\b|\b(?:gastos?|pagos?)\s+fijos?\b/
const GOAL = [
  ['complete', /\b(?:cumpli|logre|complete|completa(?:r)?|cumplir|marca(?:r)?)\b.*\bmetas?\b|\bmeta\b.*\b(?:cumplida|completada|lograda)\b/],
  ['reopen', /\breabr(?:e|ir|eme)\b.*\bmeta\b/], ['abandon', /\b(?:abandona(?:r)?|abandono|renuncio\s+a)\b.*\bmeta\b/], ['delete', /\b(?:elimina(?:r)?|borra(?:r)?|quita(?:r)?)\s+(?:la|mi|esa|esta)?\s*meta\b/],
]
const GOAL_EDIT = /\b(?:cambia(?:r|le)?|corrige|corregir|edita(?:r)?|ajusta(?:r|me)?|actualiza(?:r)?|modifica(?:r)?|sube(?:le)?|baja(?:le)?|pospon(?:er|me)?|aplaza(?:r)?|mueve|mover|renombra(?:r)?)\s+(?:\S+\s+){0,5}?metas?\b/
const GOAL_NAME = /\b(?:que\s+se\s+llame|(?:renombra\S*|nombre|t[ií]tulo)\b.*?\s(?:a|por))\s+(.+)$/i
const KIND = [
  ['crypto', /\b(?:bitcoin|btc|ethereum|eter|eth|solana|cripto\w*|usdt)\b/], ['gold', /\b(?:oro|plata|platino|metales?)\b/],
  ['equity', /\b(?:accion(?:es)?|etf|voo|spy|qqq|bolsa|fondo\s+indexado)\b/],
]
const SYMBOL = [['BTC', /\b(?:bitcoin|btc)\b/], ['ETH', /\b(?:ethereum|eth)\b/], ['VOO', /\bvoo\b/]]
export const OPERATE_LINES = {
  newInvestment: '¿En qué y cuánto invertiste? Dímelo completo, p. ej. «crea una inversión de 300 en Bitcoin».',
  newSub: '¿Cuánto es y qué día se cobra? Dímelo completo, p. ej. «registra la suscripción a Netflix de 45 el día 10».',
  editInvestment: '¿Qué cambio? P. ej. «cambia la inversión Oro a 500» o «… que se llame Oro 2».',
  editSub: '¿Qué cambio? P. ej. «cambia la suscripción Netflix a 50» o «… al día 12».',
  editGoal: '¿Qué cambio? P. ej. «cambia la meta Viaje a 800», «… que se llame Viaje a Cusco» o «… para el 30 de junio».',
  month: '¿En qué mes se cobra cada año? P. ej. «… de 120 al año, el 5 de marzo».',
  none: { invest: 'No tienes inversiones registradas.', sub: 'No tienes suscripciones ni pagos fijos registrados.', goal: 'No tienes metas a las que aplicarle eso hoy.' },
}

const name = (s) => s.replace(/\b(?:soles|dolares|dólares|euros|usd|pen)\b/gi, ' ').replace(/\s+/g, ' ').replace(/^[\s,.:;«"'-]+|[\s,.:;»"'-]+$/g, '').replace(/^(?:(?:llamad[ao]|en|a|al|de|del|por|con)\s+)+/i, '').replace(/(?:\s+(?:de|por|en|a|al|el|los|cada|con|y))+$/i, '').trim()
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1)
const codeOf = (f) => (/\bdolares?\b|\busd\b/.test(f) ? { currency: 'USD' } : /\beuros?\b|\beur\b/.test(f) ? { currency: 'EUR' } : {})

// Día de cobro, mes si es anual y el texto sin ellos (para no leer «10» como monto).
function charge(text) {
  let rest = text
  const cut = (re) => { const m = re.exec(fold(rest)); if (m) rest = rest.slice(0, m.index) + ' '.repeat(m[0].length) + rest.slice(m.index + m[0].length); return m }
  const names = Object.keys(MONTHS).filter((w) => w.length > 3).join('|')
  const dated = cut(new RegExp(String.raw`\b(?:el|al|cada)\s+(?:dia\s+)?(\d{1,2})\s+de\s+(${names})\b`))
  const yearly = !!cut(/\b(?:anual(?:es|mente)?|cada\s+ano|al\s+ano|por\s+ano)\b/)
  cut(/\b(?:mensual(?:es|mente)?|cada\s+mes|al\s+mes|por\s+mes|todos\s+los\s+meses)\b/)
  const day = dated || cut(/\b(?:(?:el|al|los|cada)\s+)?dias?\s+(\d{1,2})\b/) || cut(/\b(?:el|al|los)\s+(\d{1,2})\b(?!\s*(?:soles|dolares|euros|[.,]\d))/)
  const month = dated ? MONTHS[dated[2]] + 1 : 0
  return { day: day ? Number(day[1]) : null, yearly: yearly || !!dated, month, rest }
}

// Elige el elemento: uno claro -> la herramienta; varios -> lista numerada.
function choose(call, items, text, none) {
  if (!items.length) return reply(none)
  const hits = matchFixedExpenses(text, items)
  const list = (hits.length ? hits : items).slice(0, 10)
  if (list.length === 1) return run(call, list[0])
  return { ask: { kind: 'operate', need: 'choice', options: list.map(({ id, name }) => ({ id, name })), call }, text: `¿Cuál?\n${list.map((x, i) => `${i + 1}. ${x.name}`).join('\n')}\nResponde con el número o el nombre.` }
}
const run = (call, x) => tool(call.name, { ...call.input, target: x.id }, { picked: x.id }, REVIEW)
export function fillOperate(p, body, c) {
  const one = chooseOptions(p.options, body, c)?.picked
  return one?.length === 1 ? run(p.call, one[0]) : null
}
export const operatePrompt = (p) => `¿Cuál? ${p.options.map((o, i) => `${i + 1}. ${o.name}`).join(' · ')}`

// Corregir una meta: título, monto (de ahorro) o fecha límite. El nombre de la meta se aparta antes: puede llevar cifras o una fecha.
function editGoalText(text, env) {
  const goals = (env.goals || []).filter((g) => g.can.includes('edit'))
  if (!goals.length) return reply(OPERATE_LINES.none.goal)
  if (!goals.some((g) => g.can.includes('delete'))) return reply(GOAL_LINES.edit) // ninguna es de hoy
  const known = goals.filter((g) => fold(text).includes(fold(g.name))).sort((a, b) => b.name.length - a.name.length)[0]
  const at = known ? fold(text).indexOf(fold(known.name)) : -1
  const rest = known ? `${text.slice(0, at)} ${text.slice(at + known.name.length)}` : text
  const title = GOAL_NAME.exec(rest)
  const flat = digitize(title ? '' : rest)
  const d = findDate(flat, fromKey(env.today))
  if (d?.error) return reply(`${d.error} ¿Para qué día es la fecha límite?`)
  const amount = amountsIn(flat, env.today).at(-1)
  const label = title ? cap(name(title[1])) : ''
  if (!label && !amount && !d?.date) return reply(OPERATE_LINES.editGoal)
  const input = { action: 'edit', ...(label ? { new_title: label } : {}), ...(amount ? { amount: amount.cents / 100 } : {}), ...(d?.date ? { deadline: d.date } : {}) }
  return choose({ name: 'propose_goal_change', input }, known ? goals.filter((g) => fold(g.name).includes(fold(known.name))) : goals, known ? known.name : title ? text.slice(0, title.index) : text, OPERATE_LINES.none.goal)
}

// -> null si no iba de esto
export function handleOperate(text, env) {
  const f = fold(text)
  if (/[?¿]/.test(text) || /^\s*no\b/.test(f)) return null
  const today = env.today
  for (const [action, re] of GOAL) if (re.test(f) && !/\b(?:nueva\s+meta|una\s+meta)\b/.test(f)) return choose({ name: 'propose_goal_change', input: { action } }, (env.goals || []).filter((g) => g.can.includes(action)), text, OPERATE_LINES.none.goal)

  if (GOAL_EDIT.test(f)) return editGoalText(text, env)

  if (/\binversion\b/.test(f)) {
    const created = new RegExp(`${NEW}inversion\\b`).exec(f)
    if (created && !/\bme\s+(?:genero|dio|pago|devolvio)\b/.test(f)) {
      const src = digitize(text.slice(created.index + created[0].length))
      const d = findDate(src, fromKey(today))
      const bare = d ? src.slice(0, d.start) + ' '.repeat(d.end - d.start) + src.slice(d.end) : src
      const [amount] = amountsIn(bare, today)
      const label = amount && name(`${bare.slice(0, amount.start)} ${bare.slice(amount.end)}`)
      if (!amount || !label) return reply(OPERATE_LINES.newInvestment)
      const symbol = SYMBOL.find(([, re]) => re.test(fold(label)))?.[0]
      return tool('propose_investment', { action: 'create', name: cap(label), asset_type: KIND.find(([, re]) => re.test(fold(label)))?.[0] || 'custom', ...(symbol ? { symbol } : {}), amount: amount.cents / 100, ...codeOf(fold(src)), ...(d?.date ? { date: d.date } : {}) }, {}, REVIEW)
    }
    if (DROP.test(f)) return choose({ name: 'propose_investment', input: { action: 'delete' } }, env.allInvestments || env.investments || [], text, OPERATE_LINES.none.invest)
    if (EDIT.test(f)) {
      const title = RENAME.exec(text)
      const amount = title ? null : amountsIn(digitize(text), today).at(-1)
      if (!title && !amount) return reply(OPERATE_LINES.editInvestment)
      return choose({ name: 'propose_investment', input: { action: 'edit', ...(title ? { new_name: cap(name(title[1])) } : { amount: amount.cents / 100 }) } }, env.investments || [], title ? text.slice(0, title.index) : text, OPERATE_LINES.none.invest)
    }
    return null
  }

  const rules = env.fixedExpenses || []
  const made = new RegExp(`${NEW}suscripcion\\b`).exec(f) || /\bme\s+suscribi\s+(?=a\b|al\b)/.exec(f)
  if (made) {
    const { day, yearly, month, rest } = charge(digitize(text.slice(made.index + made[0].length)))
    const [amount] = amountsIn(rest, today)
    const label = amount ? name(`${rest.slice(0, amount.start)} ${rest.slice(amount.end)}`) : ''
    if (!amount || !label || !day) return reply(OPERATE_LINES.newSub)
    if (yearly && !month) return reply(OPERATE_LINES.month)
    return tool('propose_subscription', { action: 'create', name: cap(label), amount: amount.cents / 100, ...codeOf(f), day, cycle: yearly ? 'yearly' : 'monthly', ...(yearly ? { month } : {}) }, {}, REVIEW)
  }
  const about = RECURRING.test(f)
  const switching = PAUSE.test(f) ? 'pause' : RESUME.test(f) ? 'resume' : ''
  if (switching && (about || matchFixedExpenses(text, rules).length)) {
    const list = rules.filter((r) => r.active === (switching === 'pause'))
    return choose({ name: 'propose_subscription', input: { action: switching } }, list, text, rules.length ? switching === 'pause' ? 'Ya están todos en pausa.' : 'No tienes ninguno en pausa.' : OPERATE_LINES.none.sub)
  }
  if (about && EDIT.test(f)) {
    const title = RENAME.exec(text)
    const { day, rest } = charge(digitize(title ? '' : text))
    const amount = amountsIn(rest, today).at(-1)
    if (!title && !amount && !day) return reply(OPERATE_LINES.editSub)
    return choose({ name: 'propose_subscription', input: { action: 'edit', ...(title ? { new_name: cap(name(title[1])) } : {}), ...(amount ? { amount: amount.cents / 100 } : {}), ...(day ? { day } : {}) } }, rules, title ? text.slice(0, title.index) : text, OPERATE_LINES.none.sub)
  }
  return null
}
