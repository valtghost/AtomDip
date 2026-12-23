// Estadísticas mensuales (lógica pura, sin React ni localStorage).
//
// PERIODO. 'YYYY-MM' es siempre el periodo que TERMINA en el día de cierre de ese mes; empieza el día
// siguiente al final del anterior. Con «último día», es el mes natural. Lo ya cerrado conserva sus fechas,
// y el periodo de al lado se ajusta a ellas: cambiar el día de cierre no deja huecos ni días repetidos.
//
// CUMPLIMIENTO. Cada actividad programada un día es un elemento: hábito, evento de un día o carpeta. Una
// carpeta cuenta como uno y está cumplida cuando lo están todas sus subtareas, igual que en Hoy.
//  - Cuentan los días ya transcurridos. Hoy solo suma lo hecho: lo pendiente no resta hasta que acabe el día.
//  - Nada cuenta antes de crearse. Si no se sabe cuándo se creó (datos antiguos), desde la primera marca
//    de todo el historial.
//  - Sin nada programado no hay nota (null), que no es 0 %.
//  - Cada día pasado cuenta con los hábitos como eran entonces (`archive`, ver timeline.js): editar o
//    eliminar uno solo cambia de hoy en adelante.
//
// RACHA. Días con todo lo programado cumplido. Los días sin nada programado ni suman ni rompen; hoy, si
// falta algo, tampoco rompe. La máxima se guarda, sin contar hoy, que aún se puede desmarcar.
//
// CIERRE. Se puede cerrar un periodo cuando ya terminó (desde el día siguiente al de cierre). El cierre es
// una copia: no cambia salvo que se recalcule a propósito, y entonces queda anotado.
import { addDays, fromKey, isValidKey, toKey, weekdayIndex } from './dates.js'
import { fallsOn } from './habits.js'
import { isFolder, kindOf } from './folders.js'
import { startOf } from './timeline.js'

export const LAST = 'last' // último día del mes
export const MAX_CLOSINGS = 120
export const MAX_ITEMS = 30 // actividades guardadas por cierre
const PENDING_MONTHS = 12 // hasta cuántos periodos atrás se ofrece cerrar
const MAX_DAYS = 3660 // la racha mira como mucho 10 años
const UNKNOWN = '2000-01-01' // createdAt que useStore pone cuando falta

export const RANGES = [
  { id: 'low', min: 0, max: 59, phrase: 'Deuda abierta con tu palabra.' },
  { id: 'mid', min: 60, max: 84, phrase: 'Buen pulso, pero aún dejas margen al azar.' },
  { id: 'high', min: 85, max: 100, phrase: 'Estándar sostenido; ahora toca defenderlo.' },
]
// Siempre sobre el entero que se muestra: 59,5 % se ve como 60 y está en el rango de 60.
export const rangeOf = (pct) => (pct == null ? null : RANGES.find((r) => pct <= r.max))
// 100 solo si está todo.
export const pctOf = (done, total) => (!total ? null : done === total ? 100 : Math.min(99, Math.round((done / total) * 100)))

// ---------- Periodos ----------

export const isMonth = (m) => typeof m === 'string' && /^\d{4}-(?:0[1-9]|1[0-2])$/.test(m)
export const isClosingDay = (d) => d === LAST || (Number.isInteger(d) && d >= 1 && d <= 28)
export const closingDayText = (d) => (d === LAST ? 'último día del mes' : `día ${d}`)
export const monthName = (m) => fromKey(`${m}-01`).toLocaleDateString('es', { month: 'long', year: 'numeric' })
export const dayText = (k) => fromKey(k).toLocaleDateString('es', { day: 'numeric', month: 'long' })

export const shiftMonth = (m, n) => { const d = fromKey(`${m}-01`); return toKey(new Date(d.getFullYear(), d.getMonth() + n, 1)).slice(0, 7) }
const shiftDay = (k, n) => toKey(addDays(fromKey(k), n))
const cutOf = (m, day) => (day === LAST ? shiftDay(`${shiftMonth(m, 1)}-01`, -1) : `${m}-${String(day).padStart(2, '0')}`)

function endOf(m, { closingDay, closings }) {
  if (closings[m]) return closings[m].end
  const next = closings[shiftMonth(m, 1)]
  return next ? shiftDay(next.start, -1) : cutOf(m, closingDay)
}
export const periodOf = (m, stats) => ({ month: m, start: stats.closings[m]?.start ?? shiftDay(endOf(shiftMonth(m, -1), stats), 1), end: endOf(m, stats) })
export function periodAt(day, stats) {
  const m = day.slice(0, 7)
  return periodOf(day > endOf(m, stats) ? shiftMonth(m, 1) : m, stats)
}

// ---------- Cálculo ----------

