// Estadísticas de Finanzas (lógica pura, en centavos). Misma arquitectura que las de Hábitos: mismos periodos y
// día de cierre (periods.js), mismos tramos y cierres que son una copia. Se guardan junto a los de Hábitos
// (`financeClosings`, en stats.js) y no dependen de ellos.
//
// CUMPLIMIENTO de un ciclo, con I = ingresos del ciclo y lo asignado a cada bloque según tus porcentajes:
//    desvío = exceso en Necesidades + exceso en Gustos + lo que faltó en Ahorro / Inversión
//    nota   = (I − desvío) / I, entre 0 y 100 (100 solo si no hay desvío)
//  - Lo que falta en Ahorro solo resta cuando el ciclo ya terminó: antes aún se puede apartar.
//  - Ahorrar de más no resta. Se cuenta lo registrado: apartar dinero es registrarlo en ese bloque.
//  - Una meta de ahorro que vence sin cumplirse resta 10 puntos en el ciclo de su fecha límite (goals.js).
//  - Sin ingresos o sin gastos registrados no hay nota (null), que no es 0 % ni 100 %.
//
// RACHA. Ciclos terminados seguidos sin exceso en Necesidades ni Gustos y sin gastar más de lo que entró. Un
// ciclo sin nota ni suma ni rompe; que falte ahorro tampoco la rompe (ya baja la nota). El ciclo en curso no cuenta.
//
// Los gastos sí se pueden editar con fecha pasada (la regla de solo lectura es de los hábitos): un ciclo sin
// cerrar se recalcula al momento; uno cerrado conserva su copia hasta que se recalcule a propósito.
import { isValidKey } from './dates.js'
import { BLOCKS, isValidCurrency, MAX_CENTS, periodSummary } from './finance.js'
import { allocate, isValidSplit, splitOf, SPLIT_KEYS } from './budgetSplit.js'
import { wantsDebtSpent } from './debts.js'
import { goalsPenalty, goalStats, validateRows } from './goals.js'
import { closingAdvice, validateAdvice } from './plans.js'
import { cap, dayText, isMonth, monthName, periodAt, periodOf, rangeOf, shiftDay, shiftMonth } from './periods.js'
import { tr } from './i18n.js'

const PENDING_MONTHS = 12
const MAX_CYCLES = 120
export const blockLabel = (id) => BLOCKS.find((b) => b.id === id).label

// stats de Hábitos -> lo mismo con los cierres de Finanzas, para periods.js.
export const own = (stats) => ({ closingDay: stats.closingDay, closings: stats.financeClosings || {} })

// Lo único que decide la nota. spent: { needs, wants, savings } en centavos.
// -> { pct, blocks: [{ id, assigned, spent, over, short }], deviation, clean }
export function score(income, split, spent, finished) {
  const alloc = allocate(income, split)
  const blocks = SPLIT_KEYS.map((id) => {
    const diff = spent[id] - alloc[id]
    return { id, assigned: alloc[id], spent: spent[id], over: id === 'savings' ? 0 : Math.max(0, diff), short: id === 'savings' ? Math.max(0, -diff) : 0 }
  })
  const over = blocks.reduce((a, b) => a + b.over, 0)
  const deviation = over + (finished ? blocks.reduce((a, b) => a + b.short, 0) : 0)
  const total = SPLIT_KEYS.reduce((a, id) => a + spent[id], 0)
  const pct = income <= 0 || !total ? null : !deviation ? 100 : Math.max(0, Math.min(99, Math.round(((income - deviation) / income) * 100)))
  return { pct, blocks, deviation, clean: !over && total <= income }
}

const less = (pct, rows) => (pct == null ? null : Math.max(0, pct - goalsPenalty(rows)))

// Un ciclo calculado ahora con los movimientos actuales. tags: las etiquetas que más pesan en cada bloque.
// goals: metas resueltas (opcional). La nota ya las descuenta: { goals: filas, goalPenalty }.
// debt: lo que se fue de Gustos en abonos a deudas de consumo. Ya está dentro de Gustos: no se suma ni se resta otra vez.
export function cycleStats(finance, period, today, goals) {
  const s = periodSummary(finance, period, today)
  const finished = period.end < today
  const r = score(s.total, s.split, Object.fromEntries(s.blocks.map((b) => [b.id, b.spent])), finished)
  const top = (id) => {
    const by = new Map()
    for (const e of s.expenses) if (e.block === id && e.tag) by.set(e.tag, (by.get(e.tag) || 0) + e.amount)
    return [...by].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 2).map(([tag, amount]) => ({ tag, amount }))
  }
  const g = goalStats(goals, period, today, 'saving')
  return { ...period, finished, income: s.total, split: s.split, currency: finance.currency, debt: wantsDebtSpent(s.expenses), ...r, pct: less(r.pct, g.rows), goals: g.rows, goalPenalty: g.penalty, blocks: r.blocks.map((b) => ({ ...b, tags: top(b.id) })) }
}

