// Perfil: curva de nivel, rachas y sus tramos, insignias, lo que se guarda (sin doble conteo) y la foto.
import { readFileSync } from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { dayXp, levelOf, MAX_DAY_XP, RANKS, rankOf, tierOf, TIERS, xpForLevel } from '../src/lib/level.js'
import { defaultFood } from '../src/lib/food.js'
import { BADGE_IDS, BADGES, BASE_IDS, focusBadges, focusRun, habitBadges, isGym, isReading, moneyBadges } from '../src/lib/badges.js'
import { addTimerDays, consolidate, defaultProfile, isPhoto, MAX_PHOTO_CHARS, mergeProfile, setPhoto, validateProfile } from '../src/lib/profile.js'
import { badgeList, earnedOf, habitHistory, habitStreaks, liveBadges, moneyHistory, pastOf, todayXp, totalXp } from '../src/lib/progress.js'
import { controlStreak } from '../src/lib/financeStats.js'
import { cleanStreak } from '../src/lib/quit.js'
import { createGoal, defaultGoals, settleGoal } from '../src/lib/goals.js'
import { cropCover, photoError } from '../src/lib/photo.js'
import { settle } from '../src/lib/timers.js'
import { applyDeleteMany, validateData } from '../src/lib/useStore.js'
import { validateFinance } from '../src/lib/finance.js'
import { periodAt, shiftDay, validateStats } from '../src/lib/stats.js'
import { buildDoc, changedSections, fingerprint, parseRow, toRow } from '../src/lib/cloud/document.js'

const TODAY = '2026-12-21'
const daily = { type: 'daily' }
const days = (from, to) => { const out = []; for (let k = from; k <= to; k = shiftDay(k, 1)) out.push(k); return out }
const stats = (x = {}) => validateStats({ closingDay: 'last', ...x })
const data = (habits, from, to, { skip = [], slips = {}, archive = [] } = {}) => validateData({ habits: habits.map((h) => ({ freq: daily, createdAt: from, ...h })), archive, slips, completions: Object.fromEntries(days(from, to).filter((d) => !skip.includes(d)).map((d) => [d, habits.map((h) => h.id)])) })
const ctx = (d, today = TODAY, st = stats()) => ({ ...d, archive: d.archive || [], slips: d.slips || {}, stats: st, today })
const sumDays = (h) => Object.values(h.xp).reduce((a, x) => a + (x.d || 0), 0)

test('curva: 150 · n^1,35 redondeado, acumulada, siempre creciente y cada nivel cuesta más que el anterior', () => {
  assert.deepEqual([0, 1, 2, 5, 10].map(xpForLevel), [0, 150, Math.round(150 * 2 ** 1.35), Math.round(150 * 5 ** 1.35), Math.round(150 * 10 ** 1.35)])
  for (let n = 2; n <= 200; n++) assert.ok(xpForLevel(n) - xpForLevel(n - 1) >= xpForLevel(n - 1) - xpForLevel(n - 2) - 1, String(n))
})

test('nivel: cambia justo en el límite y aguanta valores raros', () => {
  for (const n of [1, 2, 9, 34, 75, 300]) {
    assert.equal(levelOf(xpForLevel(n) - 1).level, n)
    assert.equal(levelOf(xpForLevel(n)).level, n + 1)
  }
  for (const x of [0, -5, NaN, undefined]) assert.deepEqual([levelOf(x).level, levelOf(x).pct], [1, 0])
  assert.equal(levelOf(1e12).level, 999)
  const l = levelOf(200)
  assert.deepEqual([l.from, l.into, l.need, l.to], [150, 50, xpForLevel(2) - 200, xpForLevel(2)])
})

test('marcos: los siete rangos en sus límites', () => {
  const at = { 1: 1, 4: 1, 5: 2, 9: 2, 10: 3, 19: 3, 20: 4, 34: 4, 35: 5, 49: 5, 50: 6, 74: 6, 75: 7, 400: 7 }
  for (const [n, id] of Object.entries(at)) assert.equal(rankOf(Number(n)).id, id, n)
  assert.equal(RANKS.length, 7)
})

