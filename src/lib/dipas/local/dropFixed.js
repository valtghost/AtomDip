// Modo Local: eliminar un gasto fijo («me salí del gym, elimina ese gasto fijo», «cancelé Netflix»).
// Solo interpreta y, si hay duda, pregunta cuál; borrar pasa siempre por la tarjeta de
// propose_delete_fixed_expense. parseDropFixed sirve también de salvaguarda frente a los modelos.
//
// parseDropFixed(text, today) -> null | { mass, explicit, order }
//   explicit: dijo «gasto fijo». Si no, solo cuenta cuando coincide con uno que existe.
import { findDate } from './dates.js'
import { chooseOptions, reply, tool } from './edit.js'
import { incomeAmounts } from './income.js'
import { findMatches, itemLabel } from './match.js'
import { displayQuery, genericOnly, parseDelete } from './delete.js'
import { fixedLabel, matchFixedExpenses } from '../spending.js'
import { collapse, fold } from './text.js'

const FIXED = /\bgastos?\s+(?:fijos?|mensual(?:es)?|recurrentes?)\b/
const ORDER = /\b(?:elimin|borr|quit|suprim|remuev)[a-z]*\b|\b(?:cancela|saca|da\s+de\s+baja)(?:me|lo|la|r)?\b/
const LEFT = /\bme\s+(?:sali|retire|di\s+de\s+baja|desafilie|desuscribi)\s+del?\b|\b(?:cancele|di\s+de\s+baja|deje|dejamos)\s+(?:el|la|los|las|mi|a|de|[a-z]+)\b|\bya\s+no\s+(?:voy\s+al?|pago|pagare|uso|tengo|estoy\s+en|quiero\s+pagar)\b/
const NOT_MINE = /\b(?:ingresos?|sueldo|salario|habitos?|eventos?|categorias?|movimientos?|conversacion|chat|temporizador|carpetas?|subtareas?|recordatorios?)\b/
const MASS = /\b(?:todos?|todas?)\b(?!\s+los\s+meses)|\b(?:elimin|borr|quit)[a-z]*\s+(?:mis|los)\s+gastos\s+fijos\s*[.!]*$/

export function parseDropFixed(rawText, today) {
  const text = String(rawText || '').normalize('NFC').trim()
  const f = fold(text)
  if (/\bno\s+(?:borres|elimines|quites|canceles)\b/.test(f) || /\bgastos?\s+fijos?\b.*\b(?:paus|activ|cambi)\w*/.test(f)) return null
  const explicit = FIXED.test(f)
  const order = ORDER.test(f)
  if (!order && !LEFT.test(f)) return null
  if (NOT_MINE.test(f) && !explicit) return null
  // «Borra el gasto de 50 de ayer» habla de un movimiento; «quita el gym del lunes», de la agenda.
  if (!explicit && (findDate(text, today) || incomeAmounts(text, null).length)) return null
  return { mass: MASS.test(f) && explicit, explicit, order }
}

const which = (options) => `¿Cuál elimino?\n${options.map((o, i) => `${i + 1}. ${o.label}`).join('\n')}\nResponde con el número o el nombre.`
const ask = (options, pre = '', all = true) => ({ ask: { kind: 'dropFixed', need: 'choice', options, all }, text: `${pre}${which(options)}` })
const optionOf = (env) => (r) => ({ id: r.id, name: r.name, label: fixedLabel(r, env.currency || 'MXN') })
const propose = (ids) => tool('propose_delete_fixed_expense', { ids }, {}, ids.length === 1 ? 'Revisa la tarjeta y confirma para eliminar el gasto fijo.' : `Revisa los ${ids.length} gastos fijos y confirma para eliminarlos.`)

// Último gasto fijo del que se habló, para «elimina ese gasto fijo».
function lastFixed(recent, rules, categories) {
  for (const m of (recent || []).slice(-8).reverse()) {
    if (m.role !== 'user' && m.role !== 'assistant') continue
    const hits = matchFixedExpenses(m.text || '', rules, [])
    if (hits.length) return hits
  }
  return []
}

// null: no iba de un gasto fijo (lo atiende el resto del diálogo).
export function handleDropFixed(d, text, env, today) {
  const rules = env.fixedExpenses || []
  if (!rules.length) return d.explicit ? reply('No tienes gastos fijos registrados.') : null
  const opt = optionOf(env)
  if (d.mass) return ask(rules.slice(0, 10).map(opt), 'No borro todos de golpe. ', false)
  let hits = matchFixedExpenses(text, rules, d.explicit ? env.categories : [])
  // «Elimina gym»: si también hay un hábito con ese nombre, hay que preguntar.
  if (!d.explicit && !/\bgastos?\b/.test(fold(text)) && d.order) {
    const del = parseDelete(text, today)
    const habits = hits.length && del?.query && !genericOnly(del.query) ? findMatches(env.habits || [], del.query).candidates : []
    if (habits.length) return ask([...hits.map((r) => ({ ...opt(r), label: `Gasto fijo: ${opt(r).label}` })), ...habits.map((h) => ({ habit: true, id: h.id, name: h.name, label: itemLabel(h) }))], 'Tienes más de una cosa con ese nombre. ')
  }
  if (hits.length === 1) return propose([hits[0].id])
  if (hits.length) return ask(hits.slice(0, 10).map(opt), 'Hay varios gastos fijos que coinciden. ')
  if (!d.explicit) return null
  const named = collapse(fold(parseDelete(text, today)?.query || '').replace(/\b(?:ese|esa|este|esta|mi|el|un|gastos?|fijos?|mensual|del?|la|que|ya|no|pago|uso|porque)\b/g, ' '))
  if (!named) hits = lastFixed(env.recent, rules)
  if (hits.length === 1) return propose([hits[0].id])
  return ask((hits.length ? hits : rules).slice(0, 10).map(opt), named ? `No encuentro el gasto fijo «${displayQuery(named)}». ` : '')
}

export function fillDropFixed(p, body, c, env, deleteHabits) {
  const alive = p.options.filter((o) => (o.habit ? env.habits : env.fixedExpenses || []).some((x) => x.id === o.id))
  if (!alive.length || /[?¿\n]/.test(body)) return null
  const byName = matchFixedExpenses(body, alive)
  const r = chooseOptions(alive, body, c) || (byName.length === 1 ? { picked: byName } : null)
  if (r?.narrowed) return ask(r.narrowed, 'Aún hay varios. ', p.all)
  if (!r?.picked?.length) return null
  if (!p.all && r.picked.length > 1 && r.picked.length === alive.length) return ask(alive, 'No borro todos de golpe. ', false)
  if (r.picked.some((o) => o.habit)) return r.picked.some((o) => !o.habit) ? ask(alive, 'Uno a la vez. ') : deleteHabits(r.picked.map((o) => o.id))
  return propose(r.picked.map((o) => o.id))
}

export const dropFixedPrompt = (p) => which(p.options)
