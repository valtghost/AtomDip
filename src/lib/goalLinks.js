// Metas y lo que las sostiene (lógica pura, solo lee): avance real, fallos recientes de los hábitos vinculados y qué pasa
// con la meta si siguen. Lo usan Metas, Hoy y Dipas.
// El vínculo es por id: renombrar o editar el hábito no lo rompe. Si se elimina, la meta sigue en pie, el hábito aparece
// con su último nombre como eliminado y la fecha límite no cambia.
// ctx: lo de useStats().current(): { habits, completions, archive, slips, purged, finance, today, stats, goals (resueltas) }
import { quote } from './advice.js'
import { addDays, fromKey, toKey } from './dates.js'
import { CONSTANCY, constancy, goalScore, outcomeOf, PENALTY, REWARD, savingProgress } from './goals.js'
import { monthName, periodAt, periodStats } from './stats.js'
import { quitStats } from './quit.js'
import { tr, trn } from './i18n.js'

export const MISS_DAYS = 7
const shift = (k, n) => toKey(addDays(fromKey(k), n))
export const daysLeft = (g, today) => Math.round((fromKey(g.targetDate) - fromKey(today)) / 864e5)
const pct = (a, b) => Math.min(a >= b ? 100 : 99, Math.round((a / b) * 100))

// Lo hecho por cada hábito vinculado en un periodo: { id, name, gone, done, total, pct } o, si es de dejar o moderar,
// { id, name, gone, kind, used, limit?, over? }.
function linkedStats(g, ctx, period) {
  const ids = new Set(g.links.map((l) => l.id))
  const mine = (list = []) => list.filter((h) => ids.has(h.id))
  const s = periodStats(mine(ctx.habits), ctx.completions, period, ctx.today, mine(ctx.archive), ctx.slips || {}, { purged: ctx.purged })
  return g.links.map((l) => {
    const h = ctx.habits.find((x) => x.id === l.id)
    const base = { id: l.id, name: h?.name || l.name, gone: !h }
    const q = s.quits.find((x) => x.id === l.id)
    if (q) return { ...base, kind: q.kind, used: q.used, ...(q.kind === 'quit_limit' ? { limit: q.limit, over: q.over } : {}) }
    const i = s.items.find((x) => x.id === l.id)
    return { ...base, done: i?.done || 0, total: i?.total || 0, pct: i?.pct ?? null }
  })
}

// Desde que se creó hasta hoy (o hasta que se cumplió o venció).
// Hábitos: { type, pct (cumplimiento conjunto, null sin datos), links } · Ahorro: { type, pct, saved, amount, left } en centavos
export function goalProgress(g, ctx) {
  if (g.type === 'saving') {
    const { saved } = savingProgress(g, ctx.finance, ctx.today)
    return { type: 'saving', pct: pct(saved, g.saving.amount), saved, amount: g.saving.amount, left: Math.max(0, g.saving.amount - saved) }
  }
  const end = [ctx.today, g.targetDate, ...(g.on ? [g.on] : [])].reduce((a, b) => (b < a ? b : a))
  const links = linkedStats(g, ctx, { start: g.createdAt, end })
  const [done, total] = links.reduce(([d, t], l) => [d + (l.done || 0), t + (l.total || 0)], [0, 0])
  return { type: 'habits', pct: total ? pct(done, total) : null, links }
}

// Veces que falló cada hábito vinculado en los últimos 7 días (lo pendiente de hoy no es un fallo): [{ id, name, times }]
function misses(g, ctx) {
  const start = shift(ctx.today, 1 - MISS_DAYS)
  const from = start > g.createdAt ? start : g.createdAt
  const slipDays = (id) => Object.keys(ctx.slips || {}).filter((d) => d >= from && d <= ctx.today && ctx.slips[d][id]).length
  let cycle = null // un hábito a moderar solo falla si pasó su límite del ciclo
  const over = (id) => { cycle ||= quitStats(ctx.habits, ctx.slips || {}, periodAt(ctx.today, ctx.stats), ctx.today, ctx.archive, ctx.purged?.quits); return cycle.find((q) => q.id === id)?.over || 0 }
  return linkedStats(g, ctx, { start: from, end: ctx.today }).filter((l) => !l.gone).map((l) => ({
    id: l.id, name: l.name, times: l.kind === 'quit_limit' ? (slipDays(l.id) ? over(l.id) : 0) : l.kind ? slipDays(l.id) : l.total - l.done,
  })).filter((l) => l.times > 0).sort((a, b) => b.times - a.times)
}

