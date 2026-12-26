// Alimentación: meta estimada con sus límites, proteínas que faltan, puntuación según el objetivo, solo hoy, unión, corte e insignia.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { addItems, BAND, baseError, bmiOf, canCut, dayOf, defaultFood, FLOOR, foodStamps, GOOD, goodDays, itemError, MAX_ITEMS, mergeFood, mismatch, numOf, precisionText, removeItem, saveItem, scoreOf, scoreText, setBase, targetOf, validateFood } from '../src/lib/food.js'
import { BADGE_IDS, foodBadges, NOURISH_DAYS } from '../src/lib/badges.js'
import { foodSince } from '../src/lib/epoch.js'
import { buildDoc, emptyDoc, parseRow, summarize, summaryText, toRow } from '../src/lib/cloud/document.js'
import { startOver } from '../src/lib/reset.js'
import { purgeYear } from '../src/lib/purge.js'
import { yearFile } from '../src/lib/yearActions.js'
import { statsForCard } from '../src/lib/social/card.js'
import { shiftDay } from '../src/lib/periods.js'

const TODAY = '2026-12-21'
const B = (more) => ({ goal: 'keep', weight: 70, activity: 'light', ...more })
const item = (name, kcal, protein, carbs = 0, fat = 0) => ({ name, kcal, protein, carbs, fat })
const eat = (food, day, ...items) => addItems(food, day, items, day, 1)
const start = (base, day = TODAY) => setBase(defaultFood(), B(base), day, 1)

test('meta: Mifflin–St Jeor con talla y edad; sin ellas, FAO/OMS/ONU por peso; el sexo que falta es un punto medio', () => {
  // Hombre, 80 kg, 180 cm, 30 años: 800 + 1125 − 150 + 5 = 1780 en reposo; × 1,55 = 2759.
  assert.equal(targetOf(B({ weight: 80, height: 180, age: 30, sex: 'm' })).keep, 2760)
  // Mujer, 60 kg, 165 cm, 40 años: 600 + 1031,25 − 200 − 161 = 1270,25; × 1,4 = 1778.
  assert.equal(targetOf(B({ weight: 60, height: 165, age: 40, sex: 'f', activity: 'low' })).keep, 1780)
  // Solo peso: hombre de 30 a 60 años, 11,472 × 70 + 873,1 = 1676; mujer, 8,126 × 70 + 845,6 = 1414; × 1,55.
  assert.deepEqual(['m', 'f', undefined].map((sex) => targetOf(B({ sex })).keep), [2600, 2190, 2400])
  assert.notEqual(targetOf(B({ age: 25, sex: 'm' })).keep, targetOf(B({ age: 65, sex: 'm' })).keep)
  assert.match(precisionText(B()), /Sin talla, edad ni sexo/)
  assert.match(precisionText(B({ height: 170, age: 30 })), /Sin indicar el sexo/)
})

test('déficit y superávit moderados, con suelo de calorías y proteína razonable', () => {
  const big = { weight: 120, height: 190, age: 25, sex: 'm', activity: 'high' }
  const keep = targetOf(B(big)).keep
  assert.ok(keep - targetOf(B({ ...big, goal: 'cut' })).kcal <= 510)
  assert.ok(targetOf(B({ ...big, goal: 'bulk' })).kcal - keep <= 310)
  for (const sex of ['f', 'm', undefined]) for (const weight of [30, 45, 60, 90, 300]) for (const goal of ['cut', 'keep', 'bulk']) for (const activity of ['low', 'high']) {
    const t = targetOf(B({ weight, sex, goal, activity }))
    assert.ok(t.kcal >= FLOOR[sex || 'm'], `${sex} ${weight} ${goal}`)
    assert.ok(t.protein * 4 <= t.kcal * 0.35 + 4 && t.protein <= weight * 1.6 + 1)
    assert.ok(validateFood({ days: { [TODAY]: { target: t, items: [{ id: 'a', ...item('x', 1, 1) }] } } }).days[TODAY].target, 'la meta que se calcula se puede guardar')
  }
  assert.equal(targetOf(B({ weight: 40, sex: 'f', height: 160, age: 60, activity: 'low', goal: 'cut' })).floored, true)
  assert.deepEqual([targetOf(B()).protein, targetOf(B({ activity: 'active' })).protein, targetOf(B({ goal: 'cut' })).protein], [70, 98, 112])
})

