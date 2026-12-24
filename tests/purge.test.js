// Borrar el detalle de un año: solo con archivo descargado y confirmación, sin mover ninguna nota, racha ni saldo.
import test from 'node:test'
import assert from 'node:assert/strict'
import { habitHistory, archivedIn, confirmText, purgeStatus, purgeYear, restoreYear, yearView } from '../src/lib/purge.js'
import { cutsOf } from '../src/lib/yearArchive.js'
import { createYearActions, yearFile } from '../src/lib/yearActions.js'
import { buildDoc } from '../src/lib/cloud/document.js'
import { createLocal } from '../src/lib/cloud/local.js'
import { closeFinanceMonth, financeStats } from '../src/lib/financeStats.js'
import { closeMonth, monthStats, periodAt, shiftDay, shiftMonth, validateStats } from '../src/lib/stats.js'
import { quitsOn, quitStats } from '../src/lib/quit.js'
import { periodOf as moneyPeriod, periodSummary, validateFinance } from '../src/lib/finance.js'
import { createGoal, defaultGoals, savingProgress } from '../src/lib/goals.js'
import { mergeYears, validateYears } from '../src/lib/years.js'
import { fromKey } from '../src/lib/dates.js'
import { processRecurring } from '../src/lib/recurrence.js'
import { validateData } from '../src/lib/useStore.js'
import { digestOf } from '../src/lib/digest.js'
import { controlStreak } from '../src/lib/financeStats.js'
import { cleanStreak } from '../src/lib/quit.js'
import { habitRuns } from '../src/lib/stats.js'
import { consolidate, defaultProfile } from '../src/lib/profile.js'
import { earnedOf, habitHistory as history } from '../src/lib/progress.js'

const TODAY = '2027-01-20'
const Y = 2026
const days = (from, to) => { const out = []; for (let k = from; k <= to; k = shiftDay(k, 1)) out.push(k); return out }

// Año y pico de datos: diario, semanal, carpeta, editado a mitad de año, evento, dejar y moderar, y dinero cada mes.
function sample({ closingDay = 'last', close = true, today = TODAY } = {}) {
  const daily = { type: 'daily' }
  const habits = [
    { id: 'leer', name: 'Leer', freq: daily, createdAt: '2026-09-10' },
    { id: 'gym', name: 'Gym', freq: { type: 'weekly', days: [1, 3, 5] }, createdAt: '2026-09-10', since: '2026-11-05' },
    { id: 'cita', name: 'Dentista', freq: { type: 'once', date: '2026-10-07' }, createdAt: '2026-10-01' },
    { id: 'cita2', name: 'Revisión', freq: { type: 'once', date: '2027-01-12' }, createdAt: '2026-12-20' },
    { id: 'humo', name: 'Sin fumar', freq: daily, habitKind: 'quit_strict', createdAt: '2026-10-01' },
    { id: 'cafe', name: 'Café', freq: daily, habitKind: 'quit_limit', monthlyLimit: 4, maxMonthlyLimit: 8, createdAt: '2026-10-01' },
  ]
  const archive = [{ id: 'gym', name: 'Gym antes', freq: { type: 'weekly', days: [2] }, createdAt: '2026-09-10', to: '2026-11-04' }]
  const completions = Object.fromEntries(days('2026-09-10', today).filter((d) => d !== '2026-12-14').map((d) => [d, ['leer', 'gym', 'cita', 'cita2'].filter((id) => id === 'leer' || (id === 'gym' ? true : d === habits.find((h) => h.id === id).freq.date))]))
  const h = validateData({ habits, archive, completions, slips: { '2026-11-20': { humo: 1 }, '2026-12-29': { cafe: 2 }, '2027-01-08': { cafe: 1 } } })
  const months = ['2026-09', '2026-10', '2026-11', '2026-12', '2027-01']
  const finance = validateFinance({
    currency: 'PEN', budgetSplit: { needs: 50, wants: 30, savings: 20 }, tags: ['comida'],
    fixedExpenses: [{ id: 'luz', name: 'Luz', amount: 5000, block: 'needs', day: 3, active: true, startDate: '2026-09-01', lastProcessed: today }],
    extras: months.map((m, i) => ({ id: `x${i}`, amount: 100000, date: `${m}-02`, description: 'sueldo', createdAt: i })),
    expenses: months.flatMap((m, i) => [['needs', 45000], ['wants', 30000], ['savings', 20000]].map(([block, amount], j) => ({ id: `e${i}${j}`, amount, date: `${m}-1${j}`, block, tag: block === 'needs' ? 'comida' : '', createdAt: i }))),
  }, today)
  const goals = createGoal(createGoal(defaultGoals(), { title: 'Meta', type: 'habits', habitIds: ['leer'], targetDate: '2026-12-10' }, { habits, today: '2026-11-01', now: 1 }), { title: 'Fondo', type: 'saving', amount: 60000, targetDate: '2027-03-10' }, { today: '2026-11-01', now: 2 })
  let stats = validateStats({ closingDay, closingDayAt: 1 })
  if (close) for (const m of [...months.slice(0, 4)]) {
    try { stats = closeMonth(stats, { ...h, goals, today }, m, { now: 1 }) } catch (e) { if (!/sin nota|nada|programado/i.test(e.message)) throw e }
    try { stats = closeFinanceMonth(stats, { finance, today }, m, { now: 1 }) } catch (e) { if (!/faltan/.test(e.message)) throw e }
  }
  return buildDoc({ habits: h, finance, stats, goals, notes: { notes: [{ id: 'n', title: 'Nota' }], journal: { '2026-10-10': { good: 'antes' } } } })
}
const file = (doc, year = Y, today = TODAY) => yearFile(doc, year, today).text
const purge = (doc, over = {}) => purgeYear(doc, { year: Y, today: TODAY, file: file(doc), confirm: confirmText(Y), now: 5, ...over })