const firstDate = (f) => [...f.incomes, ...f.extras, ...f.expenses].reduce((a, x) => (!a || x.date < a ? x.date : a), '')

// Racha de ciclos hasta el de `month` incluido. Usa la copia de los que ya están cerrados.
function runTo(finance, stats, month, today, live = null) {
  const o = own(stats)
  const first = firstDate(finance)
  let n = 0
  for (let i = 0, m = month; i < MAX_CYCLES; i++, m = shiftMonth(m, -1)) {
    const closed = m === live ? null : o.closings[m]
    const p = periodOf(m, o)
    if (!closed && (!first || p.end < first)) {
      if (Object.keys(o.closings).some((x) => x < m)) continue
      break
    }
    const c = closed ? { ...closed, clean: isClean(closed) } : cycleStats(finance, p, today)
    if (c.pct == null) continue
    if (!c.clean) break
    n++
  }
  return n
}
const isClean = (c) => score(c.income, c.split, spentOf(c), true).clean
const spentOf = (c) => Object.fromEntries(c.blocks.map((b) => [b.id, b.spent]))

// RACHA FINANCIERA, en días. Un día terminado suma si, hasta ese día, el ciclo sigue dentro de lo asignado en Necesidades y en
// Gustos y no se gastó más de lo que entró en él. El día en que se pasa, la racha vuelve a 0 y no suma más hasta el ciclo siguiente.
//  - No registrar nada no la alarga: un día solo suma con ingresos en el ciclo y algún movimiento anotado a mano (no los
//    automáticos) en los últimos EVIDENCE_DAYS días. Si no, queda en pausa: ni suma ni rompe.
//  - Que falte ahorro no la rompe: eso ya baja la nota.
//  - Un ciclo cerrado usa los porcentajes que tenía entonces. Si se corrige un movimiento, se recalcula.
// -> { current, best }
export const EVIDENCE_DAYS = 7
export function controlStreak(finance, stats, today) {
  const o = own(stats)
  const carry = finance.purged?.run
  let current = carry?.streak || 0
  let best = Math.max(carry?.best || 0, current)
  const byDay = new Map()
  const manual = new Set()
  const add = (x, kind) => {
    if (x.date > today) return
    const d = byDay.get(x.date) || { income: 0, needs: 0, wants: 0, savings: 0 }
    d[kind] += x.amount
    byDay.set(x.date, d)
    if (!x.ruleId) manual.add(x.date)
  }
  for (const x of [...finance.incomes, ...finance.extras]) add(x, 'income')
  for (const x of finance.expenses) add(x, x.block)
  const first = [...byDay.keys()].reduce((a, k) => (!a || k < a ? k : a), '')
  if (!first) return { current, best }
  const last = periodAt(today, o).month
  let m = periodAt(first, o).month
  for (const min = shiftMonth(last, -MAX_CYCLES); m <= last; m = shiftMonth(m, 1)) {
    if (m < min) continue
    const p = periodOf(m, o)
    const list = [...byDay].filter(([k]) => k >= p.start && k <= p.end)
    const income = list.reduce((a, [, d]) => a + d.income, 0)
    if (income <= 0) continue
    const alloc = allocate(income, o.closings[m]?.split || splitOf(finance))
    const sum = { needs: 0, wants: 0, savings: 0 }
    let seen = 0 // días desde el último movimiento a mano
    for (let i = 1; i < EVIDENCE_DAYS && !seen; i++) if (manual.has(shiftDay(p.start, -i))) seen = i
    for (let k = p.start, from = seen ? EVIDENCE_DAYS - seen : 0; k <= p.end && k <= today; k = shiftDay(k, 1)) {
      const d = byDay.get(k)
      if (d) for (const id of SPLIT_KEYS) sum[id] += d[id]
      if (sum.needs > alloc.needs || sum.wants > alloc.wants || sum.needs + sum.wants + sum.savings > income) { current = 0; break }
      if (manual.has(k)) from = EVIDENCE_DAYS
      if (from > 0 && k < today) best = Math.max(best, ++current)
      from--
    }
  }
  return { current, best }
}

// Todo lo que muestran Estadísticas y Dipas. due: el último ciclo terminado, si falta cerrarlo.
export function financeStats(finance, stats, today, goals) {
  const o = own(stats)
  const period = periodAt(today, o)
  const pending = []
  for (let i = 1; i <= PENDING_MONTHS; i++) {
    const p = periodOf(shiftMonth(period.month, -i), o)
    if (o.closings[p.month]) continue
    const c = cycleStats(finance, p, today, goals)
    if (c.pct != null) pending.push(c)
  }
  const prev = shiftMonth(period.month, -1)
  const last = Object.keys(o.closings).sort().at(-1)
  return {
    today, period, ...cycleStats(finance, period, today, goals),
    streak: runTo(finance, stats, prev, today),
    pending, due: pending[0]?.month === prev ? pending[0] : null, last: last ? o.closings[last] : null, closings: o.closings, closingDay: stats.closingDay,
  }
}

