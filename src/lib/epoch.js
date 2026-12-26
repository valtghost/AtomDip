// Marca de corte de «Empezar de 0» (lógica pura). Va dentro del perfil (profile.reset) y viaja con él: respaldo, nube y uniones.
//
//   { n, day, at, notes, kept }
//     n      época: cuántas veces se empezó de 0. Ordena sin mirar relojes: un documento con una época menor es de antes del corte.
//     day    primer día que vuelve a contar para la XP ('' = sin corte)      at: cuándo se hizo (ms), solo para mostrarlo
//     notes  última época en la que también se borraron notas y diario (0 = nunca)
//     kept   insignias que ya se tenían: se conservan y no vuelven a dar XP
//
// QUÉ GARANTIZA
//   - Unir con algo de una época menor conserva sus insignias (sin XP), foto y nombre, y descarta su XP, metas cumplidas y días de
//     temporizador (mergeProfile). La sincronización descarta además el resto de sus datos (engine.js).
//   - sinceReset quita del cálculo de la XP todo lo anterior al corte: importar a propósito un respaldo viejo devuelve los datos, no el nivel.
//   - n: 0 con kept es un respaldo traído de otra época: no cambia la de aquí (importProfile).
import { fromKey, addDays, isValidKey, toKey } from './dates.js'
import { BADGE_IDS } from './badges.js'

const MAX_N = 1_000_000
const count = (n, max) => (Number.isSafeInteger(n) && n > 0 ? Math.min(n, max) : 0)

export const epochOf = (profile) => profile?.reset?.n || 0

// -> marca válida, o undefined si no dice nada.
export function validateReset(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const n = count(raw.n, MAX_N)
  const kept = Array.isArray(raw.kept) ? BADGE_IDS.filter((id) => raw.kept.includes(id)) : []
  const day = isValidKey(raw.day) ? raw.day : ''
  return n || kept.length || day ? { n, day, at: count(raw.at, Number.MAX_SAFE_INTEGER), notes: Math.min(count(raw.notes, MAX_N), n), kept } : undefined
}

// Dos marcas, en cualquier orden. Con la misma época (dos dispositivos que empezaron de 0 sin conexión) valen el primer día y todo lo conservado.
export function mergeReset(a, b) {
  if (!a || !b) return a || b
  if (a.n !== b.n) return a.n > b.n ? a : b
  const least = (x, y) => (!x || !y ? x || y : x < y ? x : y)
  return { n: a.n, day: least(a.day, b.day), at: least(a.at, b.at), notes: Math.max(a.notes, b.notes), kept: [...new Set([...a.kept, ...b.kept])] }
}

// El reloj estaba adelantado al empezar de 0: con el corte en el futuro nada sumaría hasta entonces. Se corrige al notarlo.
export const healReset = (profile, today) => (profile.reset?.day > today ? { ...profile, reset: { ...profile.reset, day: today } } : profile)

// ---------- Lo que cuenta desde el corte ----------

const later = (a, b) => (a > b ? a : b)
const fromDay = (map, day) => (Object.keys(map).some((k) => k < day) ? Object.fromEntries(Object.entries(map).filter(([k]) => k >= day)) : map)
const next = (k) => toKey(addDays(fromKey(k), 1))

// Hábitos y su historial, sin lo anterior a `day`. Si hay algo anterior (se importó un respaldo viejo), el propio día del corte y el ciclo
// que lo contiene tampoco cuentan: no se puede saber qué parte se hizo antes.
export function habitsSince({ habits, completions, archive, slips, purged, stats, today }, day) {
  const x = { habits, completions, archive, slips, purged, stats, today }
  if (!day) return x
  const old = [...habits, ...archive].some((h) => h.createdAt < day) || [completions, slips].some((m) => Object.keys(m).some((k) => k < day))
  if (!old) return { ...x, purged: purged?.to >= day ? purged : undefined, stats: closingsSince(stats, 'closings', (c) => c.end >= day) }
  const cut = next(day)
  const trim = (list) => list.filter((h) => (h.freq.type === 'once' ? h.freq.date >= cut : !h.to || h.to >= cut))
    .map((h) => (h.createdAt >= cut ? h : { ...h, createdAt: cut, ...(h.since ? { since: later(h.since, cut) } : {}) }))
  return { ...x, habits: trim(habits), archive: trim(archive), completions: fromDay(completions, cut), slips: fromDay(slips, cut), purged: undefined, stats: closingsSince(stats, 'closings', (c) => c.start >= cut) }
}

const closingsSince = (stats, key, ok) => (Object.values(stats[key] || {}).every(ok) ? stats : { ...stats, [key]: Object.fromEntries(Object.entries(stats[key]).filter(([, c]) => ok(c))) })

// Lo mismo con los cierres de Finanzas, los movimientos y las metas.
export function moneySince({ finance, investments, goals, stats, today }, day) {
  const x = { finance, investments, goals, stats, today }
  if (!day) return x
  const lists = ['incomes', 'extras', 'expenses']
  const old = lists.some((l) => finance[l].some((m) => m.date < day))
  const { opening, ...prefs } = finance.pyramid || {}
  if (opening?.date < day) finance = { ...finance, pyramid: prefs } // el fondo declarado antes del corte tampoco
  return {
    ...x,
    finance: old ? { ...finance, ...Object.fromEntries(lists.map((l) => [l, finance[l].filter((m) => m.date >= day)])) } : finance,
    goals: { ...goals, items: goals.items.filter((g) => g.createdAt >= day) },
    stats: financeSince(stats, day, old),
  }
}
export const financeSince = (stats, day, old) => (day ? closingsSince(stats, 'financeClosings', (c) => (old ? c.start > day : c.end >= day)) : stats)

// Alimentación: los días de antes del corte (un respaldo viejo importado) no cuentan para su insignia; si los hay, tampoco el propio día del corte, que no se sabe de qué lado es.
export function foodSince(food, day) {
  const old = !!day && Object.keys(food.days).some((k) => k < day)
  return old ? { ...food, days: Object.fromEntries(Object.entries(food.days).filter(([k]) => k > day)) } : food
}

// Ninguna insignia se gana con fecha anterior al corte.
export const earnedSince = (earned, day) => (day ? { ...earned, badges: Object.fromEntries(Object.entries(earned.badges).filter(([, on]) => on >= day)) } : earned)