// Todo lo que el usuario ve a partir del corte.
function seen(doc, today) {
  const { habits: { slips = {}, ...h }, finance: f, stats, goals } = doc
  const now = periodAt(today, stats)
  const m = monthStats(h.habits, h.completions, stats, today, h.archive, slips, { goals, purged: h.purged })
  return {
    month: m, money: financeStats(f, stats, today), quits: quitStats(h.habits, slips, now, today, h.archive, h.purged?.quits),
    day: quitsOn(h.habits, h.archive, slips, today, today).map(({ h: { since, ...rest }, ...q }) => ({ ...q, h: rest })), summary: periodSummary(f, moneyPeriod('monthly', fromKey(today)), today), best: stats.best,
  }
}

test('nunca antes del 6 de enero, ni sin archivo, ni sin la confirmación exacta, ni con meses sin cerrar', () => {
  const doc = sample()
  const frozen = JSON.stringify(doc)
  assert.equal(purgeStatus(doc, Y, '2027-01-05').open, false)
  assert.equal(purgeStatus(doc, Y, '2027-01-06').ok, true)
  assert.throws(() => purge(doc, { today: '2027-01-05' }), /6 de enero/)
  assert.throws(() => purge(doc, { today: '2026-12-31' }), /6 de enero/)
  assert.throws(() => purge(doc, { year: 2027, confirm: 'BORRAR 2027' }), /6 de enero/)
  for (const confirm of [undefined, '', 'BORRAR', 'borrar 2026', 'BORRAR 2025', true]) assert.throws(() => purge(doc, { confirm }), /Escribe/)
  for (const f of [undefined, '', '{', file(doc).slice(0, -20), '{}', JSON.stringify({ app: 'atomdip' })]) assert.throws(() => purge(doc, { file: f }), /No se borró nada/)
  const open = sample({ close: false })
  assert.ok(purgeStatus(open, Y, TODAY).missing.habits.includes('2026-12'))
  assert.ok(purgeStatus(open, Y, TODAY).missing.finance.includes('2026-12'))
  assert.throws(() => purge(open), /cerrar todos los meses/)
  assert.throws(() => purge(purge(doc)), /No queda detalle/)
  assert.equal(JSON.stringify(doc), frozen)
})

