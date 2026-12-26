// Metas (lógica pura): algo concreto que cumplir antes de una fecha, sostenido por hábitos que ya existen o por un
// monto que ahorrar. Contrato completo: docs/contratos.md.
//
// FECHA INMUTABLE. La fecha límite y la de creación van DENTRO del id («meta.2027-03-31.2026-12-24.abc…») y al leer se
// sacan siempre de ahí: ninguna vía (interfaz, Dipas, respaldo, nube, unión) puede cambiarlas para la misma meta. Con
// otra fecha es otra meta. Desde el día siguiente a crearla, ninguna acción cambia el título, los vínculos ni el monto.
// EL MISMO DÍA en que se creó, editGoal corrige el título, el monto o la fecha: equivale a eliminarla y crearla de nuevo, que ese día ya se
// podía. Con otra fecha sale otra meta, con su propio id. Ese día aún no ha dado puntos ni insignias.
//
// CÓMO SE CUMPLE
//   'habits': la marca el usuario, solo con fecha de hoy. Lo que hicieron sus hábitos se muestra al lado (goalLinks.js).
//   'saving': se cumple sola el día en que lo registrado en Ahorro / Inversión desde que se creó (de su etiqueta, si
//             tiene) llega al monto. Nadie la marca a mano: la calcula resolveGoals con los datos de Finanzas.
//             Qué cuenta (countsFor): lo vinculado a una meta, solo para esa; lo no vinculado, para todas, como siempre; y lo
//             marcado como Inversión, solo para la que pide justo su etiqueta; lo del fondo de emergencia, solo para la meta del fondo.
//
// PUNTOS. A tiempo (el día límite incluido): +100 al perfil. Tarde: 0. No suben la nota del mes: una meta no tapa hábitos
// sin hacer. Sí suben el puntaje de constancia (constancy).
//
// PENALIZACIÓN. Vencida sin cumplir: −10 puntos porcentuales en la nota del ciclo que contiene su fecha límite, y solo en
// ese, aunque se cumpla después. Las de hábitos restan de la nota de Hábitos y las de ahorro, de la de Finanzas (así
// siempre hay de dónde restar y ninguna resta dos veces); 30 por nota y ciclo como mucho. Un cierre guardado no cambia.
//
// SIN ATAJOS. Abandonarla solo quita los avisos: el ciclo de su fecha límite resta igual. Eliminarla solo se puede el día
// en que se creó (un error al escribir). Marcar y deshacer, solo hoy.
import { addDays, fromKey, isValidKey, toKey } from './dates.js'
import { MAX_CENTS } from './fx.js'
import { uid } from './habits.js'
import { mergeById } from './merge.js'
import { isQuit } from './quit.js'
import { cleanTag, tagKey } from './tags.js'
import { tr } from './i18n.js'

export const REWARD = 100 // puntos de perfil por meta cumplida a tiempo
export const PENALTY = 10 // puntos porcentuales en el ciclo de la fecha límite
export const PENALTY_CAP = 30 // por ciclo, entre todas
export const MAX_LINKS = 5
export const MAX_OPEN = 30
export const TITLE_HINT = { get habits() { return tr('Ej. Terminar el curso de inglés') }, get saving() { return tr('Ej. Ahorro para tu fondo de emergencia') } } // según de qué depende
export const MAX_TITLE = 120
const MAX_GOALS = 1000
const MAX_YEARS = 10
const ID = /^meta\.(\d{4}-\d{2}-\d{2})\.(\d{4}-\d{2}-\d{2})\.(?:\d{1,2}\.)?([\w-]{6,64})$/
const STATES = ['open', 'done', 'dropped']

export const defaultGoals = () => ({ items: [] })

const oneLine = (s, max) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, max).trim() : '')
const isAmount = (n) => Number.isSafeInteger(n) && n > 0 && n <= MAX_CENTS

// Lo que dice el id, o null si no es de una meta válida.
export function fixedOf(id) {
  const m = typeof id === 'string' ? ID.exec(id) : null
  return m && isValidKey(m[1]) && isValidKey(m[2]) && m[1] > m[2] ? { targetDate: m[1], createdAt: m[2] } : null
}