test('emblema: los cuatro tramos en sus límites, con nombre y lo que falta', () => {
  const at = { 0: 0, 1: 1, 6: 1, 7: 2, 29: 2, 30: 3, 179: 3, 180: 4, 5000: 4 }
  for (const [n, id] of Object.entries(at)) assert.equal(tierOf(Number(n)).id, id, n)
  assert.deepEqual(tierOf(25).next, { name: 'Élite', days: 5 })
  assert.equal(tierOf(200).next, null)
  assert.deepEqual(TIERS.map((t) => t.name), ['Inicio', 'Constancia', 'Élite', 'Leyenda'])
  assert.deepEqual([tierOf(1).grow, tierOf(7).grow, tierOf(180).grow], [0, 0, 1])
})

test('XP de un día: por la parte cumplida, así que más hábitos no dan más', () => {
  assert.equal(dayXp({ done: 1, total: 1 }), 20)
  assert.equal(dayXp({ done: 40, total: 40 }), 20)
  assert.equal(dayXp({ done: 1, total: 2, streak: 200 }), 10) // sin día completo no hay extra de racha
  assert.equal(dayXp({ done: 0, total: 0, streak: 50 }), 0)
  assert.equal(dayXp({ done: 3, total: 3, streak: 180, clean: true }), MAX_DAY_XP)
})

test('XP: marcar y desmarcar hoy no acumula, y solo se consolidan los días terminados', () => {
  const d = data([{ id: 'a', name: 'Agua' }], '2026-12-15', TODAY)
  const h = habitHistory(ctx(d))
  assert.equal(sumDays(h), 6 * 20) // racha menor de 7
  assert.equal(h.streak, 6)
  const live = (completions) => todayXp({ habits: d.habits, completions, today: TODAY, streak: h.streak })
  assert.equal(live(d.completions), 22) // séptimo día: +2
  assert.equal(live({ ...d.completions, [TODAY]: [] }), 0)
  const p = consolidate(defaultProfile(), earnedOf(h))
  assert.equal(consolidate(p, earnedOf(h)), p) // repetir no suma ni crea otro objeto
})

test('la racha de la XP es la misma que la global', () => {
  const d = data([{ id: 'a', name: 'Agua' }, { id: 'h', name: 'Sin fumar', habitKind: 'quit_strict' }], '2026-11-01', TODAY, { skip: ['2026-11-20'], slips: { '2026-12-05': { h: 1 } } })
  const h = habitHistory(ctx(d))
  assert.equal(h.streak, 15)
  assert.equal(h.clean.current, 15)
  assert.equal(h.clean.best, 34)
})

test('racha limpia: moderar rompe solo al pasar el límite; hoy no cuenta hasta que acaba, pero una recaída sí', () => {
  const at = (d) => periodAt(d, stats())
  const h = [{ id: 'c', name: 'Café', freq: daily, habitKind: 'quit_limit', monthlyLimit: 2, maxMonthlyLimit: 4, createdAt: '2026-12-01' }]
  const run = (slips) => cleanStreak(h, [], slips, at, TODAY)
  assert.deepEqual([run({}).current, run({ '2026-12-10': { c: 2 } }).current], [20, 20])
  assert.equal(run({ '2026-12-10': { c: 3 } }).current, 10)
  assert.equal(run({ [TODAY]: { c: 3 } }).current, 0)
  assert.equal(cleanStreak([], [], {}, at, TODAY).active, false)
})

test('racha de hábito: cuenta las veces que tocaba, hoy pendiente no rompe y un hueco sí', () => {
  const d = validateData({ habits: [{ id: 'g', name: 'Gym', freq: { type: 'weekly', days: [0, 2] }, createdAt: '2026-12-01' }], completions: Object.fromEntries(['2026-12-02', '2026-12-07', '2026-12-14', '2026-12-16'].map((k) => [k, ['g']])) })
  const [r] = habitStreaks({ ...ctx(d) })
  assert.deepEqual([r.days, r.best], [2, 2]) // el 9 no se cumplió; hoy lunes, pendiente
})

const money = (expenses, extra = {}) => validateFinance({ currency: 'PEN', budgetSplit: { needs: 50, wants: 30, savings: 20 }, extras: [{ id: 'i', amount: 100000, date: '2026-11-01', description: 'sueldo', createdAt: 1 }], expenses: expenses.map(([date, amount, block, more], i) => ({ id: `e${i}`, amount, date, block, tag: '', createdAt: i, ...more })), ...extra }, TODAY)

