// Del historial al nivel y las insignias (lógica pura). Dos partes, para que marcar un hábito no obligue a recorrerlo todo:
//   - lo TERMINADO (días anteriores a hoy): se calcula una vez y se reutiliza mientras no cambie. pastOf() devuelve el mismo objeto
//     si solo cambió hoy, así que useMemo no lo repite.
//   - lo de HOY: una suma. Se ve en el nivel al momento y se deshace al desmarcar; solo se guarda cuando acaba el día.
import { earnedSince, financeSince, foodSince, habitsSince, moneySince } from './epoch.js'
import { consolidate } from './profile.js'
import { BADGES, focusBadges, foodBadges, habitBadges, moneyBadges, solidGoals } from './badges.js'
import { closingXp, dayXp, levelOf, MAX_DAY_XP, MIN_ACTIVITIES, rankOf } from './level.js'
import { REWARD } from './goals.js'
import { cleanStreak, failedDays } from './quit.js'
import { periodAt, shiftDay } from './periods.js'
import { habitRuns, walkDays } from './stats.js'
import { scheduledOn } from './timeline.js'
import { fromKey } from './dates.js'

// Selector con memoria: de un mapa { fecha: valor }, solo lo anterior a hoy. El mismo objeto mientras cada día pasado sea el mismo.
export function pastOf() {
  let last = null
  return (map, today) => {
    const keys = Object.keys(map).filter((k) => k < today)
    if (last && last.n === keys.length && keys.every((k) => last.out[k] === map[k])) return last.out
    last = { n: keys.length, out: Object.fromEntries(keys.map((k) => [k, map[k]])) }
    return last.out
  }
}

// Cierres con XP por mes. Los que casi no tenían nada programado no dan.
function closingsXp(stats) {
  const out = {}
  const add = (m, n) => { if (n) out[m] = (out[m] || 0) + n }
  for (const [m, c] of Object.entries(stats.closings)) if (c.total >= MIN_ACTIVITIES || (c.quits || []).some((q) => q.days >= MIN_ACTIVITIES)) add(m, closingXp('habits', c.pct))
  for (const [m, c] of Object.entries(stats.financeClosings || {})) add(m, closingXp('finance', c.pct))
  return out
}

// Hábitos, cierres y sus insignias. completions y slips: solo lo pasado (pastOf).
// -> { xp: { mes: { d, c } }, badges, streak y clean (rachas al terminar ayer) }
export function habitHistory({ habits, completions, archive, slips, purged, stats, today }) {
  const at = (d) => periodAt(d, stats)
  const clean = cleanStreak(habits, archive, slips, at, today, purged?.clean)
  const failed = new Set(failedDays(habits, slips, at, today, archive))
  const breaks = [...failed].sort()
  const xp = {}
  const add = (k, n) => { if (n) (xp[k.slice(0, 7)] ||= {}).d = (xp[k.slice(0, 7)].d || 0) + n }
  let streak = purged?.streak || 0
  let f = 0
  walkDays(habits, completions, archive, '', shiftDay(today, -1), (k, due, has) => {
    const done = due.filter((h) => has(h.id)).length
    for (; breaks[f] < k; f++) streak = 0
    streak = done === due.length && !failed.has(k) ? streak + 1 : 0
    add(k, dayXp({ done, total: due.length, streak }))
  })
  if (breaks[f] < today) streak = 0
  for (const k of clean.days) add(k, dayXp({ clean: true }))
  for (const [m, c] of Object.entries(closingsXp(stats))) (xp[m] ||= {}).c = c
  return { xp, badges: habitBadges({ habits, completions, archive, slips, purged, stats, today }), streak, clean }
}

export const moneyHistory = ({ finance, investments, goals, stats, today }) => ({
  badges: moneyBadges({ finance, investments, goals, stats, today }),
  goals: Object.fromEntries(solidGoals(goals, today).map((g) => [g.id, g.on])),
})

// Lo ganado que hay que guardar: { xp, goals, badges: { id: fecha } }.
export function earnedOf(...parts) {
  const badges = Object.assign({}, ...parts.map((p) => p.badges))
  return {
    xp: Object.assign({}, ...parts.map((p) => p.xp || {})), goals: Object.assign({}, ...parts.map((p) => p.goals || {})),
    badges: Object.fromEntries(Object.entries(badges).filter(([, b]) => b.on).map(([id, b]) => [id, b.on])),
  }
}