// Bloques que bajan la nota, de mayor a menor: [{ id, label, amount, over }]. Vale para un ciclo y para un cierre.
export function weakBlocks(c, finished = c.finished ?? true) {
  return score(c.income, c.split, spentOf(c), finished).blocks
    .map((b) => ({ id: b.id, label: blockLabel(b.id), over: b.over > 0, amount: b.over || (finished ? b.short : 0) }))
    .filter((b) => b.amount > 0).sort((a, b) => b.amount - a.amount)
}

// Cierra un ciclo, o lo recalcula si force es true. -> stats nuevo, o lanza Error legible.
export function closeFinanceMonth(stats, { finance, today, goals }, month, { force = false, now = Date.now() } = {}) {
  if (!isMonth(month)) throw new Error(tr('Ese mes no es válido.'))
  const o = own(stats)
  const old = o.closings[month]
  const p = periodOf(month, o)
  const name = monthName(month)
  if (old && !force) throw new Error(tr('{name} ya está cerrado en Finanzas con {pct} %.', { name: cap(name), pct: old.pct }))
  if (p.end >= today) throw new Error(tr('El periodo de {name} termina el {end}: se puede cerrar desde el {end2}.', { name, end: dayText(p.end), end2: dayText(shiftDay(p.end, 1)) }))
  if (finance.purged && p.start <= finance.purged.to) throw new Error(old ? tr('El detalle de {name} se borró: su cierre ya no se puede recalcular.', { name }) : tr('El detalle de {name} se borró: ya no se puede cerrar.', { name }))
  const c = cycleStats(finance, p, today, goals)
  if (c.pct == null) throw new Error(old ? tr('En {name} faltan ingresos o gastos registrados: se conserva el cierre que tenías.', { name }) : tr('En {name} faltan ingresos o gastos registrados: queda sin nota.', { name }))
  const closing = {
    month, start: p.start, end: p.end, income: c.income, split: splitOf(finance), currency: c.currency, blocks: c.blocks.map(({ id, spent }) => ({ id, spent })), debt: c.debt,
    ...(goals ? { goals: c.goals } : {}), advice: closingAdvice('finance', c), streak: runTo(finance, stats, month, today, month), closedAt: old?.closedAt ?? now, ...(old ? { recalculatedAt: now, was: old.was ?? old.pct } : {}),
  }
  return { ...stats, financeClosings: { ...o.closings, [month]: validateFinanceClosing(month, closing) } }
}

const cents = (n) => (Number.isSafeInteger(n) && n >= 0 && n <= MAX_CENTS * 100 ? n : null)
const time = (n) => (Number.isSafeInteger(n) && n > 0 ? n : 0)

// La copia guarda ingresos, porcentajes de entonces y gastado; lo asignado y la nota salen siempre de ahí.
export function validateFinanceClosing(month, c) {
  if (!isMonth(month) || !c || typeof c !== 'object' || !isValidKey(c.start) || !isValidKey(c.end) || c.end.slice(0, 7) !== month) return null
  if (c.start > `${month}-01` || c.start <= `${shiftMonth(month, -1)}-01`) return null
  const income = cents(c.income)
  const spent = Object.fromEntries(SPLIT_KEYS.map((id) => [id, cents((Array.isArray(c.blocks) ? c.blocks : []).find((b) => b?.id === id)?.spent)]))
  if (!income || Object.values(spent).includes(null) || !isValidSplit(c.split) || !isValidCurrency(c.currency)) return null
  const { needs, wants, savings } = c.split
  const split = { needs, wants, savings }
  const { pct: raw, blocks } = score(income, split, spent, true)
  if (raw == null) return null
  const goals = validateRows(c.goals)
  const pct = less(raw, goals)
  const recalculatedAt = time(c.recalculatedAt)
  const debt = Math.min(cents(c.debt) || 0, spent.wants)
  return {
    month, start: c.start, end: c.end, pct, range: rangeOf(pct).id, income, split, currency: c.currency, blocks: blocks.map(({ id, assigned, spent: s }) => ({ id, assigned, spent: s })),
    streak: Number.isInteger(c.streak) && c.streak >= 0 && c.streak <= MAX_CYCLES ? c.streak : 0, closedAt: time(c.closedAt), ...(debt ? { debt } : {}),
    ...(Array.isArray(c.goals) ? { goals } : {}), ...(Array.isArray(c.advice) ? { advice: validateAdvice(c.advice) } : {}),
    ...(recalculatedAt ? { recalculatedAt, was: Number.isInteger(c.was) && c.was >= 0 && c.was <= 100 ? c.was : pct } : {}),
  }
}