test('racha financiera: no premia no registrar, se pausa sin movimientos y vuelve a 0 al pasarse', () => {
  assert.deepEqual(controlStreak(money([]), stats(), '2026-11-30'), { current: 7, best: 7 }) // un ingreso y nada más: 7 días y en pausa
  const every = days('2026-11-01', '2026-11-29').map((d) => [d, 1000, 'needs'])
  assert.equal(controlStreak(money(every), stats(), '2026-11-30').current, 29)
  assert.deepEqual(controlStreak(money([...every, ['2026-11-20', 30001, 'wants']]), stats(), '2026-11-30'), { current: 0, best: 19 })
  assert.deepEqual(controlStreak(validateFinance({ currency: 'PEN' }), stats(), TODAY), { current: 0, best: 0 })
})

test('reconoce lectura y gym por el nombre, sin confundirse', () => {
  for (const t of ['Leer 20 min', 'LECTURA', 'Lectura nocturna', 'Un libro al mes', 'Releer apuntes']) assert.ok(isReading(t), t)
  for (const t of ['Leer correos', 'Leer mensajes', 'Alegrarme', 'Elegir ropa', 'Pagar la librería']) assert.ok(!isReading(t), t)
  for (const t of ['Gym', 'Ir al gimnasio', 'Entrenar piernas', 'entrenamiento', 'Pesas', 'Musculación']) assert.ok(isGym(t), t)
  for (const t of ['Ejercicios de inglés', 'Entrenar al perro', 'Pesar la comida', 'Gimnasia mental']) assert.ok(!isGym(t), t)
})

test('Lector y Gym bro: ciclo entero, 85 % y al menos 8 veces; ni un mes a medias ni un nombre cambiado', () => {
  const got = (d, today = TODAY) => habitBadges(ctx(d, today))
  const leer = [{ id: 'l', name: 'Leer' }]
  assert.equal(got(data(leer, '2026-11-01', TODAY)).reader.on, '2026-11-30')
  assert.equal(got(data(leer, '2026-11-01', TODAY)).gym.on, '')
  assert.equal(got(data(leer, '2026-11-02', TODAY)).reader.on, '') // empezó con el ciclo ya abierto
  assert.equal(got(data(leer, '2026-11-01', '2026-11-30'), '2026-11-30').reader.on, '') // hoy aún no terminó
  assert.equal(got(data(leer, '2026-11-01', TODAY, { skip: days('2026-11-10', '2026-11-13') })).reader.on, '2026-11-30') // 26 de 30
  assert.equal(got(data(leer, '2026-11-01', TODAY, { skip: days('2026-11-10', '2026-11-14') })).reader.on, '') // 25 de 30
  assert.equal(got(data([{ id: 'g', name: 'Gym', freq: { type: 'weekly', days: [0] } }], '2026-11-01', TODAY)).gym.on, '') // 5 veces
  const renamed = { ...data(leer, '2026-11-01', TODAY), archive: [{ id: 'l', name: 'Agua', freq: daily, createdAt: '2026-11-01', to: '2026-11-15' }] }
  renamed.habits = [{ ...renamed.habits[0], since: '2026-11-16' }]
  assert.equal(got(renamed).reader.on, '')
})

test('una carpeta de rutinas: cuenta la subtarea que encaja', () => {
  const d = validateData({ habits: [{ id: 'f', name: 'Noche', freq: daily, createdAt: '2026-11-01', kind: 'folder', items: [{ id: 's1', name: 'Leer' }, { id: 's2', name: 'Apagar luces' }] }], completions: Object.fromEntries(days('2026-11-01', TODAY).map((k) => [k, ['s1']])) })
  if (d.habits[0].items) assert.equal(habitBadges(ctx(d)).reader.on, '2026-11-30')
})

test('Inquebrantable: 30 días terminados sin recaída; en un hábito a moderar no cuenta', () => {
  const quit = (habitKind, from, slips = {}) => habitBadges(ctx(data([{ id: 'h', name: 'Sin fumar', habitKind, ...(habitKind === 'quit_limit' ? { monthlyLimit: 1, maxMonthlyLimit: 2 } : {}) }], from, TODAY, { slips }))).unbreakable
  assert.equal(quit('quit_strict', '2026-11-21').on, '2026-12-20')
  assert.equal(quit('quit_strict', '2026-11-22').on, '')
  assert.deepEqual([quit('quit_strict', '2026-11-01', { '2026-12-01': { h: 1 } }).on, quit('quit_strict', '2026-11-01', { '2026-12-01': { h: 1 } }).value], ['2026-11-30', 19])
  assert.equal(quit('quit_limit', '2026-10-01').on, '')
})

