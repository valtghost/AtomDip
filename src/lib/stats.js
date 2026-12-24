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
// DEJAR Y MODERAR (quit.js). No son actividades por cumplir: no suman a lo cumplido, restan puntos.
//    nota = máx(0, % cumplido − puntos)
//  Si solo hay hábitos de este tipo, se parte de 100 desde que termina el primer día o hay un registro.
//  Un día con recaída, o con una ocurrencia por encima del límite, rompe la racha general. Esos hábitos por sí
//  solos no la alargan: cada uno tiene su propia racha de días sin registro.
//
// METAS (goals.js). Las de hábitos que vencieron sin cumplirse restan 10 puntos cada una en el ciclo de su fecha límite.
//
// AÑO BORRADO (purge.js). `purged` trae la racha que venía de antes. Lo cerrado de entonces ya no se recalcula.
//
// CIERRE. Se puede cerrar un periodo cuando ya terminó (desde el día siguiente al de cierre). El cierre es
// una copia: no cambia salvo que se recalcule a propósito, y entonces queda anotado. Guarda también las metas que
// acabaron en el ciclo y los consejos de ese momento (`goals`, `advice`). Los cierres antiguos no los tienen: undefined
// es «no se guardó»; [] en advice, «nada flojo».
import { addDays, fromKey, isValidKey, toKey, weekdayIndex } from './dates.js'
import { cap, dayText, isClosingDay, isMonth, LAST, monthName, pctOf, periodAt, periodOf, rangeOf, shiftDay, shiftMonth } from './periods.js'
import { failedDays, isQuit, isQuitKind, penaltyOf, quitStats } from './quit.js'
import { validateFinanceClosing } from './financeStats.js'
import { fallsOn } from './habits.js'
import { goalsPenalty, goalStats, validateRows } from './goals.js'
import { isFolder, kindOf } from './folders.js'
import { startOf } from './timeline.js'
import { closingAdvice, validateAdvice } from './plans.js'

export * from './periods.js'
import { tr } from './i18n.js'
export const MAX_CLOSINGS = 120
export const MAX_ITEMS = 30 // actividades guardadas por cierre
export const PENDING_MONTHS = 12 // hasta cuántos periodos atrás se ofrece cerrar
const MAX_DAYS = 3660 // la racha mira como mucho 10 años
const UNKNOWN = '2000-01-01' // createdAt que useStore pone cuando falta

// ---------- Cálculo ----------