function validateLinks(list) {
  const by = new Map()
  for (const l of Array.isArray(list) ? list : []) {
    const name = oneLine(l?.name, MAX_TITLE)
    if (typeof l?.id === 'string' && l.id && l.id.length <= 80 && name && !by.has(l.id)) by.set(l.id, { id: l.id, name })
  }
  return [...by.values()].slice(0, MAX_LINKS)
}

// { id, title, type: 'habits', links: [{ id, name }] } | { …, type: 'saving', saving: { amount (centavos, moneda base), tag? } }
// + { targetDate, createdAt, state: 'open'|'done'|'dropped', on: día en que se marcó ('' si abierta), at }
// Una meta de ahorro nunca se guarda como cumplida: eso lo dice resolveGoals.
function validateGoal(g) {
  const fixed = fixedOf(g?.id)
  const title = oneLine(g?.title, MAX_TITLE)
  if (!fixed || !title) return null
  const saving = g.type === 'saving'
  if (saving && !isAmount(g.saving?.amount)) return null
  const tag = saving ? cleanTag(g.saving.tag) : ''
  const marked = STATES.includes(g.state) && g.state !== 'open' && !(saving && g.state === 'done') && isValidKey(g.on) && g.on >= fixed.createdAt
  return {
    id: g.id, title, ...(saving ? { type: 'saving', saving: { amount: g.saving.amount, ...(tag ? { tag } : {}) } } : { type: 'habits', links: validateLinks(g.links) }),
    ...fixed, state: marked ? g.state : 'open', on: marked ? g.on : '', at: Number.isSafeInteger(g.at) && g.at > 0 ? g.at : 0,
  }
}

// Lanza Error si no es un objeto; lo que no valga se descarta.
export function validateGoals(raw) {
  if (raw === undefined || raw === null) return defaultGoals()
  if (typeof raw !== 'object' || Array.isArray(raw) || (raw.items != null && !Array.isArray(raw.items))) throw new Error(tr('Las metas no tienen un formato válido.'))
  const by = new Map()
  for (const x of raw.items || []) { const g = validateGoal(x); if (g && !by.has(g.id)) by.set(g.id, g) }
  return { items: [...by.values()].sort((a, b) => (a.id < b.id ? -1 : 1)).slice(-MAX_GOALS) } // por fecha límite
}

// ---------- Cambios ----------

const shift = (k, n) => toKey(addDays(fromKey(k), n))

// Lo que se puede vincular: hábitos y carpetas que se repiten y hábitos a dejar o moderar. Un evento de un día, no.
export const linkable = (habits) => habits.filter((h) => isQuit(h) || h.freq.type !== 'once')

// draft: { title, targetDate, type: 'habits', habitIds: [id] } | { title, targetDate, type: 'saving', amount, tag? }
// Motivo por el que no se puede crear, o ''.
export function goalError(draft, goals, { habits = [], today }) {
  const { title, targetDate, type, habitIds, amount } = draft
  if (!oneLine(title, MAX_TITLE)) return tr('Escribe qué quieres lograr.')
  if (type !== 'habits' && type !== 'saving') return tr('Elige si la meta depende de tus hábitos o de un ahorro.')
  if (type === 'habits') {
    const ids = new Set(Array.isArray(habitIds) ? habitIds : [])
    if (!ids.size) return tr('Elige al menos un hábito que sostenga esta meta.')
    if (ids.size > MAX_LINKS) return tr('Una meta admite hasta {maxLinks} hábitos.', { maxLinks: MAX_LINKS })
    const known = new Set(linkable(habits).map((h) => h.id))
    if ([...ids].some((id) => !known.has(id))) return tr('Uno de los hábitos elegidos ya no existe.')
  } else if (!isAmount(amount)) return tr('Escribe cuánto quieres ahorrar.')
  if (!isValidKey(targetDate)) return tr('Elige una fecha límite válida.')
  if (targetDate <= today) return tr('La fecha límite debe ser desde mañana.')
  if (targetDate > `${Number(today.slice(0, 4)) + MAX_YEARS}-12-31`) return tr('La fecha límite no puede pasar de {maxYears} años.', { maxYears: MAX_YEARS })
  return goals.items.filter((g) => g.state === 'open').length >= MAX_OPEN ? tr('Ya tienes {maxOpen} metas abiertas. Cumple o cierra alguna antes.', { maxOpen: MAX_OPEN }) : ''
}