test('Arquitecto: 14 días seguidos con un temporizador terminado; un hueco empieza de nuevo', () => {
  const list = days('2026-12-01', '2026-12-14')
  assert.equal(focusRun(list, TODAY).on, '2026-12-14')
  assert.equal(focusRun(list, '2026-12-14').on, '')
  assert.equal(focusRun(list.filter((d) => d !== '2026-12-07'), TODAY).on, '')
  assert.equal(focusBadges({ timers: days('2026-12-15', '2026-12-20'), today: TODAY }).architect.value, 6)
})

test('temporizadores: solo cuentan los que llegan a cero, una vez', () => {
  const end = new Date(2026, 11, 20, 10).getTime()
  const run = { status: 'running', duration: 900, day: '2026-12-20', endsAt: end }
  const r = settle({ a: run, b: { status: 'paused', duration: 900, day: '2026-12-20', left: 5 }, gone: run }, (id) => id !== 'gone', end + 1)
  assert.deepEqual(r.ended, [{ duration: 900, day: '2026-12-20' }])
  assert.deepEqual(settle(r.runs, () => true, end + 2).ended, [])
})

const goalMet = (goals, title, created, met, target = '2026-12-31') => { const g = createGoal(goals, { title, type: 'habits', habitIds: ['a'], targetDate: target }, { habits: [{ id: 'a', name: 'A', freq: daily }], today: created, now: 1 }); return settleGoal(g, g.items.find((x) => x.title === title).id, 'done', met, 2) }
test('Francotirador: tres metas a tiempo con trabajo detrás; crearlas y cumplirlas el mismo día no cuenta', () => {
  const empty = { finance: money([]), investments: { items: [] }, stats: stats(), today: TODAY }
  let goals = defaultGoals()
  for (const n of ['1', '2', '3']) goals = goalMet(goals, n, '2026-12-01', '2026-12-01')
  assert.equal(moneyBadges({ ...empty, goals }).sniper.value, 0)
  for (const [i, n] of ['4', '5', '6'].entries()) goals = goalMet(goals, n, '2026-11-01', `2026-12-1${i}`)
  assert.equal(moneyBadges({ ...empty, goals }).sniper.on, '2026-12-12')
  const h = moneyHistory({ ...empty, goals })
  assert.equal(Object.keys(h.goals).length, 3)
})

test('Economista: ciclo terminado dentro del 50/30/20, con ahorro y gastos anotados en 8 días', () => {
  const see = (expenses) => moneyBadges({ finance: money(expenses), investments: { items: [] }, goals: defaultGoals(), stats: stats(), today: TODAY }).economist
  const good = [...days('2026-11-02', '2026-11-09').map((d) => [d, 5000, 'needs']), ['2026-11-10', 30000, 'wants'], ['2026-11-11', 20000, 'savings']]
  assert.equal(see(good).on, '2026-11-30')
  assert.equal(see([...good, ['2026-11-12', 1, 'wants']]).on, '')
  assert.equal(see(good.filter((e) => e[2] !== 'savings')).on, '')
  assert.equal(see([['2026-11-10', 40000, 'needs'], ['2026-11-11', 20000, 'savings']]).on, '') // casi sin registrar
})

test('Inversor frío y Año de hierro', () => {
  const inv = (result, closedAt) => ({ items: [{ id: 'x', status: 'closed', closedAt, statusAt: new Date(`${closedAt}T12:00:00`).getTime(), finalSettlement: { cost: 100, returned: 100 + result, proceeds: 0, result } }] })
  const see = (investments) => moneyBadges({ finance: money([]), investments, goals: defaultGoals(), stats: stats(), today: TODAY }).investor.on
  assert.deepEqual([see(inv(1, '2026-12-01')), see(inv(0, '2026-12-01')), see(inv(5, TODAY))], ['2026-12-01', '', ''])
  const year = (pct, n = 12) => ({ closings: Object.fromEntries(Array.from({ length: n }, (_, i) => [`2025-${String(i + 1).padStart(2, '0')}`, { pct, done: 1, total: 30 }])) })
  const iron = (st) => habitBadges(ctx(validateData({ habits: [] }), TODAY, st)).iron.on
  assert.deepEqual([iron(year(80)), iron(year(79)), iron(year(100, 11))], ['2025-12-31', '', ''])
})