test('límites: peso, talla y edad válidos; sin déficit con IMC bajo ni en menores, que tampoco tienen meta', () => {
  for (const weight of [null, NaN, 0, 29, 301]) assert.match(baseError(B({ weight })), /entre 30 y 300/)
  assert.match(baseError(B({ height: 1.7 })), /centímetros/)
  assert.match(baseError(B({ age: 5 })), /edad/)
  assert.equal(baseError(B({ height: null, age: null })), '')
  assert.ok(bmiOf(B({ weight: 50, height: 175 })) < 18.5 && !canCut(B({ weight: 50, height: 175 })) && canCut(B()))
  assert.throws(() => setBase(defaultFood(), B({ goal: 'cut', weight: 50, height: 175 }), TODAY), /no propongo un déficit/)
  assert.equal(setBase(defaultFood(), B({ goal: 'cut', age: null, height: null }), TODAY).base.goal, 'cut') // sin datos opcionales, sí
  const teen = start({ goal: 'cut', age: 17 })
  assert.deepEqual([teen.base.goal, targetOf(teen.base), dayOf(eat(teen, TODAY, item('Pan', 200, 5)), TODAY, TODAY).score], ['keep', null, null])
  assert.equal(targetOf(start({ plain: true }).base), null)
})

test('proteínas restantes del día: bajan con cada insumo, suben al borrarlo y nunca son negativas', () => {
  let food = start({ goal: 'cut' }) // 112 g
  assert.equal(dayOf(food, TODAY, TODAY).left.protein, 112)
  food = eat(food, TODAY, item('Pollo', 330, 62), item('Yogur', 120, 10.4))
  assert.deepEqual([dayOf(food, TODAY, TODAY).totals.protein, dayOf(food, TODAY, TODAY).left.protein], [72.4, 40])
  const id = food.days[TODAY].items[1].id
  food = saveItem(food, TODAY, { id, ...item('Yogur', 120, 12) }, TODAY)
  assert.equal(dayOf(food, TODAY, TODAY).left.protein, 38)
  assert.equal(dayOf(removeItem(food, TODAY, id, TODAY), TODAY, TODAY).left.protein, 50)
  assert.equal(dayOf(eat(food, TODAY, item('Batido', 500, 90)), TODAY, TODAY).left.protein, 0)
  assert.equal(dayOf(eat(defaultFood(), TODAY, item('Pan', 200, 5)), TODAY, TODAY).left, null) // sin datos base no se inventa una meta
})

test('puntuación: depende del objetivo, y quedarse muy corto nunca suma', () => {
  const at = (goal, ratio, protein = 1) => scoreOf({ goal, kcal: 2000, protein: 100 }, [item('x', 2000 * ratio, 100 * protein)]).n
  assert.deepEqual(['cut', 'keep', 'bulk'].map((g) => at(g, 1)), [100, 100, 100])
  assert.ok(at('bulk', 0.92) < at('cut', 0.92)) // en superávit hay que llegar
  assert.ok(at('bulk', 1.14) > at('cut', 1.14)) // y en déficit pasarse cuenta más
  assert.ok(at('cut', 1, 0.5) === 80 && at('cut', 1, 0) === 60)
  for (const goal of ['cut', 'keep', 'bulk']) {
    // Por debajo del margen, menos comida es siempre menos o igual puntuación, aun con toda la proteína.
    for (let r = 0.05; r < BAND[goal][1]; r += 0.05) assert.ok(at(goal, r) <= at(goal, r + 0.05), `${goal} ${r}`)
    assert.equal(at(goal, 0.6), 0)
    assert.equal(at(goal, 0.3), 0)
    assert.ok(at(goal, 0.8) < GOOD)
  }
  assert.equal(scoreOf({ goal: 'cut', kcal: 2000, protein: 100 }, []), null) // sin registrar no es un cero
  const low = scoreText(scoreOf({ goal: 'cut', kcal: 2000, protein: 100 }, [item('x', 900, 100)]), 'cut')
  assert.match(low, /Puede que falte algo por anotar/)
  for (const goal of ['cut', 'keep', 'bulk']) for (const r of [0.3, 0.88, 1, 1.4]) for (const open of [true, false]) assert.doesNotMatch(scoreText(scoreOf({ goal, kcal: 2000, protein: 100 }, [item('x', 2000 * r, 90)]), goal, open), /mal\b|culpa|fallaste|exceso|trampa|demasiado/i)
})