export function createGoal(goals, draft, { habits = [], today, now = Date.now() }) {
  const error = goalError(draft, goals, { habits, today })
  if (error) throw new Error(error)
  const id = `meta.${draft.targetDate}.${today}.${uid().replace(/[^\w-]/g, '').slice(0, 64)}`
  const goal = draft.type === 'saving'
    ? { type: 'saving', saving: { amount: draft.amount, tag: draft.tag } }
    : { type: 'habits', links: [...new Set(draft.habitIds)].map((h) => ({ id: h, name: habits.find((x) => x.id === h).name })) }
  return validateGoals({ items: [...goals.items, { id, title: draft.title, ...goal, state: 'open', at: now }] })
}

const patch = (goals, g, next, now) => ({ items: goals.items.map((x) => (x.id === g.id ? { ...x, ...next, at: Math.max(now, x.at + 1) } : x)) })
const find = (goals, id) => { const g = goals.items.find((x) => x.id === id); if (!g) throw new Error(tr('Esa meta ya no existe.')); return g }

// state: 'done' (cumplida) | 'dropped' (abandonada). Siempre con fecha de hoy.
export function settleGoal(goals, id, state, today, now = Date.now()) {
  const g = find(goals, id)
  if (state !== 'done' && state !== 'dropped') throw new Error(tr('Una meta se cumple o se abandona.'))
  if (state === 'done' && g.type === 'saving') throw new Error(tr('Una meta de ahorro se cumple sola con lo que registras en Ahorro / Inversión.'))
  if (g.state !== 'open') throw new Error(tr('Esa meta ya está cerrada.'))
  if (today < g.createdAt) throw new Error(tr('Revisa la fecha de tu dispositivo.'))
  return patch(goals, g, { state, on: today }, now)
}
export const canReopen = (g, today) => g.state !== 'open' && g.on === today && !(g.type === 'saving' && g.state === 'done')
export function reopenGoal(goals, id, today, now = Date.now()) {
  const g = find(goals, id)
  if (!canReopen(g, today)) throw new Error(tr('Solo se deshace el mismo día en que se marcó.'))
  return patch(goals, g, { state: 'open', on: '' }, now)
}
export const canRemove = (g, today) => g.createdAt === today
export function removeGoal(goals, id, today) {
  if (!canRemove(find(goals, id), today)) throw new Error(tr('Una meta solo se elimina el día en que se creó. Desde el siguiente puedes abandonarla, pero su fecha límite cuenta igual.'))
  return { items: goals.items.filter((g) => g.id !== id) }
}

// Corregirla el día en que se creó. next: { title?, amount?, targetDate? }. Con otra fecha límite cambia de id, así que no puede tener nada vinculado.
export function editGoal(goals, id, next, { finance, today, now = Date.now() }) {
  const g = find(resolveGoals(goals, finance, today), id)
  if (!canRemove(g, today)) throw new Error(tr('Una meta solo se corrige el día en que se creó. Después no cambian su título, su monto ni su fecha límite: así no se rebaja para cumplirla ni se pospone para no fallar.'))
  if (g.state !== 'open') throw new Error(tr('Esa meta ya está cerrada.'))
  if (next.amount !== undefined && g.type !== 'saving') throw new Error(tr('Solo una meta de ahorro tiene monto.'))
  const draft = { title: next.title ?? g.title, targetDate: next.targetDate ?? g.targetDate, type: g.type, ...(g.type === 'saving' ? { amount: next.amount ?? g.saving.amount } : {}) }
  const others = { items: goals.items.filter((x) => x.id !== id) }
  const error = goalError(g.type === 'saving' ? draft : { ...draft, habitIds: ['h'] }, others, { habits: [{ id: 'h', freq: { type: 'daily' } }], today }) // sus hábitos no cambian
  if (error) throw new Error(error)
  const moved = draft.targetDate !== g.targetDate
  if (moved && (finance.pyramid?.goalId === id || finance.expenses.some((e) => e.goalId === id))) throw new Error(tr('Esta meta ya tiene ahorros vinculados: su fecha límite no se puede corregir.'))
  const fixed = { ...g, title: draft.title, ...(g.type === 'saving' ? { saving: { ...g.saving, amount: draft.amount } } : {}), at: Math.max(now, g.at + 1) }
  return validateGoals({ items: [...others.items, moved ? { ...fixed, id: `meta.${draft.targetDate}.${today}.${uid().replace(/[^\w-]/g, '').slice(0, 64)}` } : fixed] })
}