test('constancia: racha global de 7, 30 y 100, volver tras perderla y el mismo hábito 60 veces; hoy no cuenta', () => {
  const got = (d, today = TODAY) => habitBadges(ctx(d, today))
  const agua = [{ id: 'a', name: 'Agua' }]
  const h = got(data(agua, '2026-09-01', TODAY))
  assert.deepEqual([h.spark.on, h.tide.on, h.century.on, h.rooted.on, h.comeback.on], ['2026-09-07', '2026-09-30', '2026-12-09', '2026-10-30', ''])
  assert.equal(got(data(agua, '2026-12-15', TODAY)).spark.on, '') // la séptima es hoy
  const back = got(data(agua, '2026-11-01', TODAY, { skip: ['2026-11-20'] }))
  assert.deepEqual([back.comeback.on, back.tide.on], ['2026-12-04', '2026-12-20'])
  assert.equal(got(data(agua, '2026-11-01', TODAY, { skip: ['2026-11-05'] })).comeback.on, '') // perdió 4, no 7
  const slip = got(data([...agua, { id: 'h', name: 'Sin fumar', habitKind: 'quit_strict' }], '2026-12-01', TODAY, { slips: { '2026-12-05': { h: 1 } } }))
  assert.equal(slip.spark.on, '2026-12-12') // la recaída rompe la racha global, como en la XP
})

test('Vida en equilibrio y Página nueva', () => {
  const three = [{ id: 'l', name: 'Leer' }, { id: 'm', name: 'Meditar' }, { id: 'y', name: 'Yoga' }]
  assert.equal(habitBadges(ctx(data(three, '2026-11-01', TODAY))).balance.on, '2026-11-30')
  assert.deepEqual([habitBadges(ctx(data(three.slice(1), '2026-11-01', TODAY))).balance.on, habitBadges(ctx(data(three.slice(1), '2026-11-01', TODAY))).balance.value], ['', 2])
  const quit = (from) => habitBadges(ctx(data([{ id: 'h', name: 'Sin fumar', habitKind: 'quit_strict' }], from, TODAY))).freedom.on
  assert.deepEqual([quit('2026-09-22'), quit('2026-09-23')], ['2026-12-20', ''])
})

test('Cuentas claras: solo lo anotado a mano el mismo día; poner gastos viejos o automáticos no suma', () => {
  const at = (d) => new Date(`${d}T20:00:00`).getTime()
  const list = days('2026-11-01', '2026-11-30')
  const see = (more) => moneyBadges({ finance: money(list.map((d) => [d, 100, 'needs', more(d)])), investments: { items: [] }, goals: defaultGoals(), stats: stats(), today: TODAY }).ledger
  assert.equal(see((d) => ({ createdAt: at(d) })).on, '2026-11-30')
  assert.deepEqual([see(() => ({ createdAt: at('2026-12-20') })).value, see((d) => ({ createdAt: at(d), ruleId: 'r', occurrence: d })).value], [0, 0])
})

test('Nido propio: una meta de ahorro a tiempo, creada al menos 7 días antes; las de hábitos no cuentan', () => {
  const goal = (createdAt, on, type = 'saving') => ({ items: [{ id: 'x', type, title: 'x', createdAt, targetDate: '2026-12-31', state: 'done', on, met: on, saving: { amount: 100 } }] })
  const see = (goals) => moneyBadges({ finance: money([]), investments: { items: [] }, goals, stats: stats(), today: TODAY }).nest.on
  assert.deepEqual([see(goal('2026-12-01', '2026-12-10')), see(goal('2026-12-05', '2026-12-10')), see(goal('2026-12-01', '2026-12-10', 'habits'))], ['2026-12-10', '', ''])
})

test('las insignias que ya admitía el SQL publicado siguen siendo las primeras 23', () => {
  assert.deepEqual(BASE_IDS, ['economist', 'reader', 'gym', 'investor', 'unbreakable', 'architect', 'sniper', 'iron', 'swim', 'tennis', 'football', 'golf', 'climb', 'fronton', 'basket', 'volley', 'athletics', 'cycling', 'martial', 'art', 'photo', 'cooking', 'class'])
})