// Lo que cuesta dejarla vencer, siempre con las mismas cifras que aplica goals.js.
export const stake = (g, stats) => g.type === 'saving' ? tr('−{penalty} puntos en la nota de {month} en Finanzas y pierdes los +{reward}', { penalty: PENALTY, month: monthName(periodAt(g.targetDate, stats).month), reward: REWARD }) : tr('−{penalty} puntos en la nota de {month} y pierdes los +{reward}', { penalty: PENALTY, month: monthName(periodAt(g.targetDate, stats).month), reward: REWARD })
const active = (ctx) => ctx.goals.items.filter((g) => g.state === 'open' && !outcomeOf(g, ctx.today)).sort((a, b) => (a.targetDate < b.targetDate ? -1 : a.targetDate > b.targetDate ? 1 : a.id < b.id ? -1 : 1))

// Metas en juego: las activas con algún hábito vinculado que falló hace poco, la más próxima primero.
// -> [{ id, title, targetDate, daysLeft, misses, text }]
export function goalAlerts(ctx) {
  return active(ctx).filter((g) => g.type === 'habits').map((g) => {
    const missed = misses(g, ctx)
    if (!missed.length) return null
    const left = daysLeft(g, ctx.today)
    const names = missed.slice(0, 2).map((m) => tr('{name} falló {times}', { name: quote(m.name), times: trn(m.times, '{n} vez', '{n} veces') })).join(tr(' y '))
    return { id: g.id, title: g.title, targetDate: g.targetDate, daysLeft: left, misses: missed, text: left ? trn(left, '{names} en {missDays} días y sostiene tu meta {title} (queda {left}). Si vence sin cumplirse: {g}.', '{names} en {missDays} días y sostiene tu meta {title} (quedan {left}). Si vence sin cumplirse: {g}.', { names, missDays: MISS_DAYS, title: quote(g.title), left: trn(left, '{n} día', '{n} días'), g: stake(g, ctx.stats) }) : tr('{names} en {missDays} días y sostiene tu meta {title} (vence hoy). Si vence sin cumplirse: {g}.', { names, missDays: MISS_DAYS, title: quote(g.title), g: stake(g, ctx.stats) }) }
  }).filter(Boolean)
}

// Puntos y puntaje de constancia. grade: la nota del ciclo en curso (o null). -> { points, met, failed, open, constancy }
export const profile = (ctx, grade = null) => ({ ...goalScore(ctx.goals, ctx.today), constancy: constancy(ctx.stats, ctx.goals, ctx.today, grade) })
export const constancyRule = () => tr('Promedio de tus últimos {months} meses cerrados, más {perGoal} por cada meta cumplida a tiempo en el último año (hasta {max}).', { months: CONSTANCY.months, perGoal: CONSTANCY.perGoal, max: CONSTANCY.max })

// Para el contexto de Dipas: las 5 que vencen antes, sin montos.
const MAX_ACTIVE = 5
export function activeGoals(ctx, clean = (s) => s) {
  return active(ctx).slice(0, MAX_ACTIVE).map((g) => {
    const p = goalProgress(g, ctx)
    const missed = p.type === 'habits' ? misses(g, ctx) : []
    return {
      titulo: clean(g.title, 60), tipo: p.type === 'saving' ? 'ahorro' : 'hábitos', fecha_limite: g.targetDate, dias_restantes: daysLeft(g, ctx.today), avance: p.pct,
      ...(p.links ? { habitos: p.links.map((l) => ({ nombre: clean(l.name, 40), ...(l.gone ? { eliminado: true } : {}), fallos_7_dias: missed.find((m) => m.id === l.id)?.times || 0 })) } : {}),
      si_vence: stake(g, ctx.stats),
    }
  })
}
