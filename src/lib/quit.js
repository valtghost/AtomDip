// Hábitos a dejar o moderar (lógica pura). `habitKind` solo se guarda en ellos; sin él es 'build' (construir).
//   quit_strict: dejar del todo (p. ej. fumar). Una recaída por día como mucho.
//   quit_limit:  moderar (p. ej. alcohol). `monthlyLimit` ocurrencias por ciclo, nunca más de `maxMonthlyLimit`.
//
// REGISTRO. `slips: { 'YYYY-MM-DD': { id: veces } }`, aparte de `completions`: anotar una recaída no es cumplir.
// Solo se anota o se deshace HOY (applySlip, en useStore). Un día sin registro cuenta como limpio.
//
// QUÉ REGLA MANDA. En cada ciclo, el tipo y el límite que había el primer día que contó. Cambiarlos a mitad de
// ciclo vale desde el siguiente (o ya, si hoy es ese primer día): ni subir el límite tapa un exceso ni bajarlo
// castiga lo ya hecho.
//
// PUNTOS QUE RESTAN de la nota del ciclo (nunca suman: no hacer algo no infla lo que sí construyes):
//   recaída: 10 por día con recaída · exceso: 5 por cada ocurrencia por encima del límite · máximo: 50 por hábito
// Creado a mitad de ciclo: el límite se prorratea por los días que quedaban, hacia arriba.
import { addDays, fromKey, isValidKey, toKey } from './dates.js'
import { m, tr, trn } from './i18n.js'

export const DEFAULT_LIMIT = 4 // punto de partida editable: ni consejo médico ni cantidad segura
export const DEFAULT_MAX = 8
export const HARD_MAX = 60
export const MAX_SLIPS = 50 // por hábito y día
export const COST = { quit_strict: 10, quit_limit: 5, cap: 50 }
const UNKNOWN = '2000-01-01' // createdAt que useStore pone cuando falta

export const isQuitKind = (k) => k === 'quit_strict' || k === 'quit_limit'
export const isQuit = (h) => isQuitKind(h?.habitKind)
export const habitKindOf = (h) => (isQuit(h) ? h.habitKind : 'build')

const int = (n, max) => (Number.isInteger(n) && n >= 0 && n <= max ? n : null)

// Motivo por el que un límite no vale, o ''.
export function limitError(limit, max) {
  if (!int(max, HARD_MAX)) return tr('El tope debe ser un número entero de 1 a {hardMax}.', { hardMax: HARD_MAX })
  if (int(limit, HARD_MAX) == null) return tr('El límite mensual debe ser un número entero, desde 0.')
  return limit > max ? tr('El límite ({limit}) no puede pasar de tu tope ({max}).', { limit, max }) : ''
}

// Campos de un hábito a dejar o moderar, ya válidos ({} si es de construir). Un límite mayor que el tope baja al tope.
export function quitFields(h) {
  if (!isQuit(h)) return {}
  if (h.habitKind === 'quit_strict') return { habitKind: 'quit_strict' }
  const max = int(h.maxMonthlyLimit, HARD_MAX) || DEFAULT_MAX
  return { habitKind: 'quit_limit', monthlyLimit: Math.min(int(h.monthlyLimit, HARD_MAX) ?? DEFAULT_LIMIT, max), maxMonthlyLimit: max }
}

// { fecha: { id: n } } solo con ids conocidos y números válidos.
export function normalizeSlips(src, ids) {
  const out = {}
  if (!src || typeof src !== 'object' || Array.isArray(src)) return out
  for (const k of Object.keys(src).sort()) {
    if (!isValidKey(k) || !src[k] || typeof src[k] !== 'object') continue
    const day = Object.entries(src[k]).filter(([id, n]) => ids.has(id) && Number.isInteger(n) && n > 0).map(([id, n]) => [id, Math.min(n, MAX_SLIPS)])
    if (day.length) out[k] = Object.fromEntries(day)
  }
  return out
}

export const slipsOn = (slips, key, id) => slips?.[key]?.[id] || 0
export function withSlip(slips, key, id, n) {
  const { [id]: _old, ...day } = slips[key] || {}
  const next = { ...slips, [key]: n > 0 ? { ...day, [id]: n } : day }
  if (!Object.keys(next[key]).length) delete next[key]
  return next
}

const shift = (k, n) => toKey(addDays(fromKey(k), n))
const daysBetween = (a, b) => (b < a ? 0 : Math.round((fromKey(b) - fromKey(a)) / 864e5) + 1)
const startOf = (h) => h.since || h.createdAt
const minKey = (...ks) => ks.reduce((a, b) => (b < a ? b : a))

