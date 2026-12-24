// Metas (lógica pura): algo concreto que cumplir antes de una fecha.
//
// FECHA INMUTABLE. El título, los puntos (1 a 10) y la fecha límite se fijan al crear. La fecha límite, la de creación
// y los puntos van DENTRO del id («meta.2027-03-31.2026-12-24.5.abc…») y al leer se sacan siempre de ahí: ninguna vía
// (interfaz, Dipas, respaldo, nube, unión) puede cambiarlos para la misma meta. Con otra fecha es otra meta.
//
// PUNTOS. Cumplirla en su fecha o antes suma sus puntos al marcador de metas. Tarde no suma, pero deja de restar.
// Los puntos ganados NO suben la nota del mes: una meta no tapa hábitos sin hacer (igual que en quit.js).
//
// PENALIZACIÓN MENSUAL. En cada ciclo (el mismo de Estadísticas) resta sus puntos de la nota si:
//   - terminó vencida y sin cumplir (en el ciclo en curso, si ya venció y sigue pendiente: cumplirla hoy lo quita), o
//   - se abandonó en ese ciclo, hubiera vencido o no.
// Se repite cada ciclo hasta que se cumple o se abandona. Entre todas restan como mucho 30 por ciclo. Sin nota de
// hábitos (nada programado) no hay de dónde restar: solo cuenta en el marcador. Los cierres guardados no cambian.
//
// SIN ATAJOS. Cumplir y abandonar solo se marca hoy, y solo se deshace ese mismo día. Eliminar una meta solo se puede
// el día en que se creó (un error al escribir); después, la salida es abandonarla, que penaliza una última vez.
import { addDays, fromKey, isValidKey, toKey } from './dates.js'
import { uid } from './habits.js'
import { mergeById } from './merge.js'
import { periodAt, periodOf, shiftMonth } from './periods.js'

export const MAX_POINTS = 10
export const GOALS_CAP = 30 // puntos por ciclo entre todas
export const MAX_OPEN = 30
export const MAX_TITLE = 120
const MAX_GOALS = 1000
const MAX_YEARS = 10
const ID = /^meta\.(\d{4}-\d{2}-\d{2})\.(\d{4}-\d{2}-\d{2})\.([1-9]|10)\.([\w-]{6,64})$/
const STATES = ['open', 'done', 'dropped']

export const defaultGoals = () => ({ items: [] })

const cleanTitle = (s) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, MAX_TITLE).trim() : '')

// Lo que dice el id, o null si no es de una meta válida.
export function fixedOf(id) {
  const m = typeof id === 'string' ? ID.exec(id) : null
  return m && isValidKey(m[1]) && isValidKey(m[2]) && m[1] > m[2] ? { targetDate: m[1], createdAt: m[2], points: Number(m[3]) } : null
}

// { id, title, points, targetDate, createdAt, state: 'open'|'done'|'dropped', on: día en que se marcó ('' si abierta), at }
function validateGoal(g) {
  const fixed = fixedOf(g?.id)
  const title = cleanTitle(g?.title)
  if (!fixed || !title) return null
  const marked = STATES.includes(g.state) && g.state !== 'open' && isValidKey(g.on) && g.on >= fixed.createdAt
  return { id: g.id, title, ...fixed, state: marked ? g.state : 'open', on: marked ? g.on : '', at: Number.isSafeInteger(g.at) && g.at > 0 ? g.at : 0 }
}

// Lanza Error si no es un objeto; lo que no valga se descarta.
export function validateGoals(raw) {
  if (raw === undefined || raw === null) return defaultGoals()
  if (typeof raw !== 'object' || Array.isArray(raw) || (raw.items != null && !Array.isArray(raw.items))) throw new Error('Las metas no tienen un formato válido.')
  const by = new Map()
  for (const x of raw.items || []) { const g = validateGoal(x); if (g && !by.has(g.id)) by.set(g.id, g) }
  return { items: [...by.values()].sort((a, b) => (a.id < b.id ? -1 : 1)).slice(-MAX_GOALS) } // por fecha límite
}

// ---------- Cambios ----------

const shift = (k, n) => toKey(addDays(fromKey(k), n))

// Motivo por el que no se puede crear, o ''.
export function goalError({ title, points, targetDate }, goals, today) {
  if (!cleanTitle(title)) return 'Escribe qué quieres lograr.'
  if (!Number.isInteger(points) || points < 1 || points > MAX_POINTS) return `Los puntos van de 1 a ${MAX_POINTS}.`
  if (!isValidKey(targetDate)) return 'Elige una fecha límite válida.'
  if (targetDate <= today) return 'La fecha límite debe ser desde mañana.'
  if (targetDate > `${Number(today.slice(0, 4)) + MAX_YEARS}-12-31`) return `La fecha límite no puede pasar de ${MAX_YEARS} años.`
  return goals.items.filter((g) => g.state === 'open').length >= MAX_OPEN ? `Ya tienes ${MAX_OPEN} metas abiertas. Cumple o cierra alguna antes.` : ''
}