// Todo lo ganado con lo que hay en un documento ({ habits, finance, stats, investments, food, profile… }), sin pasar por la pantalla. goals: ya
// resueltas con Finanzas (resolveGoals). -> el perfil con ello
export function profileOf(doc, goals, today) {
  const { profile, finance, investments, stats } = doc
  const day = profile.reset?.day || ''
  const { habits, completions, archive = [], slips = {}, purged } = doc.habits
  const past = (m) => Object.fromEntries(Object.entries(m).filter(([k]) => k < today))
  const old = [...finance.incomes, ...finance.extras, ...finance.expenses].some((m) => m.date < day)
  const history = habitHistory(habitsSince({ habits, completions: past(completions), archive, slips: past(slips), purged, stats: financeSince(stats, day, old), today }, day))
  const money = moneyHistory(moneySince({ finance, investments, goals, stats, today }, day))
  const focus = { badges: focusBadges({ timers: profile.focus, today }) }
  const eaten = { badges: foodBadges({ food: foodSince(doc.food, day), today }) }
  return consolidate(profile, earnedSince(earnedOf(history, money, focus, eaten), day))
}

// XP de hoy por lo marcado hasta ahora. streak: la racha global al terminar ayer. failed: hoy hubo una recaída o un exceso.
export function todayXp({ habits, completions, today, streak, failed = false }) {
  const due = scheduledOn(habits, [], fromKey(today), today)
  const marks = completions[today] || []
  return dayXp({ done: due.filter((h) => marks.includes(h.id)).length, total: due.length, streak: failed ? 0 : streak + 1 })
}

// Nivel con todo: lo guardado y ganado (profile, ya consolidado) y lo de hoy. Lo que tenga fecha futura (un reloj que estuvo
// adelantado) no cuenta; las insignias conservadas al empezar de 0 (reset.kept), tampoco; y el mes en curso no puede pasar de lo posible hasta hoy.
export function totalXp(profile, live, today) {
  const now = today.slice(0, 7)
  const parts = { days: live, closings: 0, goals: 0, badges: 0 }
  for (const [m, x] of Object.entries(profile.xp)) {
    if (m > now) continue
    parts.days += m === now ? Math.min(x.d || 0, (Number(today.slice(8)) - 1) * MAX_DAY_XP) : x.d || 0
    parts.closings += x.c || 0
  }
  parts.goals = REWARD * Object.values(profile.goals).filter((on) => on < today).length
  for (const b of BADGES) if (profile.badges[b.id] < today && !profile.reset?.kept.includes(b.id)) parts.badges += b.xp
  const level = levelOf(parts.days + parts.closings + parts.goals + parts.badges)
  return { ...level, rank: rankOf(level.level), parts }
}

// Las insignias para mostrar: las ganadas primero, por fecha; después las demás, por lo cerca que están.
export function badgeList(profile, live, today) {
  return BADGES.map((b) => {
    const on = profile.badges[b.id] < today ? profile.badges[b.id] : ''
    const p = live[b.id]
    return { ...b, on, value: p.value, goal: p.goal, text: p.text, pct: on ? 100 : Math.min(99, Math.floor((p.value / p.goal) * 100)) }
  }).sort((a, b) => !!b.on - !!a.on || (a.on && b.on ? (a.on < b.on ? -1 : 1) : b.pct - a.pct))
}
export const liveBadges = (x) => ({ ...habitBadges(x), ...moneyBadges(x), ...focusBadges(x), ...foodBadges(x) })

// Rachas de cada hábito para el perfil, la más larga primero.
export function habitStreaks({ habits, completions, archive, purged, today }) {
  const runs = habitRuns(habits, completions, today, archive, purged?.runs)
  return habits.filter((h) => runs[h.id]).map((h) => ({ id: h.id, name: h.name, days: runs[h.id].streak, best: runs[h.id].best })).sort((a, b) => b.days - a.days || b.best - a.best || (a.name < b.name ? -1 : 1))
}
