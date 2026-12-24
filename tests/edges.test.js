// Casos límite (contratos.md §9): fechas de año, validación de tipos de cambio, límites de hábitos a dejar y metas.
import test from 'node:test'
import assert from 'node:assert/strict'
import { dueYear, purgeFrom, summaryFrom } from '../src/lib/years.js'
import { shiftDay } from '../src/lib/periods.js'
import { isValidKey } from '../src/lib/dates.js'
import { convert, fxError, isRate, MAX_CENTS, normalizeFx, parseRate, RATE_SCALE } from '../src/lib/fx.js'
import { limitError, penaltyOf, prorated, quitStats } from '../src/lib/quit.js'
import { createGoal, defaultGoals, goalError, goalScore, goalStats, settleGoal, validateGoals } from '../src/lib/goals.js'
import { daily, habit } from './helpers.js'

const DEC = { month: '2026-12', start: '2026-12-01', end: '2026-12-31' }

// ---------- Fechas de año ----------

test('31 de diciembre: el resumen se abre ese día y el archivado no antes del 6 de enero', () => {
  assert.equal(summaryFrom(2026), '2026-12-31')
  assert.equal(purgeFrom(2026), '2027-01-06')
  assert.equal(purgeFrom(2027), '2028-01-06')
  assert.equal(purgeFrom(2028), '2029-01-06') // 2028 es bisiesto: el 6 de enero no cambia
})

test('año que se habla hoy: 30 dic es el anterior; 31 dic, 1 a 6 de enero y cambio de año según la fecha', () => {
  const cases = [
    ['2026-12-30', 2025], ['2026-12-31', 2026], ['2027-01-01', 2026], ['2027-01-05', 2026], ['2027-01-06', 2026],
    ['2027-12-30', 2026], ['2027-12-31', 2027], ['2028-02-29', 2027], ['2028-12-31', 2028],
  ]
  for (const [today, year] of cases) assert.equal(dueYear(today), year, today)
})

test('bisiestos: 29 de febrero solo existe en años divisibles entre 4 (y no en 2100)', () => {
  assert.equal(isValidKey('2028-02-29'), true)
  assert.equal(isValidKey('2027-02-29'), false)
  assert.equal(isValidKey('2100-02-29'), false)
  assert.equal(isValidKey('2000-02-29'), true)
  assert.equal(shiftDay('2028-02-28', 1), '2028-02-29')
  assert.equal(shiftDay('2028-02-29', 1), '2028-03-01')
  assert.equal(shiftDay('2027-02-28', 1), '2027-03-01')
  assert.equal(shiftDay('2026-12-31', 1), '2027-01-01')
  assert.equal(shiftDay('2027-01-01', -1), '2026-12-31')
})

// ---------- Tipos de cambio inválidos ----------

test('tipo de cambio: 0, negativos, NaN, infinitos y el tope exacto', () => {
  for (const t of ['0', '0,0', '0.00000000', '-1', '-0.5', 'NaN', 'Infinity', '1e14', '', ' ']) assert.equal(parseRate(t), null, JSON.stringify(t))
  assert.equal(parseRate(NaN), null)
  assert.equal(parseRate(Infinity), null)
  assert.equal(parseRate(undefined), null)
  assert.equal(parseRate('1000000'), 1_000_000 * RATE_SCALE) // justo el máximo
  assert.equal(parseRate('1000001'), null) // por encima del máximo
  assert.equal(isRate(0), false)
  assert.equal(isRate(-1), false)
  assert.equal(isRate(1.5), false)
  assert.equal(isRate(NaN), false)
})

test('conversión: tipos inválidos o montos fuera de rango no producen cifras', () => {
  for (const r of [0, -1, NaN, Infinity, 1.5, undefined]) assert.equal(convert(100, r), null, String(r))
  for (const c of [0, -100, 1.5, NaN, MAX_CENTS + 1, undefined]) assert.equal(convert(c, RATE_SCALE), null, String(c))
  assert.equal(convert(MAX_CENTS, parseRate('1000000')), null)
})

test('redondeo en céntimos: exacto y medio hacia arriba, sin errores de coma flotante', () => {
  assert.equal(convert(12345, parseRate('3.7')), 45677) // 456.765 -> 456.77 (en float daría .499…)
  assert.equal(convert(1005, parseRate('1.005')), 1010) // 10.10025 -> 10.10
  assert.equal(convert(333, parseRate('3.333')), 1110) // 1109.889 -> 1110
  assert.equal(convert(1, parseRate('0.285')), null) // 0,00285 -> 0 céntimos: no se guarda
})

