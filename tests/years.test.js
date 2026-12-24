// Cambio de año: resumen que se abre el 31 de diciembre, archivado automático sin borrar nada, veredicto y descarga.
import test from 'node:test'
import assert from 'node:assert/strict'
import { buildSummary, defaultYears, dueYear, markSeen, mergeYears, setYearOpen, validateYears, yearPrompt, yearVerdict } from '../src/lib/years.js'
import { createArchive, visibleFinance } from '../src/lib/yearArchive.js'
import { esc, yearReport } from '../src/lib/yearReport.js'
import { createYearActions } from '../src/lib/yearActions.js'
import { buildDoc } from '../src/lib/cloud/document.js'
import { createLocal } from '../src/lib/cloud/local.js'
import { closeMonth, defaultStats, monthStats, shiftDay } from '../src/lib/stats.js'
import { financeStats } from '../src/lib/financeStats.js'
import { createGoal, defaultGoals, settleGoal } from '../src/lib/goals.js'
import { parseRate } from '../src/lib/fx.js'

const range = (from, to) => { const out = []; for (let k = from; k <= to; k = shiftDay(k, 1)) out.push(k); return out }
const habits = [{ id: 'leer', name: 'Leer', freq: { type: 'daily' }, createdAt: '2026-10-01' }, { id: 'gym', name: 'Gym', freq: { type: 'daily' }, createdAt: '2026-10-01' }]

function sample(over = {}) {
  const completions = Object.fromEntries(range('2026-10-01', '2027-01-20').map((d) => [d, d.slice(5, 7) === '12' ? ['leer'] : ['leer', 'gym']]))
  let goals = createGoal(defaultGoals(), { title: 'Curso', type: 'habits', habitIds: ['leer'], targetDate: '2026-12-20' }, { habits, today: '2026-10-01', now: 1 })
  goals = settleGoal(goals, goals.items[0].id, 'done', '2026-12-10', 2)
  goals = createGoal(goals, { title: 'Fondo', type: 'saving', amount: 99999999, targetDate: '2026-11-30' }, { today: '2026-10-01', now: 3 })
  const finance = {
    currency: 'PEN',
    extras: [{ id: 'a', amount: 100000, date: '2026-11-02', description: 's' }, { id: 'u', amount: 37500, date: '2026-12-02', description: 'usd', fx: { amount: 10000, currency: 'USD', rate: parseRate('3.75') } }, { id: 'b', amount: 100000, date: '2027-01-02', description: 's' }],
    expenses: [{ id: 'c', amount: 60000, date: '2026-11-05', block: 'needs' }, { id: 'd', amount: 10000, date: '2027-01-05', block: 'needs' }],
  }
  return buildDoc({ habits: { habits, completions }, finance, stats: defaultStats(), goals, ...over })
}

// ---------- Qué toca hoy ----------

test('resumen anual: se abre solo el 31 de diciembre, una vez, y avisa para descargar hasta el 5 de enero', () => {
  const doc = sample()
  const at = (today, years = doc.years) => { const p = yearPrompt({ ...doc, years }, today); return p && [p.year, p.show, p.notice, p.daysLeft] }
  assert.equal(at('2026-12-30'), null) // 2025 no tiene datos
  assert.deepEqual(at('2026-12-31'), [2026, true, 'download', 6])
  assert.deepEqual(at('2027-01-05'), [2026, true, 'download', 1])
  assert.deepEqual(at('2027-01-06'), [2026, true, 'archived', 0])
  const seen = markSeen(doc.years, 2026, 'summary', '2026-12-31')
  assert.deepEqual(at('2027-01-01', seen), [2026, false, 'download', 5])
  const saved = markSeen(seen, 2026, 'saved', '2027-01-01')
  assert.deepEqual(at('2027-01-02', saved), [2026, false, '', 4])
  assert.deepEqual(at('2027-01-06', saved), [2026, false, 'archived', 0])
  assert.deepEqual(at('2027-01-07', markSeen(saved, 2026, 'archived', '2027-01-06')), [2026, false, '', 0])
})