// Desde qué día cuenta cada versión de cada actividad ('' = no cuenta) y hasta cuál (`to`, si ya cambió).
function tracked(habits, completions, archive) {
  let first = ''
  for (const [k, list] of Object.entries(completions)) if (list.length && (!first || k < first)) first = k
  return [...habits, ...archive].map((h) => {
    const start = startOf(h)
    const known = start > UNKNOWN
    if (h.freq.type === 'once') return { h, to: h.to, from: known && h.freq.date < start ? '' : h.freq.date }
    return { h, to: h.to, from: known ? start : first }
  }).filter((x) => x.from)
}

// Recorre [start, end] con lo programado cada día. fn(día, [hábito], hecho(id))
function eachDay(list, completions, start, end, fn) {
  const min = list.reduce((a, x) => (a && a < x.from ? a : x.from), '')
  if (!min) return
  for (let d = fromKey(start > min ? start : min), k = toKey(d); k <= end; d = addDays(d, 1), k = toKey(d)) {
    const wd = weekdayIndex(d)
    const due = list.filter((x) => k >= x.from && (!x.to || k <= x.to) && fallsOn(x.h.freq, k, wd)).map((x) => x.h)
    if (!due.length) continue
    const marks = new Set(completions[k] || [])
    fn(k, due, (id) => marks.has(id))
  }
}

const byWeakest = (a, b) => a.pct - b.pct || b.total - a.total || (a.name < b.name ? -1 : 1)

// -> { pct|null, done, total, items: [{ id, name, kind, done, total, pct, partial }], events: { done, total } }
// items: hábitos y carpetas que se repiten, los más flojos primero. partial: días con la carpeta a medias.
// gone: ya no está en la lista. El nombre es el actual o, si se eliminó, el último que tuvo.
export function periodStats(habits, completions, { start, end }, today, archive = []) {
  const by = new Map()
  const now = new Map(habits.map((h) => [h.id, h]))
  const events = { done: 0, total: 0 }
  let done = 0
  let total = 0
  eachDay(tracked(habits, completions, archive), completions, start, end < today ? end : today, (k, due, has) => {
    for (const h of due) {
      const ok = has(h.id)
      if (!ok && k === today) continue
      total++
      if (ok) done++
      let row = events
      if (h.freq.type !== 'once') {
        row = by.get(h.id) || { id: h.id, done: 0, total: 0, partial: 0, ...(now.has(h.id) ? {} : { gone: true }) }
        row.name = (now.get(h.id) || h).name
        row.kind = kindOf(h)
        by.set(h.id, row)
        if (!ok && isFolder(h) && h.items.some((i) => has(i.id))) row.partial++
      }
      row.total++
      if (ok) row.done++
    }
  })
  return { pct: pctOf(done, total), done, total, items: [...by.values()].map((i) => ({ ...i, pct: pctOf(i.done, i.total) })).sort(byWeakest), events }
}

// Racha hasta el día `to`. settled: la máxima sin contar hoy.
export function streaks(habits, completions, to, today, archive = []) {
  let current = 0
  let best = 0
  let settled = 0
  eachDay(tracked(habits, completions, archive), completions, shiftDay(to, -MAX_DAYS), to, (k, due, has) => {
    const all = due.every((h) => has(h.id))
    if (all) current++
    else if (k !== today) current = 0
    best = Math.max(best, current)
    if (k !== today) settled = best
  })
  return { current, best, settled }
}

// Todo lo que muestran Estadísticas y Dipas.
// due: el último periodo terminado, si falta cerrarlo. pending: ese y los anteriores sin cerrar.
export function monthStats(habits, completions, stats, today, archive = []) {
  const period = periodAt(today, stats)
  const s = streaks(habits, completions, today, today, archive)
  const pending = []
  for (let i = 1; i <= PENDING_MONTHS; i++) {
    const p = periodOf(shiftMonth(period.month, -i), stats)
    if (stats.closings[p.month]) continue
    const { pct } = periodStats(habits, completions, p, today, archive)
    if (pct != null) pending.push({ ...p, pct })
  }
  const last = Object.keys(stats.closings).sort().at(-1)
  return {
    today, period, ...periodStats(habits, completions, period, today, archive),
    streak: s.current, best: Math.max(s.best, stats.best), settled: s.settled,
    pending, due: pending[0]?.month === shiftMonth(period.month, -1) ? pending[0] : null,
    last: last ? stats.closings[last] : null, closingDay: stats.closingDay,
  }
}

// ---------- Cambios ----------