// Cada hábito a dejar o moderar con todas sus versiones, de la más antigua a la actual. from: desde cuándo cuenta
// (sin fecha de creación, desde su primer registro); to: hasta cuándo, si se eliminó.
function histories(habits, archive, slips) {
  const now = new Map(habits.map((h) => [h.id, h]))
  const by = new Map()
  for (const v of [...archive, ...habits]) if (isQuit(v)) by.set(v.id, [...(by.get(v.id) || []), v])
  return [...by].map(([id, list]) => {
    const versions = list.sort((a, b) => (startOf(a) < startOf(b) ? -1 : 1))
    const days = Object.keys(slips).filter((k) => slips[k][id]).sort()
    const start = startOf(versions[0])
    const live = now.get(id)
    return { id, versions, days, gone: !live, name: (live || versions.at(-1)).name, from: start > UNKNOWN ? start : days[0] || '', to: live ? undefined : versions.at(-1).to }
  }).filter((x) => x.from)
}
const versionAt = (x, k) => x.versions.find((v) => !v.to || k <= v.to) || x.versions.at(-1)

// Límite de un ciclo en el que solo se cuenta desde `from`: proporcional y hacia arriba.
export const prorated = (limit, from, { start, end }) => (from <= start ? limit : Math.ceil((limit * daysBetween(from, end)) / daysBetween(start, end)))

export const penaltyOf = ({ kind, used, limit = 0 }) =>
  Math.min(COST.cap, kind === 'quit_strict' ? used * COST.quit_strict : Math.max(0, used - limit) * COST.quit_limit)

// Racha limpia: días terminados y seguidos sin registro. Con uno hoy, 0. carry: lo que venía de un año borrado (marks.js).
function cleanRun(x, today, carry) {
  let best = carry?.best || 0
  let from = carry?.from || x.from
  for (const d of x.days) {
    if (d < from || d > today) continue
    best = Math.max(best, daysBetween(from, shift(d, -1)))
    from = shift(d, 1)
  }
  const streak = daysBetween(from, shift(today, -1))
  return { streak, best: Math.max(best, streak) }
}

// Lo mismo visto al terminar el día `to`, para borrar lo anterior: { id: { from (desde cuándo está limpio), best } }.
export function quitCarry(habits, archive, slips, to, prev = {}) {
  return Object.fromEntries(histories(habits, archive, slips).filter((x) => !x.gone && x.from <= to).map((x) => {
    const past = { ...x, days: x.days.filter((d) => d <= to) }
    const from = past.days.length ? shift(past.days.at(-1), 1) : prev[x.id]?.from || x.from
    return [x.id, { from, best: cleanRun(past, shift(to, 1), prev[x.id]).best }]
  }))
}

// Lo que pasó en un ciclo con uno de ellos, o null si no contó ningún día.
function cycle(x, slips, period, today) {
  const from = x.from > period.start ? x.from : period.start
  const to = minKey(period.end, today, x.to || period.end)
  if (from > to) return null
  const rule = versionAt(x, from)
  const kind = rule.habitKind
  const limit = kind === 'quit_limit' ? prorated(rule.monthlyLimit, from, period) : undefined
  let used = 0
  const failed = []
  const hits = x.days.filter((d) => d >= from && d <= to)
  for (const d of hits) {
    used += kind === 'quit_strict' ? 1 : slips[d][x.id]
    if (kind === 'quit_strict' || used > limit) failed.push(d)
  }
  const days = daysBetween(from, to === today ? shift(today, -1) : to)
  return { kind, limit, base: rule.monthlyLimit, used, days, clean: days - hits.filter((d) => d < today).length, failed }
}

// -> [{ id, name, kind, used, limit?, over?, days, clean, penalty, streak?, best?, today?, next?, gone? }], los que más
// restan primero. days: días terminados que contaron. limit: el de este ciclo. next: la regla que vale desde el próximo.
export function quitStats(habits, slips, period, today, archive = [], carry = {}) {
  return histories(habits, archive, slips).map((x) => {
    const c = cycle(x, slips, period, today)
    if (!c) return null
    const strict = c.kind === 'quit_strict'
    const row = { id: x.id, name: x.name, kind: c.kind, used: c.used, ...(strict ? {} : { limit: c.limit, over: Math.max(0, c.used - c.limit) }), days: c.days, clean: c.clean, penalty: penaltyOf(c) }
    if (x.gone) return { ...row, gone: true }
    const live = x.versions.at(-1)
    const changed = live.habitKind !== c.kind || (!strict && live.monthlyLimit !== c.base)
    return { ...row, ...cleanRun(x, today, carry[x.id]), today: slipsOn(slips, today, x.id), ...(changed ? { next: live.habitKind === 'quit_strict' ? 'quit_strict' : live.monthlyLimit } : {}) }
  }).filter(Boolean).sort((a, b) => b.penalty - a.penalty || (a.name < b.name ? -1 : 1))
}