// ---------- Metas de ahorro ----------

// Lo apartado en Ahorro / Inversión: [{ date, tag, amount, subtype?, goalId?, fund?, investmentId? }]. Pagar una deuda no es ahorrar. Incluye lo que resume un año borrado (purge.js).
export function savingsOf(finance) {
  const past = []
  for (let m = finance.purged; m; m = m.prev) past.push(...(m.saved || []))
  return [...past, ...finance.expenses.filter((e) => e.block === 'savings' && !e.debtId)]
}

// ¿Este movimiento suma a esta meta? Un vínculo manda sobre la etiqueta: así un ahorro nunca cuenta en dos metas.
const countsFor = (g, key, fundGoal) => (e) => (e.fund ? fundGoal === g.id : e.goalId ? e.goalId === g.id : key ? tagKey(e.tag) === key : e.subtype !== 'investment')

// -> { saved, reached: 'YYYY-MM-DD' en que se llegó al monto o '' }
export function savingProgress(g, finance, today) {
  const key = tagKey(g.saving.tag)
  let saved = 0
  let reached = ''
  const mine = countsFor(g, key, finance.pyramid?.goalId)
  const list = savingsOf(finance).filter((e) => e.date >= g.createdAt && e.date <= today && mine(e)).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
  for (const e of list) {
    saved += e.amount
    if (!reached && saved >= g.saving.amount) reached = e.date
  }
  return { saved, reached }
}

// Las metas tal como están hoy: las de ahorro que ya llegaron salen como cumplidas ese día. NO se guarda (validateGoals lo
// descarta): si se corrige un movimiento, se corrige la meta. Todo lo de abajo espera metas ya resueltas.
export function resolveGoals(goals, finance, today) {
  if (!goals.items.some((g) => g.type === 'saving')) return goals
  return { items: goals.items.map((g) => {
    if (g.type !== 'saving' || g.state === 'dropped') return g
    const { reached } = savingProgress(g, finance, today)
    return { ...g, state: reached ? 'done' : 'open', on: reached }
  }) }
}

// Metas de ahorro ya cumplidas que dejarían de estarlo al guardar este gasto (un cambio de meta, de monto…): sus títulos.
export function goalsUndone(goals, finance, expense, today) {
  const saving = { items: goals.items.filter((g) => g.type === 'saving') }
  const after = resolveGoals(saving, { ...finance, expenses: [...finance.expenses.filter((x) => x.id !== expense.id), expense] }, today).items
  return resolveGoals(saving, finance, today).items.filter((g, i) => g.state === 'done' && after[i].state !== 'done').map((g) => g.title)
}

// ---------- Cálculo ----------

// Cómo acabó: 'met' (a tiempo) | 'overdue' (vencida y pendiente) | 'late' (cumplida tarde) | 'dropped' (abandonada y ya
// vencida) | null (sigue en plazo).
export function outcomeOf(g, today) {
  if (g.state === 'done' && g.on <= g.targetDate) return 'met'
  if (g.targetDate >= today) return null
  return g.state === 'done' ? 'late' : g.state === 'dropped' ? 'dropped' : 'overdue'
}
export const OUTCOMES = ['met', 'overdue', 'late', 'dropped']
export const isFail = (o) => o === 'overdue' || o === 'late' || o === 'dropped'
export const pointsOf = (o) => (o === 'met' ? REWARD : 0)
export const goalsPenalty = (rows) => Math.min(PENALTY_CAP, PENALTY * rows.filter((r) => isFail(r.state)).length)