test('abrir la app semanas o años después, y con el reloj adelantado', () => {
  const doc = sample()
  assert.deepEqual([yearPrompt(doc, '2027-02-20').show, yearPrompt(doc, '2027-02-20').notice], [true, 'archived'])
  assert.equal(yearPrompt(doc, '2027-09-01'), null) // ya no se abre nada solo
  assert.equal(dueYear('2029-05-05'), 2028)
  assert.equal(yearPrompt(doc, '2029-01-02'), null) // 2028 sin datos
  // Visto con el reloj en 2030: al volver a la fecha real no cuenta.
  const ahead = markSeen(doc.years, 2026, 'summary', '2030-01-01')
  assert.equal(yearPrompt({ ...doc, years: ahead }, '2026-12-31').show, true)
  assert.equal(markSeen(ahead, 2026, 'summary', '2026-12-31').seen[2026].summary, '2026-12-31')
})

// ---------- Archivado ----------

test('desde el 6 de enero el detalle del año anterior se archiva: se oculta y no se borra ni se mueve nada', () => {
  const doc = sample()
  const frozen = JSON.stringify(doc)
  const at = (today, years = doc.years, stats = doc.stats) => createArchive({ stats, years, today })
  for (const today of ['2026-12-31', '2027-01-05']) assert.equal(at(today).hidden('finance', '2026-12-31'), 0)
  for (const today of ['2027-01-06', '2027-03-20', '2028-01-05']) {
    const a = at(today)
    assert.deepEqual([a.year, a.hidden('habits', '2026-12-31'), a.hidden('finance', '2026-11-05'), a.hidden('habits', '2027-01-01')], [2026, 2026, 2026, 0])
  }
  assert.deepEqual([at('2030-01-10').year, at('2030-01-10').hidden('finance', '2027-05-05'), at('2030-01-10').hidden('finance', '2026-11-05')], [2029, 2027, 2026])
  assert.equal(at('2027-01-05').hidden('finance', '2026-11-05'), 0) // reloj adelantado y devuelto: vuelve a verse
  const list = visibleFinance(doc.finance, at('2027-01-06'))
  assert.deepEqual([list.expenses.map((x) => x.id), list.extras.map((x) => x.id)], [['d'], ['b']])
  assert.equal(visibleFinance(doc.finance, at('2026-12-31')), doc.finance)
  assert.equal(JSON.stringify(doc), frozen)
  assert.deepEqual(doc.habits.habits.map((h) => h.id), ['leer', 'gym'])
})

test('archivar no cambia notas, rachas, saldos ni el resumen: se calculan con todo', () => {
  const doc = sample()
  const day = '2027-01-05'
  const after = '2027-01-06'
  const m = (today) => monthStats(doc.habits.habits, doc.habits.completions, doc.stats, today)
  assert.equal(m(after).streak, m(day).streak + 1)
  const summary = (today) => buildSummary(doc, 2026, today, 0)
  assert.deepEqual(summary(after), summary(day))
  assert.equal(financeStats(doc.finance, doc.stats, after, doc.goals).income, 100000)
  // Un mes de diciembre sin cerrar todavía se puede cerrar con el año archivado.
  assert.equal(closeMonth(doc.stats, { ...doc.habits, goals: doc.goals, today: after }, '2026-12').closings['2026-12'].pct, 50)
})

test('día de cierre propio: el ciclo de enero queda entero a la vista', () => {
  const doc = sample({ stats: { ...defaultStats(), closingDay: 15, closingDayAt: 1 } })
  const a = createArchive({ stats: doc.stats, years: doc.years, today: '2027-01-10' })
  assert.deepEqual([a.hidden('habits', '2026-12-15'), a.hidden('habits', '2026-12-16'), a.hidden('finance', '2026-11-30'), a.hidden('finance', '2026-12-01')], [2026, 0, 2026, 0])
  const next = createArchive({ stats: doc.stats, years: doc.years, today: '2028-01-10' })
  assert.equal(next.hidden('habits', '2026-12-20'), 2027) // se archiva con el año siguiente
})