// Días que rompen la racha general: con recaída, o con una ocurrencia por encima del límite de su ciclo.
export function failedDays(habits, slips, periodAt, today, archive = []) {
  const out = new Set()
  for (const x of histories(habits, archive, slips)) {
    const seen = new Set()
    for (const d of x.days) {
      const p = periodAt(d)
      if (seen.has(p.month)) continue
      seen.add(p.month)
      for (const f of cycle(x, slips, p, today)?.failed || []) out.add(f)
    }
  }
  return [...out].sort()
}

// Los que había un día (como eran entonces) con lo anotado: [{ h, n }]. key: 'YYYY-MM-DD'.
export function quitsOn(habits, archive, slips, key, today) {
  if (key >= today) return habits.filter((h) => isQuit(h) && key >= h.createdAt).map((h) => ({ h, n: slipsOn(slips, key, h.id) }))
  return histories(habits, archive, slips).filter((x) => key >= x.from && (!x.to || key <= x.to)).map((x) => ({ h: versionAt(x, key), n: slipsOn(slips, key, x.id) }))
}

// La palabra sola, para componer con su número al lado. En la clave va el plural con «|»: ver pluralForm.
export const slipWord = (kind, n = 1) => (kind === 'quit_strict' ? trn(n, 'recaída', 'recaídas') : trn(n, 'ocurrencia', 'ocurrencias'))
export const limitText = (h) => (h.habitKind === 'quit_strict' ? tr('Dejar del todo') : tr('Moderar · hasta {monthlyLimit} al mes (tope {maxMonthlyLimit})', { monthlyLimit: h.monthlyLimit, maxMonthlyLimit: h.maxMonthlyLimit }))
export const CLEAN_NOTE = m('Un día sin registro cuenta como limpio: depende de lo que anotes.')

// RACHA LIMPIA GENERAL. Días terminados seguidos en los que ningún hábito a dejar tuvo una recaída y ninguno a moderar pasó
// de su límite. Los días en que no había ninguno de los dos ni suman ni rompen. carry: { streak, best } de un año borrado.
// -> { current, best, days: ['YYYY-MM-DD'] (los limpios, en orden), active: hay alguno ahora }
export function cleanStreak(habits, archive, slips, periodAt, today, carry = null, max = 3660) {
  const list = histories(habits, archive, slips)
  const failed = new Set(failedDays(habits, slips, periodAt, today, archive))
  const days = []
  let current = carry?.streak || 0
  let best = Math.max(carry?.best || 0, current)
  if (list.length) {
    const floor = shift(today, -max)
    const first = minKey(...list.map((x) => x.from))
    for (let k = first > floor ? first : floor; k < today; k = shift(k, 1)) {
      if (!list.some((x) => x.from <= k && (!x.to || k <= x.to))) continue
      if (failed.has(k)) current = 0
      else { days.push(k); best = Math.max(best, ++current) }
    }
  }
  if (failed.has(today)) current = 0
  return { current, best, days, active: habits.some(isQuit) }
}

// Lo mismo para cada hábito a dejar del todo, y solo por el tiempo en que lo fue (no cuando aún era «moderar»).
// target: días que se buscan. -> [{ id, name, current, best, reached: día en que se llegó a target, o '' }]
export function strictRuns(habits, archive, slips, today, target, carry = {}) {
  return histories(habits, archive, slips).map((x) => {
    let from = ''
    let best = 0
    let reached = ''
    const close = (to) => {
      const n = from ? daysBetween(from, to) : 0
      best = Math.max(best, n)
      if (n >= target && !reached) reached = shift(from, target - 1)
    }
    for (const v of x.versions) {
      if (v.habitKind !== 'quit_strict') { if (from) close(shift(startOf(v), -1)); from = ''; continue }
      const start = startOf(v) > x.from ? startOf(v) : x.from
      if (!from) from = v === x.versions[0] && carry[x.id]?.from < start ? carry[x.id].from : start
      const end = v.to || shift(today, -1)
      for (const d of x.days) if (d >= from && d >= start && d <= (v.to || today)) { close(shift(d, -1)); from = shift(d, 1) }
      if (v === x.versions.at(-1)) close(end)
    }
    const current = !x.gone && x.versions.at(-1).habitKind === 'quit_strict' ? daysBetween(from, shift(today, -1)) : 0
    return { id: x.id, name: x.name, current, best, reached }
  })
}