test('el archivo tiene que contener todo lo que se borra: cualquier cambio posterior lo invalida', () => {
  const doc = sample()
  const text = file(doc)
  const edit = (fn) => { const d = structuredClone(doc); fn(d); return d }
  for (const d of [
    edit((x) => { x.finance.expenses[0].amount++ }), edit((x) => { x.finance.expenses[0].description = 'otra' }), edit((x) => { x.habits.completions['2026-12-14'] = ['leer'] }),
    edit((x) => { x.habits.slips['2026-11-20'].humo = 2 }), edit((x) => { x.finance.extras.push({ ...x.finance.extras[0], id: 'nuevo' }) }),
  ]) assert.throws(() => purge(d, { file: text }), /cambiaron/)
  // Lo de este año sí puede haber cambiado: no se borra.
  assert.ok(purge(edit((x) => { x.habits.completions[TODAY] = [] }), { file: text }))
  assert.throws(() => purge(doc, { file: file(doc, 2025) }), /anual de 2026/)
})

for (const closingDay of ['last', 1, 15, 28]) test(`al borrar no cambia nada de lo que sigue (cierre: ${closingDay})`, () => {
  const doc = sample({ closingDay })
  assert.deepEqual(purgeStatus(doc, Y, TODAY).missing, { habits: [], finance: [] })
  const out = purge(doc)
  assert.deepEqual(seen(out, TODAY), seen(doc, TODAY))
  const fund = (d) => savingProgress(d.goals.items.find((g) => g.type === 'saving'), d.finance, TODAY) // lo ahorrado antes del corte sigue contando
  assert.equal(fund(doc).saved, 60000)
  assert.deepEqual(fund(out), fund(doc))
  // Y sigue igual al terminar el ciclo de enero.
  const later = '2027-02-20'
  const { goals } = doc
  const close = (d) => { const s = closeMonth(d.stats, { ...d.habits, goals, today: later }, '2027-01', { now: 9 }); return closeFinanceMonth(s, { finance: d.finance, today: later }, '2027-01', { now: 9 }) }
  const [a, b] = [close(doc), close(out)]
  assert.deepEqual([b.closings, b.financeClosings], [a.closings, a.financeClosings])
  assert.deepEqual(seen({ ...out, stats: b }, later).month.streak, seen({ ...doc, stats: a }, later).month.streak)
  // Solo se fue lo anterior al corte.
  const cut = cutsOf(doc.stats, Y)
  assert.ok(Object.keys(out.habits.completions).every((k) => k > cut.habits))
  assert.ok([...out.finance.expenses, ...out.finance.extras].every((x) => x.date > cut.finance))
  assert.deepEqual([out.goals, out.notes, out.stats.closings, out.stats.financeClosings, out.finance.fixedExpenses, out.finance.tags], [doc.goals, doc.notes, doc.stats.closings, doc.stats.financeClosings, doc.finance.fixedExpenses, doc.finance.tags])
  assert.deepEqual(out.habits.habits.map((h) => h.id), ['leer', 'gym', 'cita2', 'humo', 'cafe'])
  // Estable al guardar, leer y pasar por la nube.
  assert.deepEqual(buildDoc(JSON.parse(JSON.stringify(out))), out)
})

test('corte: 31 de diciembre, o antes si el ciclo de enero empieza en diciembre; sin medio mes borrado', () => {
  assert.deepEqual(cutsOf(sample().stats, Y), { habits: '2026-12-31', finance: '2026-12-31' })
  assert.deepEqual(cutsOf(sample({ closingDay: 15 }).stats, Y), { habits: '2026-12-15', finance: '2026-11-30' })
})

test('lo borrado queda cerrado: ni se recalcula, ni se añade, ni lo rehacen los cargos fijos', () => {
  const out = purge(sample())
  assert.throws(() => closeMonth(out.stats, { ...out.habits, goals: out.goals, today: TODAY }, '2026-12', { force: true }), /borr/)
  assert.throws(() => closeFinanceMonth(out.stats, { finance: out.finance, today: TODAY }, '2026-12', { force: true }), /borró/)
  const back = { ...out.finance, fixedExpenses: out.finance.fixedExpenses.map((r) => ({ ...r, lastProcessed: '' })) }
  assert.ok(processRecurring(back, TODAY).expenses.every((x) => x.date > '2026-12-31'))
  // Un documento viejo no puede colar marcas anteriores.
  assert.equal(validateData({ ...out.habits, completions: { '2026-12-30': ['leer'], '2027-01-02': ['leer'] } }).completions['2026-12-30'], undefined)
})