test('todas las insignias tienen requisito, avance y texto aunque no haya datos', () => {
  const x = { ...ctx(validateData({ habits: [] })), finance: validateFinance({ currency: 'PEN' }), investments: { items: [] }, goals: defaultGoals(), food: defaultFood(), timers: [] }
  const list = badgeList(defaultProfile(), liveBadges(x), TODAY)
  assert.deepEqual(list.map((b) => b.id).sort(), [...BADGE_IDS].sort())
  for (const b of list) assert.ok(b.how && b.text && b.pct === 0 && !b.on && b.goal > 0, b.id)
  const won = badgeList({ ...defaultProfile(), badges: { iron: '2025-12-31', gym: '2099-01-01' } }, liveBadges(x), TODAY)
  assert.equal(won[0].id, 'iron')
  assert.equal(won.find((b) => b.id === 'gym').on, '') // fecha futura: aún no
})

test('eliminar los hábitos no quita nivel ni insignias', () => {
  const d = data([{ id: 'l', name: 'Leer' }], '2026-10-01', TODAY)
  const earned = (x) => earnedOf(habitHistory(ctx(x)))
  const p = consolidate(defaultProfile(), earned(d))
  const before = totalXp(p, 0, TODAY)
  assert.ok(p.badges.reader && before.level > 5)
  const q = consolidate(p, earned(applyDeleteMany(d, ['l'], TODAY)))
  assert.deepEqual([q.badges, totalXp(q, 0, TODAY).xp], [p.badges, before.xp])
  assert.equal(consolidate(p, earned(validateData({ habits: [] }))), p) // ni aunque no quede historial (año borrado)
})

const P = (x) => validateProfile({ ...defaultProfile(), ...x })
test('unir perfiles: en cualquier orden, sin sumar dos veces y sin perder nada', () => {
  const id = (n) => `meta.2026-12-31.2026-11-01.${n.repeat(12)}`
  const a = P({ badges: { gym: '2026-05-31' }, xp: { '2026-05': { d: 300, c: 75 } }, goals: { [id('a')]: '2026-12-01', [id('b')]: '2026-12-02' }, focus: ['2026-12-01'] })
  const b = P({ badges: { gym: '2026-04-30', iron: '2025-12-31' }, xp: { '2026-05': { d: 280, c: 150 }, '2026-06': { d: 10 } }, goals: { [id('c')]: '2026-12-03', [id('d')]: '2026-12-04' }, focus: ['2026-12-01', '2026-12-02'] })
  const m = mergeProfile(a, b)
  assert.deepEqual(mergeProfile(b, a).xp, m.xp)
  assert.deepEqual([m.badges.gym, m.badges.iron, m.xp['2026-05'], m.focus.length], ['2026-04-30', '2025-12-31', { d: 300, c: 150 }, 2])
  assert.equal(Object.keys(m.goals).length, 3) // tope de 3 metas por mes
  assert.deepEqual(mergeProfile(m, a), m)
  assert.deepEqual(mergeProfile(m, m), m)
})

test('validar: lo imposible se recorta o se descarta', () => {
  const p = validateProfile({ badges: { gym: 'ayer', otra: '2026-01-01', __proto__: 1 }, xp: { '2026-05': { d: 1e9, c: 9999 }, x: { d: 5 }, '2026-06': { d: -4 } }, goals: { suelta: '2026-01-01' }, focus: ['no', '2026-01-01', '2026-01-01'], photo: { data: 'https://malo.example/x.png', at: 5 } })
  assert.deepEqual(p, { badges: {}, xp: { '2026-05': { d: 31 * MAX_DAY_XP, c: 250 } }, goals: {}, focus: ['2026-01-01'], photo: { data: '', at: 5 } })
  assert.throws(() => validateProfile([]))
  assert.equal(addTimerDays(P({ focus: days('2026-01-01', '2026-03-31') }), ['2026-04-01']).focus.length, 60)
  // Reloj adelantado: lo futuro no cuenta y el mes en curso no pasa de lo posible.
  assert.equal(totalXp(P({ xp: { '2027-05': { d: 900 }, '2026-12': { d: 961 } } }), 0, TODAY).xp, 20 * MAX_DAY_XP)
})