test('solo hoy: el pasado no se toca, y cambiar peso u objetivo no mueve su meta ni su puntuación', () => {
  const past = shiftDay(TODAY, -1)
  const before = eat(start({ goal: 'cut' }, past), past, item('Todo', 1950, 110))
  const old = dayOf(before, past, TODAY)
  assert.throws(() => saveItem(before, past, item('Más', 100, 1), TODAY), /solo lectura/)
  assert.throws(() => removeItem(before, past, before.days[past].items[0].id, TODAY), /solo lectura/)
  assert.throws(() => saveItem(before, shiftDay(TODAY, 1), item('Más', 100, 1), TODAY), /solo lectura/)
  let food = eat(before, TODAY, item('Pan', 200, 6))
  food = setBase(food, { goal: 'bulk', weight: 90 }, TODAY)
  assert.deepEqual(dayOf(food, past, TODAY), old)
  assert.deepEqual([food.days[TODAY].target.goal, dayOf(food, TODAY, TODAY).target.goal], ['bulk', 'bulk'])
  // Al día siguiente, lo de «hoy» queda fijado con la meta que tenía.
  assert.equal(dayOf(setBase(food, { goal: 'keep' }, shiftDay(TODAY, 1)), TODAY, shiftDay(TODAY, 1)).target.goal, 'bulk')
})

test('insumos: se comprueban, y las cifras dudosas avisan sin bloquear', () => {
  assert.match(itemError(item(' ', 100, 1)), /qué comiste/)
  for (const kcal of [null, NaN, -1, 5001]) assert.match(itemError(item('x', kcal, 1)), /calorías/)
  assert.match(itemError(item('x', 100, 501)), /gramos/)
  assert.equal(itemError({ name: 'x', kcal: 100 }), '')
  assert.deepEqual(['12,5', '12.5', ' ', 'doce', '-3', '1e9'].map(numOf), [12.5, 12.5, null, NaN, NaN, NaN])
  assert.deepEqual([mismatch(item('x', 400, 10, 70, 9)), mismatch(item('x', 100, 50, 50, 20))], [0, 580])
  const full = eat(defaultFood(), TODAY, ...Array.from({ length: MAX_ITEMS }, (_, i) => item(`x${i}`, 1, 1)))
  assert.throws(() => eat(full, TODAY, item('uno más', 1, 1)), /hasta 40/)
  assert.equal(validateFood({ days: { [TODAY]: { items: [{ id: 'a', ...item('x', 9e9, 1) }, { id: '<b>', ...item('x', 1, 1) }, null] }, 'no-fecha': { items: [] } }, base: { weight: 5 } }).base, null)
  assert.deepEqual(validateFood({ days: { [TODAY]: { items: [{ id: 'a', ...item('x', 9e9, 1) }] } } }).days, {})
  assert.throws(() => validateFood([]), /formato/)
})

test('dos dispositivos: se unen insumo a insumo, lo borrado no vuelve y manda el último peso', () => {
  const base = addItems(start({}), TODAY, [item('Pan', 200, 5), item('Leche', 120, 8)], TODAY, 10)
  const [pan, leche] = base.days[TODAY].items
  const a = saveItem(removeItem(base, TODAY, pan.id, TODAY, 20), TODAY, item('Arroz', 300, 6), TODAY, 21)
  const b = setBase(saveItem(base, TODAY, { ...leche, kcal: 150 }, TODAY, 30), { weight: 72 }, TODAY, 31)
  for (const [x, y] of [[a, b], [b, a]]) {
    const m = mergeFood(x, y, foodStamps(base))
    assert.deepEqual(m.days[TODAY].items.map((i) => [i.name, i.kcal]).sort(), [['Arroz', 300], ['Leche', 150]])
    assert.equal(m.base.weight, 72)
    assert.equal(m.days[TODAY].target.protein, 72)
  }
  assert.deepEqual(mergeFood(a, b, foodStamps(base)), mergeFood(b, a, foodStamps(base)))
  assert.deepEqual(mergeFood(base, defaultFood(), undefined), base) // respaldo antiguo: no quita nada
})

