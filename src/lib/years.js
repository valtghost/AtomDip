// Resumen anual (lógica pura). Mientras el año conserva su detalle se calcula al momento; al archivarlo (purge.js) se
// guarda una copia aquí, que ya no cambia. Se sincroniza y entra en los respaldos.
import { byCurrency, isValidCurrency, MAX_CENTS } from './fx.js'
import { goalStats } from './goals.js'
import { isMonth } from './periods.js'
import { isQuitKind } from './quit.js'
import { periodStats, streaks } from './stats.js'

export const MAX_ITEMS = 30
const MAX_TAGS = 12
const MAX_SUMMARIES = 50

export const isYear = (y) => Number.isInteger(y) && y >= 2000 && y <= 2200
export const defaultYears = () => ({ summaries: {} })

// Calendario del resumen: se puede ver y descargar desde el 31 de diciembre; archivar, después del 5 de enero.
export const summaryFrom = (year) => `${year}-12-31`
export const purgeFrom = (year) => `${year + 1}-01-06`
// Año del que toca hablar hoy: el que termina (31 dic) o el anterior.
export const dueYear = (today) => { const y = Number(today.slice(0, 4)); return today >= summaryFrom(y) ? y : y - 1 }

const inYear = (year) => (x) => x.date.slice(0, 4) === String(year)

// doc: { habits: { habits, completions, archive?, slips?, purged? }, finance, stats, goals }
export function buildSummary({ habits: h, finance, stats, goals }, year, today, now = Date.now()) {
  const period = { start: `${year}-01-01`, end: `${year}-12-31` }
  const s = periodStats(h.habits, h.completions, period, today, h.archive, h.slips, { purged: h.purged })
  const months = Object.values(stats.closings).filter((c) => c.month.startsWith(`${year}-`)).map((c) => ({ month: c.month, pct: c.pct }))
  const [incomes, expenses] = [[...finance.incomes, ...finance.extras].filter(inYear(year)), finance.expenses.filter(inYear(year))]
  const sum = (list) => list.reduce((a, x) => a + x.amount, 0)
  const tags = new Map()
  for (const e of expenses) if (e.tag) tags.set(e.tag, (tags.get(e.tag) || 0) + e.amount)
  const by = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`)
    .map((month) => ({ month, income: sum(incomes.filter((x) => x.date.startsWith(month))), spent: sum(expenses.filter((x) => x.date.startsWith(month))) })).filter((m) => m.income || m.spent)
  const g = goalStats(goals, period, today)
  const n = (state) => g.rows.filter((r) => r.state === state).length
  return validateSummary(year, {
    at: now,
    habits: {
      done: s.done, total: s.total, months, best: Math.max(stats.best, streaks(h.habits, h.completions, today, today, h.archive, [], h.purged).settled),
      items: s.items.slice(0, MAX_ITEMS).map(({ name, kind, done, total }) => ({ name, kind, done, total })),
      quits: s.quits.slice(0, MAX_ITEMS).map(({ name, kind, used }) => ({ name, kind, used })), events: s.events,
    },
    finance: {
      currency: finance.currency, income: sum(incomes), spent: sum(expenses), months: by,
      blocks: Object.fromEntries(['needs', 'wants', 'savings'].map((b) => [b, sum(expenses.filter((e) => e.block === b))])),
      tags: [...tags].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, MAX_TAGS).map(([tag, amount]) => ({ tag, amount })),
      foreign: byCurrency([...incomes, ...expenses], finance.currency).by.filter((c) => c.currency !== finance.currency).slice(0, MAX_TAGS),
    },
    goals: { met: n('met'), late: n('late'), overdue: n('overdue'), dropped: n('dropped'), earned: g.earned },
  })
}

// ---------- Validación y unión ----------

const count = (n, max = 1e7) => (Number.isInteger(n) && n >= 0 && n <= max ? n : 0)
const cents = (n) => count(n, MAX_CENTS * 1000)
const text = (s, max = 120) => (typeof s === 'string' ? s.trim().slice(0, max) : '')
const list = (x, max, fn) => (Array.isArray(x) ? x : []).slice(0, max).map((i) => (i && typeof i === 'object' ? fn(i) : null)).filter(Boolean)
const tally = (x) => { const total = count(x?.total); return { done: Math.min(count(x?.done), total), total } }

function validateSummary(year, s) {
  if (!isYear(year) || !s || typeof s !== 'object') return null
  const [h, f, g] = [s.habits || {}, s.finance || {}, s.goals || {}]
  const month = (m) => isMonth(m) && m.startsWith(`${year}-`)
  const months = list(h.months, 12, (m) => (month(m.month) && Number.isInteger(m.pct) && m.pct >= 0 && m.pct <= 100 ? { month: m.month, pct: m.pct } : null))
  return {
    year, at: count(s.at, Number.MAX_SAFE_INTEGER),
    habits: {
      ...tally(h), months, avg: months.length ? Math.round(months.reduce((a, m) => a + m.pct, 0) / months.length) : null, best: count(h.best),
      items: list(h.items, MAX_ITEMS, (i) => (text(i.name) ? { name: text(i.name), kind: i.kind === 'carpeta' ? 'carpeta' : 'hábito', ...tally(i) } : null)),
      quits: list(h.quits, MAX_ITEMS, (q) => (text(q.name) && isQuitKind(q.kind) ? { name: text(q.name), kind: q.kind, used: count(q.used) } : null)),
      events: tally(h.events),
    },
    finance: {
      currency: isValidCurrency(f.currency) ? f.currency : 'PEN', income: cents(f.income), spent: cents(f.spent),
      blocks: Object.fromEntries(['needs', 'wants', 'savings'].map((b) => [b, cents(f.blocks?.[b])])),
      months: list(f.months, 12, (m) => (month(m.month) ? { month: m.month, income: cents(m.income), spent: cents(m.spent) } : null)),
      tags: list(f.tags, MAX_TAGS, (t) => (text(t.tag, 40) ? { tag: text(t.tag, 40), amount: cents(t.amount) } : null)),
      foreign: list(f.foreign, MAX_TAGS, (c) => (isValidCurrency(c.currency) ? { currency: c.currency, amount: cents(c.amount), base: cents(c.base), count: count(c.count) } : null)),
    },
    goals: { met: count(g.met), late: count(g.late), overdue: count(g.overdue), dropped: count(g.dropped), earned: count(g.earned) },
  }
}

export function validateYears(raw) {
  if (raw === undefined || raw === null) return defaultYears()
  const ok = (x) => x && typeof x === 'object' && !Array.isArray(x)
  if (!ok(raw) || (raw.summaries != null && !ok(raw.summaries))) throw new Error('Los resúmenes anuales no tienen un formato válido.')
  return { summaries: Object.fromEntries(Object.keys(raw.summaries || {}).sort().map((y) => [y, validateSummary(Number(y), raw.summaries[y])]).filter(([, s]) => s).slice(-MAX_SUMMARIES)) }
}

// Del mismo año, el más reciente; da igual el orden.
export function mergeYears(a, b) {
  const out = { ...a.summaries }
  for (const [y, s] of Object.entries(b.summaries)) {
    const mine = out[y]
    if (!mine || s.at > mine.at || (s.at === mine.at && JSON.stringify(s) > JSON.stringify(mine))) out[y] = s
  }
  return validateYears({ summaries: out })
}