test('reabrir un año lo devuelve a las vistas; volver a archivarlo también es reversible', () => {
  const doc = sample()
  assert.throws(() => setYearOpen(doc.years, 2026, true, '2027-01-05'), /aún no se archiva/)
  const open = setYearOpen(doc.years, 2026, true, '2027-01-10', 5)
  const a = createArchive({ stats: doc.stats, years: open, today: '2027-01-10' })
  assert.deepEqual([a.hidden('finance', '2026-11-05'), a.isOpen(2026), a.archived(2026), a.hiddenTo('finance')], [0, true, false, '2025-12-31'])
  const shut = setYearOpen(open, 2026, false, '2027-01-11', 6)
  assert.equal(createArchive({ stats: doc.stats, years: shut, today: '2027-01-11' }).hidden('finance', '2026-11-05'), 2026)
  for (const [x, y] of [[open, shut], [shut, open]]) assert.equal(mergeYears(x, y).open[2026].on, false) // manda lo último
  const [s1, s2] = [markSeen(defaultYears(), 2026, 'summary', '2027-01-01'), markSeen(defaultYears(), 2026, 'saved', '2027-01-02')]
  assert.deepEqual(mergeYears(s1, s2), mergeYears(s2, s1))
  assert.deepEqual(mergeYears(s1, s2).seen[2026], { summary: '2027-01-01', saved: '2027-01-02' })
  assert.deepEqual(validateYears({ summaries: {} }), { summaries: {} }) // sin avisos no se añade ningún campo
})

// ---------- Contenido ----------

test('resumen: promedio, racha máxima, metas cumplidas y falladas, balance y veredicto', () => {
  const s = buildSummary(sample(), 2026, '2027-01-03', 0)
  assert.deepEqual(s.habits.months.map((m) => [m.month, m.pct, m.live]), [['2026-10', 100, true], ['2026-11', 100, true], ['2026-12', 50, true]])
  assert.deepEqual([s.habits.avg, s.habits.best], [83, 61]) // octubre y noviembre completos
  assert.deepEqual([s.goals.met, s.goals.failed, s.goals.points], [1, 1, 100])
  assert.deepEqual([s.finance.income, s.finance.spent, s.finance.net], [137500, 60000, 77500])
  assert.deepEqual(s.finance.currencies.map((c) => [c.currency, c.net]), [['PEN', 40000], ['USD', 10000]])
  const v = yearVerdict(s)
  assert.equal(v.score, s.closeness)
  assert.ok(v.title && v.text && v.tips.length)
  assert.deepEqual(yearVerdict(validateYears({ summaries: { 2026: s } }).summaries[2026]), v) // igual con la copia guardada
  const empty = yearVerdict(buildSummary(buildDoc({}), 2026, '2026-12-31', 0))
  assert.deepEqual([empty.score, empty.tips.length], [null, 1])
})

test('descarga imprimible: todo escapado, sin scripts ni recursos externos, ni notas ni diario', () => {
  const evil = '<img src=x onerror=alert(1)>"\'`&</title><script>alert(2)</script>'
  const doc = sample({
    habits: { habits: [{ ...habits[0], name: evil }], completions: { '2026-12-01': ['leer'] } },
    finance: { currency: 'PEN', extras: [{ id: 'a', amount: 1000, date: '2026-12-01', description: evil }], expenses: [{ id: 'b', amount: 500, date: '2026-12-02', block: 'wants', tag: '<b>x' }] },
    goals: createGoal(defaultGoals(), { title: evil, type: 'habits', habitIds: ['leer'], targetDate: '2026-12-05' }, { habits: [{ ...habits[0], name: evil }], today: '2026-12-01', now: 1 }),
    notes: { notes: [{ id: 'n', title: 'NOTASECRETA' }], journal: { '2026-12-01': { good: 'DIARIOSECRETO' } } },
  })
  const map = new Map()
  const store = { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => { map.set(k, String(v)) }, removeItem: (k) => map.delete(k), key: (i) => [...map.keys()][i], get length() { return map.size } }
  const local = createLocal(store, () => {})
  local.write(doc)
  const { name, text, type } = createYearActions({ local, today: () => '2026-12-31' }).report(2026)
  assert.deepEqual([name, type.split(';')[0]], ['atomdip-resumen-2026.html', 'text/html'])
  const tags = [...text.matchAll(/<\/?([a-z!][\w-]*)/gi)].map((m) => m[1].toLowerCase())
  assert.deepEqual([...new Set(tags)].filter((t) => !['!doctype', 'html', 'head', 'meta', 'title', 'style', 'body', 'h1', 'h2', 'p', 'ul', 'li', 'table', 'tr', 'td'].includes(t)), [])
  assert.ok(text.includes(esc(evil)))
  assert.ok(!text.includes('<img') && !text.includes('<script'))
  assert.match(text, /default-src 'none'/)
  assert.ok(!/SECRET|https?:|href|src=x onerror=alert\(1\)>/.test(text))
  assert.equal(esc(null), '')
  assert.match(yearReport(buildSummary(buildDoc({}), 2026, '2026-12-31', 0)), /Un año sin registro/)
})