test('resumen: se guarda al borrar, igual al que se veía, y ya no se recalcula con lo que queda', () => {
  const doc = sample()
  const live = yearView(doc, Y, TODAY)
  assert.deepEqual([live.finance.income, live.finance.spent, live.finance.tags], [400000, 380000, [{ tag: 'comida', amount: 180000 }]])
  assert.equal(live.goals.met, 0)
  assert.equal(live.goals.failed, 1)
  const out = purge(doc)
  assert.equal(archivedIn(out, Y), true)
  assert.deepEqual({ ...yearView(out, Y, TODAY), at: 0 }, live)
  assert.deepEqual(validateYears(JSON.parse(JSON.stringify(out.years))), out.years)
  const newer = { summaries: { 2026: { ...out.years.summaries[2026], at: 99 }, 2025: { ...live, year: 2025 } } }
  assert.deepEqual(mergeYears(out.years, newer), mergeYears(newer, out.years))
  assert.deepEqual(Object.keys(mergeYears(out.years, newer).summaries), ['2025', '2026'])
  assert.deepEqual(validateYears({ summaries: { x: live, 1900: live, 2026: 'x' } }), { summaries: {} })
  assert.throws(() => validateYears([]))
})

test('recuperar: con su archivo vuelve exactamente lo que había, conservando lo nuevo; con otro, no', () => {
  const doc = sample({ closingDay: 15 })
  const text = file(doc)
  const out = purge(doc, { file: text })
  const newer = structuredClone(out)
  newer.habits.completions['2027-01-20'] = []
  const back = restoreYear(newer, text)
  const sorted = (h) => ({ ...h, habits: [...h.habits].sort((a, b) => (a.id < b.id ? -1 : 1)) }) // lo recuperado va al final
  assert.deepEqual(sorted(back.habits), sorted(validateData({ ...doc.habits, completions: { ...doc.habits.completions, '2027-01-20': [] } })))
  const ids = (f) => [...f.expenses, ...f.extras, ...f.incomes].map((x) => x.id).sort()
  assert.deepEqual(ids(back.finance), ids(doc.finance))
  assert.equal(back.finance.purged, undefined)
  const other = JSON.parse(text)
  other.finance.expenses.find((x) => x.date < '2026-11-01').amount++
  assert.throws(() => restoreYear(out, JSON.stringify(other)), /No se cambió nada/)
  assert.throws(() => restoreYear(doc, text), /ningún año/)
})

test('dos años seguidos: la racha y los días sin registro se encadenan', () => {
  const out = purge(sample())
  const later = '2028-01-10'
  const more = { ...out, habits: validateData({ ...out.habits, completions: Object.fromEntries(days('2027-01-01', later).map((d) => [d, ['leer', 'gym', 'cita2']])) }) }
  let stats = more.stats
  for (let m = '2027-01'; m <= '2027-12'; m = shiftMonth(m, 1)) {
    stats = closeMonth(stats, { ...more.habits, goals: more.goals, today: later }, m, { now: 3 })
    try { stats = closeFinanceMonth(stats, { finance: more.finance, today: later }, m, { now: 3 }) } catch (e) { assert.match(e.message, /faltan/) }
  }
  const doc = { ...more, stats }
  const next = purgeYear(doc, { year: 2027, today: later, file: file(doc, 2027, later), confirm: 'BORRAR 2027', now: 6 })
  const view = (d) => { const s = seen(d, later); return [s.month.streak, s.month.best, s.quits] }
  assert.deepEqual(view(next), view(doc))
  assert.equal(next.habits.purged.prev.to, '2026-12-31')
  assert.deepEqual(Object.keys(next.years.summaries), ['2026', '2027'])
  assert.deepEqual(next.years.summaries[2026], out.years.summaries[2026])
})

function device(doc) {
  const map = new Map()
  const store = { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => { map.set(k, String(v)) }, removeItem: (k) => map.delete(k), key: (i) => [...map.keys()][i], get length() { return map.size } }
  const local = createLocal(store, () => {})
  local.write(doc)
  return { map, local }
}