// Cierra un mes, o lo recalcula si ya lo estaba y force es true. -> stats nuevo, o lanza Error legible.
export function closeMonth(stats, { habits, completions, today, archive = [] }, month, { force = false, now = Date.now() } = {}) {
  if (!isMonth(month)) throw new Error('Ese mes no es válido.')
  const old = stats.closings[month]
  const p = periodOf(month, stats)
  if (old && !force) throw new Error(`${cap(monthName(month))} ya está cerrado con ${old.pct} %.`)
  if (p.end >= today) throw new Error(`El periodo de ${monthName(month)} termina el ${dayText(p.end)}: se puede cerrar desde el ${dayText(shiftDay(p.end, 1))}.`)
  const s = periodStats(habits, completions, p, today, archive)
  if (s.pct == null) throw new Error(`No hubo nada programado en ${monthName(month)}: ${old ? 'se conserva el cierre que tenías' : 'queda sin nota'}.`)
  const run = streaks(habits, completions, p.end, today, archive)
  const closing = {
    month, start: p.start, end: p.end, pct: s.pct, range: rangeOf(s.pct).id, done: s.done, total: s.total, streak: run.current, best: run.best,
    items: s.items.slice(0, MAX_ITEMS).map(({ name, kind, done, total }) => ({ name, kind, done, total })), events: s.events,
    closedAt: old?.closedAt ?? now, ...(old ? { recalculatedAt: now, was: old.was ?? old.pct } : {}),
  }
  return validateStats({ ...stats, best: Math.max(stats.best, run.best), closings: { ...stats.closings, [month]: closing } })
}

export function setClosingDay(stats, day, now = Date.now()) {
  if (!isClosingDay(day)) throw new Error('El día de cierre va del 1 al 28, o el último día del mes.')
  return day === stats.closingDay ? stats : { ...stats, closingDay: day, closingDayAt: now }
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1)

// ---------- Validación y unión ----------

export const defaultStats = () => ({ closingDay: LAST, closingDayAt: 0, best: 0, closings: {} })

const count = (n, max = 1e6) => (Number.isInteger(n) && n >= 0 && n <= max ? n : null)
const time = (n) => (Number.isSafeInteger(n) && n > 0 ? n : 0)
const tally = (x) => { const total = count(x?.total); const done = count(x?.done); return total == null || done == null || done > total ? null : { done, total } }

// El porcentaje y el rango salen siempre de lo cumplido y lo programado: no pueden contradecirse.
function validateClosing(month, c) {
  const t = tally(c)
  if (!isMonth(month) || !t?.total || !isValidKey(c.start) || !isValidKey(c.end) || c.end.slice(0, 7) !== month) return null
  if (c.start > `${month}-01` || c.start <= `${shiftMonth(month, -1)}-01`) return null
  const pct = pctOf(t.done, t.total)
  const items = (Array.isArray(c.items) ? c.items : []).slice(0, MAX_ITEMS).map((i) => {
    const n = tally(i)
    const name = typeof i?.name === 'string' ? i.name.trim().slice(0, 120) : ''
    return n?.total && name ? { name, kind: i.kind === 'carpeta' ? 'carpeta' : 'hábito', ...n } : null
  }).filter(Boolean)
  const recalculatedAt = time(c.recalculatedAt)
  return {
    month, start: c.start, end: c.end, pct, range: rangeOf(pct).id, ...t, streak: count(c.streak) ?? 0, best: count(c.best) ?? 0, items,
    events: tally(c.events) || { done: 0, total: 0 }, closedAt: time(c.closedAt), ...(recalculatedAt ? { recalculatedAt, was: count(c.was, 100) ?? pct } : {}),
  }
}

// Lanza Error si no es un objeto; lo que no valga se descarta sin perder el resto. undefined: sin datos.
export function validateStats(raw) {
  if (raw === undefined || raw === null) return defaultStats()
  if (typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Las estadísticas no tienen un formato válido.')
  const src = raw.closings && typeof raw.closings === 'object' && !Array.isArray(raw.closings) ? raw.closings : {}
  const closings = Object.fromEntries(Object.keys(src).sort().map((m) => [m, validateClosing(m, src[m])]).filter(([, c]) => c).slice(-MAX_CLOSINGS))
  return { closingDay: isClosingDay(raw.closingDay) ? raw.closingDay : LAST, closingDayAt: time(raw.closingDayAt), best: count(raw.best) ?? 0, closings }
}

// Une lo de dos dispositivos sin preguntar; da lo mismo en qué orden. El mismo mes cerrado en los dos: manda
// el recálculo más reciente y, si no hay, el primer cierre.
export function mergeStats(a, b) {
  const rank = (c) => (c.recalculatedAt ? [1, c.recalculatedAt] : [0, -c.closedAt])
  const pick = (x, y) => {
    if (!x || !y) return x || y
    const [p, q] = [rank(x), rank(y)]
    const d = p[0] - q[0] || p[1] - q[1] || (JSON.stringify(x) < JSON.stringify(y) ? 1 : -1)
    return d > 0 ? x : y
  }
  const months = new Set([...Object.keys(a.closings), ...Object.keys(b.closings)])
  const newer = a.closingDayAt - b.closingDayAt || (String(a.closingDay) > String(b.closingDay) ? 1 : -1)
  const day = newer > 0 ? a : b
  return validateStats({ closingDay: day.closingDay, closingDayAt: day.closingDayAt, best: Math.max(a.best, b.best), closings: Object.fromEntries([...months].map((m) => [m, pick(a.closings[m], b.closings[m])])) })
}