// Un ciclo -> { rows: [{ id, title, targetDate, state, points }], penalty, earned }. Cada meta sale en un solo ciclo: el
// del día en que se cumplió a tiempo o, si falló, el de su fecha límite. Primero las que fallaron.
// type: 'habits' | 'saving' para la nota de Hábitos o de Finanzas; sin él, todas.
export function goalStats(goals, { start, end }, today, type = '') {
  const rows = (goals?.items || []).filter((g) => !type || g.type === type).map((g) => {
    const state = outcomeOf(g, today)
    const day = state === 'met' ? g.on : g.targetDate
    return state && day >= start && day <= end ? { id: g.id, title: g.title, targetDate: g.targetDate, state, points: pointsOf(state) } : null
  }).filter(Boolean).sort((a, b) => isFail(b.state) - isFail(a.state) || (a.id < b.id ? -1 : 1))
  return { rows, penalty: goalsPenalty(rows), earned: rows.reduce((a, r) => a + r.points, 0) }
}

// Lo que guarda un cierre: [{ title, state }], primero las que restan. Los puntos salen siempre del estado.
const MAX_ROWS = 30
export function validateRows(list) {
  return (Array.isArray(list) ? list : []).slice(0, MAX_ROWS).map((g) => {
    const title = oneLine(g?.title, MAX_TITLE)
    return title && OUTCOMES.includes(g.state) ? { title, state: g.state, points: pointsOf(g.state) } : null
  }).filter(Boolean)
}

// Marcador del perfil: { points, met, failed, open }
export function goalScore(goals, today) {
  const all = goals.items.map((g) => outcomeOf(g, today))
  const met = all.filter((o) => o === 'met').length
  return { points: met * REWARD, met, failed: all.filter(isFail).length, open: goals.items.filter((g) => g.state === 'open' && g.targetDate >= today).length }
}

// PUNTAJE DE CONSTANCIA (0 a 100): promedio de las notas de los últimos 6 meses cerrados (sin ninguno, la del ciclo en
// curso) + 5 por cada meta cumplida a tiempo en los últimos 12 meses, hasta +20. Las vencidas ya pesan en esas notas.
// Usa los cierres de Hábitos o, si no hay ninguno, los de Finanzas. pct: la nota en curso.
// -> { score, base, bonus, months } o null si aún no hay ninguna nota.
export const CONSTANCY = { months: 6, perGoal: 5, max: 20 }
export function constancy(stats, goals, today, pct = null) {
  const closings = Object.keys(stats.closings).length ? stats.closings : stats.financeClosings || {}
  const last = Object.keys(closings).sort().slice(-CONSTANCY.months).map((m) => closings[m].pct)
  const base = last.length ? Math.round(last.reduce((a, n) => a + n, 0) / last.length) : pct
  if (base == null) return null
  const from = shift(today, -365)
  const bonus = Math.min(CONSTANCY.max, CONSTANCY.perGoal * goals.items.filter((g) => outcomeOf(g, today) === 'met' && g.on >= from).length)
  return { score: Math.min(100, base + bonus), base, bonus, months: last.length }
}

// ---------- Unión ----------

// Las dos cerradas en días distintos: vale la primera (al acabar ese día ya era definitiva). Si no, la última acción.
function pick(x, y) {
  if (x.state !== 'open' && y.state !== 'open' && x.on !== y.on) return x.on < y.on ? x : y
  return x.at !== y.at ? (x.at > y.at ? x : y) : JSON.stringify(x) < JSON.stringify(y) ? x : y
}
export const goalStamp = (g) => g.at
const byId = (goals) => Object.fromEntries(goals.items.map((g) => [g.id, g]))
export const mergeGoals = (a, b, base) => validateGoals({ items: Object.values(mergeById(byId(a), byId(b), base, goalStamp, (x, y, id) => [[id, pick(x, y)]])) })
// Importar un respaldo o restaurar una copia nunca quita ni reabre metas: se unen con las de ahora.
export const importGoals = (current, incoming) => mergeGoals(current, incoming, {})