test('fxError: motivo claro para cada dato malo, y ninguno para uno bueno', () => {
  const ok = { amount: 10000, currency: 'USD', rate: parseRate('3.75') }
  assert.equal(fxError(ok, 'PEN'), '')
  assert.match(fxError({ ...ok, rate: 0 }, 'PEN'), /cuántos PEN/)
  assert.match(fxError({ ...ok, rate: -375000000 }, 'PEN'), /cuántos PEN/)
  assert.match(fxError({ ...ok, rate: NaN }, 'PEN'), /cuántos PEN/)
  assert.match(fxError({ ...ok, amount: 0 }, 'PEN'), /mayor que cero/)
  assert.match(fxError({ ...ok, amount: -5 }, 'PEN'), /mayor que cero/)
  assert.match(fxError({ ...ok, amount: 1.5 }, 'PEN'), /mayor que cero/)
  assert.match(fxError({ ...ok, currency: 'usd' }, 'PEN'), /válida/)
  assert.match(fxError({ ...ok, currency: 'PEN' }, 'PEN'), /ya es tu moneda principal/)
  assert.match(fxError({ amount: 1, currency: 'USD', rate: parseRate('0.001') }, 'PEN'), /no se puede representar/) // 0,01 USD -> 0 céntimos
})

test('normalizeFx: un tipo inválido o incoherente con el monto base se descarta', () => {
  assert.equal(normalizeFx({ amount: 10000, currency: 'USD', rate: 0 }, 0, 'PEN'), undefined)
  assert.equal(normalizeFx({ amount: 10000, currency: 'USD', rate: NaN }, 37500, 'PEN'), undefined)
  assert.equal(normalizeFx({ amount: 10000, currency: 'USD', rate: parseRate('3.75') }, 37500, 'PEN').amount, 10000)
})

// ---------- Hábitos a dejar y moderar ----------

test('penalización: quit_strict cuesta 10 por recaída con tope 50; quit_limit, 5 por cada ocurrencia de más', () => {
  assert.equal(penaltyOf({ kind: 'quit_strict', used: 0 }), 0)
  assert.equal(penaltyOf({ kind: 'quit_strict', used: 4 }), 40)
  assert.equal(penaltyOf({ kind: 'quit_strict', used: 5 }), 50)
  assert.equal(penaltyOf({ kind: 'quit_strict', used: 99 }), 50)
  assert.equal(penaltyOf({ kind: 'quit_limit', used: 4, limit: 4 }), 0) // justo en el límite no resta
  assert.equal(penaltyOf({ kind: 'quit_limit', used: 5, limit: 4 }), 5)
  assert.equal(penaltyOf({ kind: 'quit_limit', used: 30, limit: 4 }), 50)
  assert.equal(penaltyOf({ kind: 'quit_limit', used: 2, limit: 4 }), 0)
})

test('límite: entero desde 0, hasta el tope; el tope entre 1 y 60', () => {
  assert.equal(limitError(0, 1), '')
  assert.equal(limitError(8, 8), '')
  assert.match(limitError(9, 8), /no puede pasar de tu tope/)
  assert.match(limitError(-1, 8), /desde 0/)
  assert.match(limitError(2.5, 8), /entero/)
  assert.match(limitError(NaN, 8), /entero/)
  assert.match(limitError(4, 0), /tope debe/)
  assert.match(limitError(4, 61), /tope debe/)
  assert.equal(limitError(60, 60), '')
})

test('prorrateo del primer ciclo: hacia arriba, nunca 0 si queda al menos un día', () => {
  assert.equal(prorated(4, '2026-12-01', DEC), 4) // ciclo entero
  assert.equal(prorated(4, '2026-12-31', DEC), 1) // último día: 4/31 sube a 1
  assert.equal(prorated(4, '2026-12-16', DEC), 3) // 16 días: 64/31 sube a 3
  assert.equal(prorated(0, '2026-12-16', DEC), 0)
})

test('día actual: la recaída de hoy cuenta en el uso pero no como día terminado ni limpio', () => {
  const smoke = { ...habit('S', 'Fumar', daily), habitKind: 'quit_strict' }
  const slips = { '2026-12-10': { S: 1 } }
  const [row] = quitStats([smoke], slips, DEC, '2026-12-10')
  assert.deepEqual([row.used, row.days, row.clean], [1, 9, 9]) // 1 al 9 de diciembre: 9 días terminados sin nada
  const [later] = quitStats([smoke], slips, DEC, '2026-12-11')
  assert.deepEqual([later.used, later.days, later.clean], [1, 10, 9]) // ya terminado el día 10: cuenta como día con recaída
})