const jpeg = (n = 60) => `data:image/jpeg;base64,${Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(n)]).toString('base64')}`
const webp = `data:image/webp;base64,${Buffer.concat([Buffer.from('RIFF\0\0\0\0WEBP'), Buffer.alloc(60)]).toString('base64')}`
test('foto: solo WebP o JPEG en base64, con los bytes que dice y sin pasarse de tamaño', () => {
  assert.ok(isPhoto(jpeg()) && isPhoto(webp))
  const svg = `data:image/svg+xml;base64,${Buffer.from('<svg onload="alert(1)"/>'.repeat(4)).toString('base64')}`
  for (const x of [svg, webp.replace('webp', 'jpeg'), 'https://x.example/a.jpg', `${jpeg()}" onerror="x`, jpeg(MAX_PHOTO_CHARS), '', null, 5]) assert.equal(isPhoto(x), false)
  assert.throws(() => setPhoto(defaultProfile(), svg))
})

test('foto: gana el último cambio, quitarla incluido, y viaja en el documento sin tocarse', () => {
  const a = setPhoto(defaultProfile(), jpeg(), 10)
  const gone = setPhoto(a, '', 5) // aunque el reloj vaya atrás
  assert.equal(mergeProfile(gone, a).photo.data, '')
  assert.equal(mergeProfile(a, gone).photo.data, '')
  const doc = buildDoc({ profile: a })
  assert.equal(doc.profile.photo.data, jpeg())
  assert.deepEqual(parseRow(JSON.parse(JSON.stringify(toRow(doc)))).profile, a)
  assert.deepEqual(changedSections(doc, { prints: fingerprint(buildDoc({})) }), ['profile'])
})

test('foto: el archivo se comprueba por tipo, contenido, peso y medidas, y se recorta al centro', () => {
  const png = (w, h) => { const b = Buffer.alloc(24); Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]).copy(b); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); return b }
  assert.equal(photoError({ size: 10, type: 'image/png' }, png(800, 600)), '')
  assert.match(photoError({ size: 10, type: 'image/png' }, png(60000, 60000)), /demasiado grande/)
  assert.match(photoError({ size: 10, type: 'image/svg+xml' }, png(8, 8)), /PNG, JPG, WebP o GIF/)
  assert.match(photoError({ size: 10, type: 'image/png' }, Buffer.from('<svg xmlns="http://www.w3">')), /PNG, JPG, WebP o GIF/)
  assert.match(photoError({ size: 16 * 1024 * 1024, type: 'image/png' }, png(8, 8)), /15 MB/)
  assert.deepEqual([cropCover(400, 200, 1, 1), cropCover(201, 300, 256, 256), cropCover(1000, 1000, 1200, 400)], [[100, 0, 200, 200], [0, 49, 201, 201], [0, 333, 1000, 333]])
})

test('sin recálculos: marcar algo hoy devuelve el mismo pasado, y corregir un día anterior no', () => {
  const past = pastOf()
  const map = { '2026-12-19': ['a'], '2026-12-20': ['a'], [TODAY]: [] }
  const one = past(map, TODAY)
  assert.equal(past({ ...map, [TODAY]: ['a'] }, TODAY), one)
  assert.notEqual(past({ ...map, '2026-12-20': [] }, TODAY), one)
  assert.equal(Object.keys(past(map, '2026-12-22')).length, 3)
  // El hook usa ese pasado, no el mapa entero, y guarda fuera del momento en que se pulsa.
  const hook = readFileSync(new URL('../src/lib/useProfile.js', import.meta.url), 'utf8')
  assert.match(hook, /habitHistory\(habitsSince\(\{ habits, completions: done, archive, slips: slipped/)
  assert.match(hook, /requestIdleCallback/)
})

test('diez años de historial se recorren en un tiempo razonable', () => {
  const d = data(Array.from({ length: 15 }, (_, i) => ({ id: `h${i}`, name: `Hábito ${i}` })), '2017-01-01', TODAY)
  const t = performance.now()
  habitHistory(ctx(d))
  assert.ok(performance.now() - t < 3000)
})

test('las insignias suman lo que dicen', () => {
  const badges = Object.fromEntries(BADGE_IDS.map((id) => [id, '2025-12-31']))
  assert.equal(totalXp(P({ badges }), 0, TODAY).parts.badges, BADGES.reduce((a, b) => a + b.xp, 0))
})