const good = (n, from = '2026-10-01') => {
  let food = start({ goal: 'cut' }, from)
  for (let i = 0, k = from; i < n; i++, k = shiftDay(k, 2)) food = eat(food, k, item('Día', targetOf(food.base).kcal, 115))
  return food
}
test('insignia: 20 días distintos y terminados cerca de la meta; los de comer muy poco no cuentan', () => {
  const food = good(NOURISH_DAYS)
  const days = Object.keys(food.days)
  const b = (f, today = TODAY) => foodBadges({ food: f, today }).nourish
  assert.deepEqual([b(food).on, b(food).value], [days.at(-1), 20]) // no seguidos
  assert.equal(b(food, days.at(-1)).on, '') // el último día aún no termina
  let hungry = start({ goal: 'cut' }, '2026-10-01')
  for (let i = 0, k = '2026-10-01'; i < 40; i++, k = shiftDay(k, 1)) hungry = eat(hungry, k, item('Poco', 700, 115))
  assert.deepEqual([goodDays(hungry, TODAY), b(hungry).value], [[], 0])
  assert.equal(b(eat(start({ plain: true }), TODAY, item('x', 2000, 100)), '2027-01-01').value, 0)
  assert.deepEqual(BADGE_IDS.slice(-2), ['nourish', 'bedrock'])
  assert.match(readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8'), /cardinality\(badges\) <= 49[\s\S]*'nourish', 'bedrock'\]::text\[\]/)
})

test('documento: viaja en la nube, los respaldos y el año descargado, y nunca en la ficha pública', () => {
  const food = eat(start({ weight: 71.3 }), TODAY, item('Ceviche', 250, 30))
  const doc = buildDoc({ ...emptyDoc(), food })
  assert.deepEqual(parseRow(JSON.parse(JSON.stringify(toRow(doc)))).food, food)
  assert.match(summaryText(summarize(doc)), /1 día de alimentación/)
  assert.match(yearFile(doc, 2025, TODAY).text, /Ceviche/)
  const old = JSON.parse(JSON.stringify(toRow(emptyDoc())))
  delete (old.data || old).food
  assert.deepEqual(parseRow(old).food, defaultFood())
  const card = statsForCard({ level: { level: 3 }, streak: 1, badges: { nourish: '2026-11-30' }, today: TODAY, food })
  assert.deepEqual(Object.keys(card), ['level', 'streak', 'badges'])
  assert.doesNotMatch(readFileSync(new URL('../src/lib/social/useSocial.js', import.meta.url), 'utf8') + readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8').match(/useSocial\(\{.*/)[0], /food/)
})

test('«Empezar de 0» borra peso y comidas, conserva la insignia, y un respaldo viejo no vuelve a sumar', () => {
  const doc = buildDoc({ ...emptyDoc(), food: good(NOURISH_DAYS) })
  const zero = startOver(doc, { today: TODAY })
  assert.deepEqual(zero.food, defaultFood())
  assert.ok(zero.profile.badges.nourish && zero.profile.reset.kept.includes('nourish'))
  // Un respaldo de antes del corte trae los días, pero no cuentan otra vez.
  const back = mergeFood(zero.food, doc.food)
  assert.equal(Object.keys(back.days).length, NOURISH_DAYS)
  assert.deepEqual(foodSince(back, TODAY).days, {})
})

test('borrar un año no toca la alimentación', () => {
  const doc = buildDoc({ ...emptyDoc(), food: good(3, '2025-10-01') })
  assert.throws(() => purgeYear(doc, { year: 2025, today: TODAY, file: '', confirm: '' }))
  assert.match(readFileSync(new URL('../src/lib/purge.js', import.meta.url), 'utf8'), /SE CONSERVA[\s\S]{0,260}alimentación/)
})
