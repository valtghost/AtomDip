// Dipas y Metas (lógica pura): propose_goal prepara una tarjeta; al confirmar se crea con la misma acción que Hábitos › Metas (useGoals.create),
// con sus mismas reglas (goalError). Nada se guarda sin la tarjeta. Cumplirla, corregirla el día en que se creó, abandonarla o
// eliminarla: operating.js. Pasado ese día, nada la cambia (goals.js).
import { fromKey, isValidKey } from '../dates.js'
import { daysBetween } from '../badges.js'
import { formatMoney } from '../finance.js'
import { foreignIn } from '../fx.js'
import { goalError, linkable, MAX_TITLE, PENALTY, REWARD } from '../goals.js'
import { cleanTag } from '../tags.js'
import { findDate } from './local/dates.js'
import { findAmounts } from './local/purchase.js'
import { digitize } from './local/spend.js'
import { fold, MONTHS } from './local/text.js'
import { cleanText, toCents } from './schemas.js'
import { tr } from '../i18n.js'

const fail = (error) => ({ ok: false, error })

// Fechas que nombra un texto. -> [{ date, start, end }]
export function datesIn(text, today) {
  const out = []
  let rest = text
  for (let i = 0; i < 6; i++) {
    const d = findDate(rest, fromKey(today))
    if (!d) break
    if (d.date) out.push(d)
    rest = `${rest.slice(0, d.start)}${' '.repeat(d.end - d.start)}${rest.slice(d.end)}`
  }
  for (const m of text.matchAll(/\b\d{4}-\d{2}-\d{2}\b/g)) if (isValidKey(m[0])) out.push({ date: m[0], start: m.index, end: m.index + m[0].length })
  return out
}
// Montos del texto, sin confundirlos con el día o el año de sus fechas.
export function amountsIn(text, today) {
  const t = digitize(text)
  const spans = datesIn(t, today)
  return findAmounts(t, null).filter((a) => !spans.some((d) => a.start < d.end && a.end > d.start))
}

// Un plazo sin día exacto que sí dijo el usuario: «para marzo», «a fin de año», «a fin de mes». La tarjeta muestra el día elegido.
function looseDate(text, date, today) {
  // Un día exacto no cuenta como mes suelto: «15 de junio» no autoriza el 30.
  const f = datesIn(text, today).reduce((s, d) => s.slice(0, d.start) + ' '.repeat(d.end - d.start) + s.slice(d.end), fold(text))
  const near = daysBetween(today, date) <= 366
  if (near && Object.entries(MONTHS).some(([w, m]) => w.length > 3 && m === Number(date.slice(5, 7)) - 1 && new RegExp(`\\b${w}\\b`).test(f))) return true
  if (/\bfin(?:es|al(?:es)?)?\s+de(?:l)?\s+(?:este\s+)?ano\b/.test(f) && date === `${today.slice(0, 4)}-12-31`) return true
  return /\bfin(?:es|al(?:es)?)?\s+de(?:l)?\s+(?:este\s+)?mes\b/.test(f) && date.slice(0, 7) === today.slice(0, 7)
}

// Ni montos ni fechas que el usuario no haya dicho en sus últimos mensajes. '' = adelante.
export function goalGuard(name, input, { turnText = '', userText = '', today, finance }) {
  if (name !== 'propose_goal' && !(name === 'propose_goal_change' && input?.action === 'edit')) return ''
  const lines = [...new Set(`${userText}\n${turnText}`.split('\n').slice(-7))]
  if (name === 'propose_goal' ? input?.type === 'saving' : input.amount != null) {
    const code = foreignIn(/\d/.test(turnText) ? turnText : lines.slice(-3).join('\n'), finance.currency)
    if (code) return `Las metas de ahorro van en ${finance.currency} y ese monto está en ${code}: no lo conviertas, pregunta cuánto quiere ahorrar en ${finance.currency}.`
    const cents = Math.round(Number(input.amount) * 100)
    if (input.amount == null || !lines.some((l) => amountsIn(l, today).some((a) => a.cents === cents))) return 'El usuario no dijo ese monto: pregúntale cuánto quiere ahorrar, no lo supongas.'
  }
  const date = input?.deadline
  if (isValidKey(date) && !lines.some((l) => datesIn(l, today).some((d) => d.date === date) || looseDate(l, date, today))) return 'El usuario no dijo esa fecha límite: pregúntale para qué día, no la supongas (desde mañana no se puede cambiar).'
  return ''
}