export function createGoal(goals, { title, points, targetDate }, today, now = Date.now()) {
  const error = goalError({ title, points, targetDate }, goals, today)
  if (error) throw new Error(error)
  const id = `meta.${targetDate}.${today}.${points}.${uid().replace(/[^\w-]/g, '').slice(0, 64)}`
  return validateGoals({ items: [...goals.items, { id, title, state: 'open', at: now }] })
}

const patch = (goals, g, next, now) => ({ items: goals.items.map((x) => (x.id === g.id ? { ...x, ...next, at: Math.max(now, x.at + 1) } : x)) })
const find = (goals, id) => { const g = goals.items.find((x) => x.id === id); if (!g) throw new Error('Esa meta ya no existe.'); return g }

// state: 'done' (cumplida) | 'dropped' (abandonada). Siempre con fecha de hoy.
export function settleGoal(goals, id, state, today, now = Date.now()) {
  const g = find(goals, id)
  if (state !== 'done' && state !== 'dropped') throw new Error('Una meta se cumple o se abandona.')
  if (g.state !== 'open') throw new Error('Esa meta ya está cerrada.')
  if (today < g.createdAt) throw new Error('Revisa la fecha de tu dispositivo.')
  return patch(goals, g, { state, on: today }, now)
}
export const canReopen = (g, today) => g.state !== 'open' && g.on === today
export function reopenGoal(goals, id, today, now = Date.now()) {
  const g = find(goals, id)
  if (!canReopen(g, today)) throw new Error('Solo se deshace el mismo día en que se marcó.')
  return patch(goals, g, { state: 'open', on: '' }, now)
}
export const canRemove = (g, today) => g.createdAt === today
export function removeGoal(goals, id, today) {
  if (!canRemove(find(goals, id), today)) throw new Error('Una meta solo se elimina el día en que se creó. Desde el siguiente puedes abandonarla: resta sus puntos una última vez.')
  return { items: goals.items.filter((g) => g.id !== id) }
}

// ---------- Cálculo ----------

// Cómo queda una meta en un ciclo: 'met' (a tiempo) | 'late' (tarde) | 'overdue' (resta) | 'dropped' (resta) | null.
function outcome(g, { start, end }, today) {
  if (start > today) return null
  if (g.state !== 'open' && g.on < start) return null
  if (g.state !== 'open' && g.on <= end) return g.state === 'dropped' ? 'dropped' : g.on <= g.targetDate ? 'met' : 'late'
  return g.targetDate <= (end < today ? end : shift(today, -1)) ? 'overdue' : null
}
const isPenalty = (o) => o === 'overdue' || o === 'dropped'
export const goalsPenalty = (rows) => Math.min(GOALS_CAP, rows.reduce((a, r) => a + (isPenalty(r.state) ? r.points : 0), 0))

// Un ciclo -> { rows: [{ id, title, points, targetDate, state }] (las que pasaron algo, primero las que restan), penalty, earned }
export function goalStats(goals, period, today) {
  const rows = (goals?.items || []).map((g) => ({ id: g.id, title: g.title, points: g.points, targetDate: g.targetDate, state: outcome(g, period, today) })).filter((r) => r.state)
    .sort((a, b) => isPenalty(b.state) - isPenalty(a.state) || b.points - a.points || (a.id < b.id ? -1 : 1))
  return { rows, penalty: goalsPenalty(rows), earned: rows.reduce((a, r) => a + (r.state === 'met' ? r.points : 0), 0) }
}

// Marcador de todas las metas: { earned, lost, total }. lost: lo que restó cada ciclo desde que venció, hasta el de hoy.
export function goalScore(goals, stats, today) {
  let earned = 0
  let lost = 0
  const now = periodAt(today, stats).month
  for (const g of goals.items) {
    const last = g.state === 'open' ? now : periodAt(g.on, stats).month
    for (let m = periodAt(g.targetDate < (g.on || g.targetDate) ? g.targetDate : g.on || g.targetDate, stats).month; m <= last; m = shiftMonth(m, 1)) {
      const o = outcome(g, periodOf(m, stats), today)
      if (o === 'met') earned += g.points
      else if (isPenalty(o)) lost += g.points
    }
  }
  return { earned, lost, total: earned - lost }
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