test('acciones: sin cuenta funciona; con sesión sin sincronizar no borra; y no toca metas, notas ni claves', async () => {
  const { map, local } = device(sample())
  map.set('atomdip:dipas:v1', JSON.stringify({ settings: { v: 3, keys: { gemini: 'AIzaFAKE' } }, messages: [{ id: 'm', role: 'user', text: 'hola' }] }))
  const before = new Map(map)
  const at = (synced) => createYearActions({ local, today: () => TODAY, synced })
  assert.equal(at().view().year, Y)
  assert.deepEqual([at().view(Y).status.ok, at().view(Y).downloadable], [true, true])
  const { text, name } = at().file(Y)
  assert.equal(name, 'atomdip-anual-2026.json')
  assert.ok(!text.includes('AIzaFAKE') && !text.includes('hola'))
  const off = await at(async () => false).purge(Y, { file: text, confirm: 'BORRAR 2026' })
  assert.match(off.error, /sincronizar/)
  assert.equal((await at().purge(Y, { file: text, confirm: 'no' })).ok, false)
  assert.deepEqual(map, before)
  assert.deepEqual(await at().purge(Y, { file: text, confirm: 'BORRAR 2026' }), { ok: true })
  assert.deepEqual([...map.keys()].filter((k) => map.get(k) !== before.get(k)).sort(), ['atomdip:finance:v2', 'atomdip:v1', 'atomdip:years:v1'])
  assert.equal(at().view(Y).status.empty, true)
  assert.deepEqual(await at().restore(text), { ok: true })
  assert.equal(local.read().habits.purged, undefined)
  // El archivo también vale como respaldo normal.
  assert.ok(Object.keys(validateData(JSON.parse(text)).completions).length > 100)
})

test('archivo que no es de este año, de otra app o con el año como texto: no borra nada', () => {
  const doc = sample()
  const frozen = JSON.stringify(doc)
  assert.throws(() => purge(doc, { file: file(doc, 2025) }), /Ese no es el archivo anual de 2026\. No se borró nada\./)
  assert.throws(() => purge(doc, { file: JSON.stringify({ ...JSON.parse(file(doc)), app: 'otra' }) }), /Ese no es el archivo anual/)
  assert.throws(() => purge(doc, { file: JSON.stringify({ ...JSON.parse(file(doc)), annual: { ...JSON.parse(file(doc)).annual, year: '2026' } }) }), /Ese no es el archivo anual/)
  assert.throws(() => purge(doc, { file: JSON.stringify({ ...JSON.parse(file(doc)), annual: undefined }) }), /Ese no es el archivo anual/)
  assert.equal(JSON.stringify(doc), frozen)
})

test('un intento fallido nunca cambia el documento, y un año sin detalle no se puede borrar', () => {
  const doc = sample()
  const frozen = JSON.stringify(doc)
  const bad = [
    () => purge(doc, { today: '2027-01-05' }), () => purge(doc, { confirm: 'BORRAR 2026x' }), () => purge(doc, { file: '' }),
    () => purge(doc, { file: file(doc, 2025) }), () => purge(sample({ close: false })),
  ]
  for (const attempt of bad) assert.throws(attempt)
  assert.equal(JSON.stringify(doc), frozen)
  // Año 2025: no hay nada de ese año en la muestra.
  assert.equal(purgeStatus(doc, 2025, '2026-01-06').empty, true)
  assert.throws(() => purgeYear(doc, { year: 2025, today: '2026-01-06', file: file(doc, 2025, '2026-01-06'), confirm: confirmText(2025), now: 5 }), /No queda detalle de 2025/)
})

// Un año con datos de un solo lado: solo Finanzas o solo Hábitos.
const onlyFinance = (over = {}) => ({ ...sample(over), habits: validateData({ habits: [] }) })
const onlyHabits = (over = {}) => {
  const doc = sample(over)
  return { ...doc, finance: validateFinance({ currency: 'PEN' }, TODAY) }
}