// Desde qué día cuenta cada versión de cada actividad ('' = no cuenta) y hasta cuál (`to`, si ya cambió).
function tracked(habits, completions, archive) {
  let first = ''
  for (const [k, list] of Object.entries(completions)) if (list.length && (!first || k < first)) first = k
  return [...habits, ...archive].filter((h) => !isQuit(h)).map((h) => {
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

// Nota: lo cumplido menos los puntos de los hábitos a dejar o moderar. quits: [{ days, used, penalty }]
const scoreOf = (done, total, quits, goalPenalty = 0) => {
  const base = total ? pctOf(done, total) : quits.some((q) => q.days || q.used) ? 100 : null
  return base == null ? null : Math.max(0, base - penaltyTotal(quits) - goalPenalty)
}
export const penaltyTotal = (quits) => quits.reduce((a, q) => a + q.penalty, 0)

// extra: { goals (resueltas, ver resolveGoals), purged } (opcional).
// -> { pct|null, done, total, penalty (de quits), quits (ver quitStats), goals, goalPenalty (ver goalStats), items: [{ id, name, kind, done, total, pct, partial }], events: { done, total } }
// items: hábitos y carpetas que se repiten, los más flojos primero. partial: días con la carpeta a medias.
// gone: ya no está en la lista. El nombre es el actual o, si se eliminó, el último que tuvo.
export function periodStats(habits, completions, { start, end }, today, archive = [], slips = {}, { goals, purged } = {}) {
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
  const quits = quitStats(habits, slips, { start, end }, today, archive, purged?.quits)
  const g = goalStats(goals, { start, end }, today, 'habits')
  return { pct: scoreOf(done, total, quits, g.penalty), done, total, penalty: penaltyTotal(quits), quits, goals: g.rows, goalPenalty: g.penalty, items: [...by.values()].map((i) => ({ ...i, pct: pctOf(i.done, i.total) })).sort(byWeakest), events }
}

// Racha hasta el día `to`. settled: la máxima sin contar hoy. failed: días que la rompen aunque todo esté hecho
// (failedDays, en orden). purged: sigue desde la racha con la que terminó lo borrado. since: la máxima alcanzada desde ese
// día (una racha que venía de antes cuenta entera).
export function streaks(habits, completions, to, today, archive = [], failed = [], purged = null, since = '') {
  let current = purged?.streak || 0
  let best = since ? 0 : Math.max(current, purged?.best || 0)
  let settled = best
  let f = 0
  eachDay(tracked(habits, completions, archive), completions, shiftDay(to, -MAX_DAYS), to, (k, due, has) => {
    const all = due.every((h) => has(h.id))
    for (; failed[f] < k; f++) current = 0
    if (failed[f] === k) current = 0
    else if (all) current++
    else if (k !== today) current = 0
    if (k >= since) best = Math.max(best, current)
    if (k !== today) settled = best
  })
  if (failed[f] <= to) current = 0
  return { current, best, settled }
}

// Recorre los días de [from, to] con algo programado: fn(día, [versión del hábito], hecho(id)). Para el perfil (progress.js).
export const walkDays = (habits, completions, archive, from, to, fn) => eachDay(tracked(habits, completions, archive), completions, from > shiftDay(to, -MAX_DAYS) ? from : shiftDay(to, -MAX_DAYS), to, fn)

// Desde cuándo y hasta cuándo ('' = sigue) existió cada actividad que cumple match(versión): { id: { from, to } }.
export function spans(habits, completions, archive, match) {
  const out = {}
  for (const { h, from, to = '' } of tracked(habits, completions, archive)) {
    if (!match(h)) continue
    const x = out[h.id]
    out[h.id] = x ? { from: from < x.from ? from : x.from, to: !to || !x.to ? '' : to > x.to ? to : x.to } : { from, to }
  }
  return out
}

// RACHA DE CADA HÁBITO: veces seguidas que se cumplió cuando tocaba. Los días en que no toca ni suman ni rompen; hoy, si aún
// falta, tampoco. carry: { id: { streak, best } } de un año borrado. -> { id: { streak, best } } (los que se repiten)
export function habitRuns(habits, completions, today, archive = [], carry = {}) {
  const out = {}
  for (const h of habits) if (!isQuit(h) && h.freq.type !== 'once') out[h.id] = { streak: carry[h.id]?.streak || 0, best: Math.max(carry[h.id]?.best || 0, carry[h.id]?.streak || 0) }
  walkDays(habits, completions, archive, '', today, (k, due, has) => {
    for (const { id } of due) {
      const r = out[id]
      if (!r) continue
      if (has(id)) r.best = Math.max(r.best, ++r.streak)
      else if (k !== today) r.streak = 0
    }
  })
  return out
}

// Todo lo que muestran Estadísticas y Dipas.
// due: el último periodo terminado, si falta cerrarlo. pending: ese y los anteriores sin cerrar.
export function monthStats(habits, completions, stats, today, archive = [], slips = {}, extra = {}) {
  const period = periodAt(today, stats)
  const s = streaks(habits, completions, today, today, archive, failedDays(habits, slips, (d) => periodAt(d, stats), today, archive), extra.purged)
  const pending = []
  for (let i = 1; i <= PENDING_MONTHS; i++) {
    const p = periodOf(shiftMonth(period.month, -i), stats)
    if (stats.closings[p.month]) continue
    const { pct } = periodStats(habits, completions, p, today, archive, slips, extra)
    if (pct != null) pending.push({ ...p, pct })
  }
  const last = Object.keys(stats.closings).sort().at(-1)
  return {
    today, period, ...periodStats(habits, completions, period, today, archive, slips, extra),
    streak: s.current, best: Math.max(s.best, stats.best), settled: s.settled,
    pending, due: pending[0]?.month === shiftMonth(period.month, -1) ? pending[0] : null,
    last: last ? stats.closings[last] : null, closingDay: stats.closingDay,
  }
}

// ---------- Cambios ----------

// Cierra un mes, o lo recalcula si ya lo estaba y force es true. -> stats nuevo, o lanza Error legible.
export function closeMonth(stats, { habits, completions, today, archive = [], slips = {}, goals, purged }, month, { force = false, now = Date.now() } = {}) {
  if (!isMonth(month)) throw new Error(tr('Ese mes no es válido.'))
  const old = stats.closings[month]
  const p = periodOf(month, stats)
  if (old && !force) throw new Error(tr('{month} ya está cerrado con {pct} %.', { month: cap(monthName(month)), pct: old.pct }))
  if (p.end >= today) throw new Error(tr('El periodo de {month} termina el {end}: se puede cerrar desde el {end2}.', { month: monthName(month), end: dayText(p.end), end2: dayText(shiftDay(p.end, 1)) }))
  if (purged && p.start <= purged.to) throw new Error(old ? tr('El detalle de {month} se borró: su cierre ya no se puede recalcular.', { month: monthName(month) }) : tr('El detalle de {month} se borró: ya no se puede cerrar.', { month: monthName(month) }))
  const s = periodStats(habits, completions, p, today, archive, slips, { goals, purged })
  if (s.pct == null) throw new Error(old ? tr('No hubo nada programado en {month}: se conserva el cierre que tenías.', { month: monthName(month) }) : tr('No hubo nada programado en {month}: queda sin nota.', { month: monthName(month) }))
  const run = streaks(habits, completions, p.end, today, archive, failedDays(habits, slips, (d) => periodAt(d, stats), p.end, archive), purged)
  const closing = {
    month, start: p.start, end: p.end, pct: s.pct, range: rangeOf(s.pct).id, done: s.done, total: s.total, streak: run.current, best: run.best,
    items: s.items.slice(0, MAX_ITEMS).map(({ name, kind, done, total }) => ({ name, kind, done, total })), events: s.events,
    ...(s.quits.length ? { quits: s.quits.slice(0, MAX_ITEMS).map(({ name, kind, used, limit, days }) => ({ name, kind, used, limit, days })) } : {}),
    ...(goals ? { goals: s.goals } : {}), advice: closingAdvice('habits', s),
    closedAt: old?.closedAt ?? now, ...(old ? { recalculatedAt: now, was: old.was ?? old.pct } : {}),
  }
  return validateStats({ ...stats, best: Math.max(stats.best, run.best), closings: { ...stats.closings, [month]: closing } })
}

export function setClosingDay(stats, day, now = Date.now()) {
  if (!isClosingDay(day)) throw new Error(tr('El día de cierre va del 1 al 28, o el último día del mes.'))
  return day === stats.closingDay ? stats : { ...stats, closingDay: day, closingDayAt: now }
}

// ---------- Validación y unión ----------

export const defaultStats = () => ({ closingDay: LAST, closingDayAt: 0, best: 0, closings: {} })

const count = (n, max = 1e6) => (Number.isInteger(n) && n >= 0 && n <= max ? n : null)
const time = (n) => (Number.isSafeInteger(n) && n > 0 ? n : 0)
const tally = (x) => { const total = count(x?.total); const done = count(x?.done); return total == null || done == null || done > total ? null : { done, total } }

const text = (s) => (typeof s === 'string' ? s.trim().slice(0, 120) : '')

function validateQuit(q) {
  const [used, days, limit] = [count(q?.used), count(q?.days), count(q?.limit)]
  const name = text(q?.name)
  if (!name || !isQuitKind(q.kind) || used == null || days == null || (q.kind === 'quit_limit' && limit == null)) return null
  const x = { name, kind: q.kind, used, ...(q.kind === 'quit_limit' ? { limit } : {}), days }
  return { ...x, penalty: penaltyOf(x) }
}

// El porcentaje y el rango salen siempre de lo cumplido, lo programado y los puntos: no pueden contradecirse.
function validateClosing(month, c) {
  const t = tally(c)
  const quits = (Array.isArray(c?.quits) ? c.quits : []).slice(0, MAX_ITEMS).map(validateQuit).filter(Boolean)
  const goals = validateRows(c?.goals)
  const pct = t && scoreOf(t.done, t.total, quits, goalsPenalty(goals))
  if (!isMonth(month) || pct == null || !isValidKey(c.start) || !isValidKey(c.end) || c.end.slice(0, 7) !== month) return null
  if (c.start > `${month}-01` || c.start <= `${shiftMonth(month, -1)}-01`) return null
  const items = (Array.isArray(c.items) ? c.items : []).slice(0, MAX_ITEMS).map((i) => {
    const n = tally(i)
    const name = text(i?.name)
    return n?.total && name ? { name, kind: i.kind === 'carpeta' ? 'carpeta' : 'hábito', ...n } : null
  }).filter(Boolean)
  const recalculatedAt = time(c.recalculatedAt)
  return {
    month, start: c.start, end: c.end, pct, range: rangeOf(pct).id, ...t, streak: count(c.streak) ?? 0, best: count(c.best) ?? 0, items,
    events: tally(c.events) || { done: 0, total: 0 }, ...(quits.length ? { quits } : {}), ...(Array.isArray(c.goals) ? { goals } : {}), ...(Array.isArray(c.advice) ? { advice: validateAdvice(c.advice) } : {}), closedAt: time(c.closedAt), ...(recalculatedAt ? { recalculatedAt, was: count(c.was, 100) ?? pct } : {}),
  }
}

// Lanza Error si no es un objeto; lo que no valga se descarta sin perder el resto. undefined: sin datos.
export function validateStats(raw) {
  if (raw === undefined || raw === null) return defaultStats()
  if (typeof raw !== 'object' || Array.isArray(raw)) throw new Error(tr('Las estadísticas no tienen un formato válido.'))
  const list = (x, validate) => {
    const src = x && typeof x === 'object' && !Array.isArray(x) ? x : {}
    return Object.fromEntries(Object.keys(src).sort().map((m) => [m, validate(m, src[m])]).filter(([, c]) => c).slice(-MAX_CLOSINGS))
  }
  const closings = list(raw.closings, validateClosing)
  const finance = list(raw.financeClosings, validateFinanceClosing) // solo se guarda si hay alguno
  return { closingDay: isClosingDay(raw.closingDay) ? raw.closingDay : LAST, closingDayAt: time(raw.closingDayAt), best: count(raw.best) ?? 0, closings, ...(Object.keys(finance).length ? { financeClosings: finance } : {}) }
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
  const join = (x = {}, y = {}) => Object.fromEntries([...new Set([...Object.keys(x), ...Object.keys(y)])].map((m) => [m, pick(x[m], y[m])]))
  const newer = a.closingDayAt - b.closingDayAt || (String(a.closingDay) > String(b.closingDay) ? 1 : -1)
  const day = newer > 0 ? a : b
  return validateStats({ closingDay: day.closingDay, closingDayAt: day.closingDayAt, best: Math.max(a.best, b.best), closings: join(a.closings, b.closings), financeClosings: join(a.financeClosings, b.financeClosings) })
}