const draftOf = (i) => (i.type === 'saving' ? { title: i.title, type: 'saving', targetDate: i.targetDate, amount: i.amount, tag: i.tag || '' } : { title: i.title, type: 'habits', targetDate: i.targetDate, habitIds: i.habits.map((h) => h.id) })

// -> { ok, value: elemento de la tarjeta } | { ok: false, error }
export function validateGoalInput(input, { goals, habits, today, finance }) {
  const title = cleanText(input?.title, MAX_TITLE)
  if (!title) return fail('Falta qué quiere lograr: pregúntaselo.')
  if (input.type !== 'saving' && input.type !== 'habits') return fail('type debe ser "saving" (ahorrar un monto) o "habits" (un objetivo sostenido por hábitos).')
  if (!input.deadline) return fail('Falta la fecha límite: pregúntale para qué día.')
  const item = { title, type: input.type, targetDate: input.deadline }
  if (item.type === 'saving') {
    const amount = toCents(input.amount)
    if (!amount) return fail('Falta un monto válido: pregúntale cuánto quiere ahorrar.')
    const tag = cleanTag(input.tag)
    Object.assign(item, { amount, currency: finance.currency, ...(tag ? { tag } : {}) })
  } else {
    const ids = [...new Set((Array.isArray(input.habit_ids) ? input.habit_ids : []).map(String))]
    if (!linkable(habits).length) return fail('Esta meta necesita al menos un hábito y aún no tiene ninguno: propón antes crear uno.')
    if (!ids.length) return fail('Falta qué hábito la sostiene: búscalo con find_items o pregúntaselo.')
    const list = ids.map((id) => linkable(habits).find((h) => h.id === id))
    if (list.some((h) => !h)) return fail('Uno de esos hábitos no existe o es un evento de un solo día: usa los ids de find_items.')
    item.habits = list.map(({ id, name }) => ({ id, name }))
  }
  const error = goalError(draftOf(item), goals, { habits, today })
  return error ? fail(error) : { ok: true, value: item }
}

export const buildGoalProposal = (item, key) => ({ kind: 'goal', items: [{ key, include: true, ...item }] })

// Lo que muestra la tarjeta con los datos de ahora. -> { days, rule, error }
export function goalCard(item, { goals, habits, today, finance }) {
  const error = item.type === 'saving' && item.currency !== finance.currency ? tr('Tu moneda principal cambió desde la propuesta: pídemela de nuevo.') : goalError(draftOf(item), goals, { habits, today })
  return { days: Math.max(0, daysBetween(today, item.targetDate)), error, rule: tr('Solo hoy se puede corregir (con Dipas) o eliminar; después ya no se puede cambiar ni posponer. A tiempo: +{reward} puntos. Si vence sin cumplirse: −{penalty} en la nota de ese mes.', { reward: REWARD, penalty: PENALTY }) }
}

// Al confirmar se vuelve a comprobar todo. -> el borrador para useGoals.create. Lanza Error legible.
export function goalOps(proposal, ctx) {
  const [item] = proposal.items
  const { error } = goalCard(item, ctx)
  if (error) throw new Error(error)
  return draftOf(item)
}

export const goalText = (i) => (i.type === 'saving' ? `ahorrar ${formatMoney(i.amount, i.currency)}${i.tag ? ` en «${i.tag}»` : ''}` : `hábitos: ${i.habits.map((h) => h.name).join(', ')}`)