test('solo Finanzas: borra solo los movimientos del año y deja Hábitos intacto', () => {
  const doc = onlyFinance()
  assert.equal(purgeStatus(doc, Y, TODAY).counts.marks, 0)
  assert.ok(purgeStatus(doc, Y, TODAY).counts.movements > 0)
  const out = purge(doc)
  const { purged: hMark, ...hRest } = out.habits
  assert.ok(hMark?.to) // la marca de Hábitos siempre se pone, aunque no tuviera datos
  assert.deepEqual(hRest, doc.habits)
  assert.equal(hMark.digest, digestOf(habitHistory(doc.habits, hMark.to)))
  assert.ok(out.finance.purged?.to)
  assert.equal(out.finance.expenses.some((x) => x.date <= out.finance.purged.to), false)
  assert.equal(out.finance.extras.some((x) => x.date <= out.finance.purged.to), false)
  assert.ok(out.finance.expenses.every((x) => x.date > out.finance.purged.to) || out.finance.expenses.length === 0)
  assert.ok(out.years.summaries[Y])
  assert.equal(JSON.stringify(out.goals), JSON.stringify(doc.goals))
  assert.equal(JSON.stringify(out.notes), JSON.stringify(doc.notes))
})

test('solo Finanzas: sin cerrar, con archivo de otro doc o antes del 6 de enero, no borra nada', () => {
  const open = onlyFinance({ close: false })
  assert.ok(purgeStatus(open, Y, TODAY).missing.finance.includes('2026-12'))
  assert.throws(() => purge(open), /cerrar todos los meses/)
  const doc = onlyFinance()
  const frozen = JSON.stringify(doc)
  assert.throws(() => purge(doc, { file: file(onlyHabits()) }), /Tus datos cambiaron|no se puede leer|No se borró nada/)
  assert.throws(() => purge(doc, { today: '2027-01-05' }), /6 de enero/)
  assert.equal(JSON.stringify(doc), frozen)
})

test('solo Hábitos: borra solo las marcas y el detalle del año, y conserva Finanzas', () => {
  const doc = onlyHabits()
  const s = purgeStatus(doc, Y, TODAY)
  assert.ok(s.counts.marks > 0)
  assert.equal(s.counts.movements, 0)
  const out = purge(doc)
  assert.ok(out.habits.purged?.to)
  assert.equal(Object.keys(out.habits.completions).some((k) => k <= out.habits.purged.to), false)
  assert.ok(Object.keys(out.habits.completions).some((k) => k > out.habits.purged.to))
  assert.equal(JSON.stringify(out.finance.expenses), JSON.stringify(doc.finance.expenses))
  assert.equal(JSON.stringify(out.finance.incomes), JSON.stringify(doc.finance.incomes))
  assert.ok(out.years.summaries[Y])
})

test('solo Hábitos: sin cerrar, con archivo de otro doc o antes del 6 de enero, no borra nada', () => {
  const open = onlyHabits({ close: false })
  assert.ok(purgeStatus(open, Y, TODAY).missing.habits.includes('2026-12'))
  assert.throws(() => purge(open), /cerrar todos los meses/)
  const doc = onlyHabits()
  const frozen = JSON.stringify(doc)
  assert.throws(() => purge(doc, { file: file(onlyFinance()) }), /Tus datos cambiaron|no se puede leer|No se borró nada/)
  assert.throws(() => purge(doc, { today: '2026-12-31' }), /6 de enero/)
  assert.equal(JSON.stringify(doc), frozen)
})

test('rachas del perfil: tras borrar un año siguen igual, y lo ganado también', () => {
  const doc = sample()
  const at = (d) => periodAt(d, doc.stats)
  const see = ({ habits: h, finance, stats }) => ({
    habit: habitRuns(h.habits, h.completions, TODAY, h.archive, h.purged?.runs), money: controlStreak(finance, stats, TODAY),
    clean: (({ current, best }) => ({ current, best }))(cleanStreak(h.habits, h.archive || [], h.slips || {}, at, TODAY, h.purged?.clean)),
  })
  const earn = (d, profile) => consolidate(profile, earnedOf(history({ ...d.habits, archive: d.habits.archive || [], slips: d.habits.slips || {}, stats: d.stats, today: TODAY })))
  const before = see(doc)
  const profile = earn(doc, defaultProfile())
  const after = purge({ ...doc, profile })
  assert.ok(before.habit.leer.streak > 7 && before.clean.best > 7 && profile.badges.reader)
  assert.deepEqual(see(after), before)
  assert.deepEqual(after.profile, profile)
  assert.deepEqual(earn(after, profile), profile)
  assert.deepEqual(buildDoc(JSON.parse(JSON.stringify(after))).habits.purged, after.habits.purged) // la marca sobrevive a guardarse
})