test('día actual en quit_limit: el límite exacto no resta aunque sea hoy, y uno más sí', () => {
  const drink = { ...habit('D', 'Alcohol', daily), habitKind: 'quit_limit', monthlyLimit: 2, maxMonthlyLimit: 4 }
  const [atLimit] = quitStats([drink], { '2026-12-05': { D: 1 }, '2026-12-10': { D: 1 } }, DEC, '2026-12-10')
  assert.deepEqual([atLimit.used, atLimit.over, atLimit.penalty], [2, 0, 0])
  const [over] = quitStats([drink], { '2026-12-05': { D: 1 }, '2026-12-10': { D: 2 } }, DEC, '2026-12-10')
  assert.deepEqual([over.used, over.over, over.penalty], [3, 1, 5])
})

// ---------- Metas ----------

const make = (over = {}, today = '2026-12-10') => createGoal(defaultGoals(), { title: 'Leer', points: 5, targetDate: '2026-12-20', ...over }, today, 1)

test('fecha límite: hoy no vale, mañana sí; 10 años como máximo; 29 de febrero solo en bisiesto', () => {
  assert.match(goalError({ title: 'x', points: 1, targetDate: '2026-12-10' }, defaultGoals(), '2026-12-10'), /desde mañana/)
  assert.equal(goalError({ title: 'x', points: 1, targetDate: '2026-12-11' }, defaultGoals(), '2026-12-10'), '')
  assert.equal(goalError({ title: 'x', points: 1, targetDate: '2036-12-31' }, defaultGoals(), '2026-12-10'), '')
  assert.match(goalError({ title: 'x', points: 1, targetDate: '2037-01-01' }, defaultGoals(), '2026-12-10'), /10 años/)
  assert.match(goalError({ title: 'x', points: 1, targetDate: '2027-02-29' }, defaultGoals(), '2026-12-10'), /fecha límite válida/)
  assert.equal(goalError({ title: 'x', points: 1, targetDate: '2028-02-29' }, defaultGoals(), '2027-06-01'), '')
})

test('puntos: solo enteros de 1 a 10', () => {
  for (const points of [0, 11, 2.5, NaN, '5']) assert.match(goalError({ title: 'x', points, targetDate: '2027-01-05' }, defaultGoals(), '2026-12-10'), /de 1 a 10/, String(points))
})

test('fecha inmutable: un cambio de fecha o de puntos en el objeto no se aplica, manda el id', () => {
  const g = make().items[0]
  const forged = validateGoals({ items: [{ ...g, targetDate: '2030-01-01', points: 10, createdAt: '2026-12-09' }] }).items[0]
  assert.equal(forged.targetDate, '2026-12-20')
  assert.equal(forged.points, 5)
  assert.equal(forged.createdAt, '2026-12-10')
})

test('vencimiento: el día límite aún no resta; al día siguiente sí', () => {
  const s = make()
  assert.equal(goalStats(s, DEC, '2026-12-20').rows.length, 0)
  assert.equal(goalStats(s, DEC, '2026-12-21').rows[0].state, 'overdue')
})

test('abandonar una meta ya vencida: resta en cada ciclo vencido y una vez más al abandonarla', () => {
  const open = make({ targetDate: '2026-12-20' })
  const s = settleGoal(open, open.items[0].id, 'dropped', '2027-01-05')
  const JAN = { month: '2027-01', start: '2027-01-01', end: '2027-01-31' }
  assert.equal(goalStats(s, DEC, '2027-01-05').rows[0].state, 'overdue') // diciembre terminó sin cumplirla
  assert.equal(goalStats(s, JAN, '2027-01-05').rows[0].state, 'dropped')
  assert.deepEqual(goalScore(s, { closingDay: 'last', closingDayAt: 1, closings: {} }, '2027-01-05'), { earned: 0, lost: 10, total: -10 })
})

test('tope de la nota: 30 por ciclo aunque haya más metas vencidas, y el marcador no tiene tope', () => {
  let g = defaultGoals()
  for (let i = 0; i < 4; i++) g = createGoal(g, { title: `M${i}`, points: 10, targetDate: '2026-12-15' }, '2026-12-01', 1 + i)
  const rows = goalStats(g, DEC, '2026-12-31').rows
  assert.equal(rows.length, 4)
  assert.equal(goalStats(g, DEC, '2026-12-31').penalty, 30)
})
