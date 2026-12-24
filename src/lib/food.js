// Alimentación (lógica pura): objetivo, meta estimada del día, lo que se come y una puntuación. Contrato: docs/contratos.md, sección 18.
//
//   { base: null | { goal, weight (kg), activity, height? (cm), age?, sex?, plain?, at },
//     days: { 'YYYY-MM-DD': { target: { goal, kcal, protein } | null, at, items: [{ id, name, kcal, protein, carbs, fat, est?, at }] } } }
//
// SON ESTIMACIONES ORIENTATIVAS, NO CONSEJO MÉDICO. De dónde sale cada número:
//   - Reposo: con talla y edad, Mifflin–St Jeor (Am J Clin Nutr 1990;51:241-7). Sin una de las dos, la ecuación solo por peso, edad y sexo de
//     FAO/OMS/ONU (Human energy requirements, 2001, tabla 5.2; error típico de 110 a 170 kcal). Sin sexo se toma el punto medio: ±83 kcal.
//   - Actividad: factores dentro de los tramos de FAO/OMS/ONU (tabla 5.3: 1,40–1,69 · 1,70–1,99 · 2,00–2,40).
//   - Objetivo: déficit del 15 %, con 500 kcal como tope (el recorte habitual en las guías del NHLBI); superávit del 10 %, con 300 como tope.
//   - Suelo: nunca menos de 1200 kcal (mujer) o 1500 (hombre, o sin indicarlo): el mínimo de los rangos de la guía de 2013 del NHLBI.
//   - Proteína: 1,0 g/kg con poca actividad (la recomendación mínima es 0,8) y 1,4–1,6 con más actividad, déficit o superávit (ISSN 2017:
//     1,4–2,0 g/kg), sin pasar del 35 % de la energía (rango aceptable de los DRI).
//
// CUIDADO
//   - Con menos de 18 años declarados, o con «solo registrar» (plain), no hay meta, puntuación ni insignia: las fórmulas son para adultos.
//   - Con un IMC menor de 18,5 no se ofrece déficit.
//   - Comer mucho menos que la meta BAJA la puntuación, sea cual sea el objetivo, y no cuenta para la insignia. Nunca suma quedarse corto.
//
// SOLO HOY. Se registra, corrige o borra lo de hoy; lo pasado es de solo lectura. La meta queda guardada en cada día: cambiar el peso o el
// objetivo cambia la de hoy y nunca la de un día pasado, así que su puntuación tampoco se mueve.
//
// PRIVADO. Peso y comidas nunca salen en el perfil público. Se copian en la cuenta sin cifrar, como todo lo demás.
import { isValidKey } from './dates.js'
import { uid } from './habits.js'
import { mergeById, stampsOf } from './merge.js'
import { m, opts, tr } from './i18n.js'

export const LIMITS = { weight: [30, 300], height: [120, 230], age: [10, 110], kcal: 5000, macro: 500 }
export const ADULT = 18
export const MIN_BMI = 18.5
export const FLOOR = { f: 1200, m: 1500 }
export const PLAN = { cut: { rate: -0.15, cap: 500 }, keep: { rate: 0, cap: 0 }, bulk: { rate: 0.1, cap: 300 } }
export const FACTOR = { low: 1.4, light: 1.55, active: 1.75, high: 2 }
export const MAX_NAME = 60
export const MAX_ITEMS = 40 // por día
const HARD_ITEMS = 120 // al unir dispositivos no se pierde nada
const STAMP_DAYS = 14

export const GOALS = opts([['cut', m('Déficit')], ['keep', m('Mantenimiento')], ['bulk', m('Superávit')]])
export const ACTIVITIES = opts([['low', m('Casi todo el día sentado')], ['light', m('Algo de movimiento o ejercicio suave')], ['active', m('Trabajo de pie o ejercicio casi a diario')], ['high', m('Trabajo físico o entrenamiento intenso diario')]])
export const SEXES = opts([['', m('Sin indicar')], ['f', m('Mujer')], ['m', m('Hombre')]])
export const goalName = (id) => GOALS.find(([k]) => k === id)?.[1] || ''
export const FOOD_NOTE = m('Son estimaciones orientativas, no consejo médico. Si tienes menos de 18 años, un embarazo o lactancia, una enfermedad, o has tenido un trastorno de la alimentación, no sigas estas cifras sin un profesional de salud: puedes usar solo el registro, sin metas ni puntuación.')
export const FOOD_PRIVACY = m('Tu peso y tus comidas son privados: nunca salen en tu perfil público. No están cifrados: se guardan en este navegador y, si inicias sesión, también en tu cuenta, donde quien administra AtomDip podría leerlos.')

export const defaultFood = () => ({ base: null, days: {} })

// ---------- Validar ----------

const round1 = (n) => Math.round(n * 10) / 10
const inside = (n, [min, max]) => typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max
const has = (o, k) => Object.hasOwn(o, k)
const time = (n) => (Number.isSafeInteger(n) && n > 0 ? n : 0)
const oneLine = (s) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME).trim() : '')
const ITEM_ID = /^[\w-]{1,80}$/

function cleanBase(b) {
  if (!b || typeof b !== 'object' || !has(PLAN, b.goal) || !has(FACTOR, b.activity) || !inside(b.weight, LIMITS.weight)) return null
  return {
    goal: b.goal, weight: round1(b.weight), activity: b.activity,
    ...(inside(b.height, LIMITS.height) ? { height: Math.round(b.height) } : {}), ...(inside(b.age, LIMITS.age) ? { age: Math.floor(b.age) } : {}),
    ...(b.sex === 'f' || b.sex === 'm' ? { sex: b.sex } : {}), ...(b.plain === true ? { plain: true } : {}), at: time(b.at),
  }
}
function cleanItem(i) {
  const name = oneLine(i?.name)
  if (!name || typeof i.id !== 'string' || !ITEM_ID.test(i.id) || !inside(i.kcal, [0, LIMITS.kcal])) return null
  const g = (n) => (inside(n, [0, LIMITS.macro]) ? round1(n) : 0)
  return { id: i.id, name, kcal: Math.round(i.kcal), protein: g(i.protein), carbs: g(i.carbs), fat: g(i.fat), ...(i.est === true ? { est: true } : {}), at: time(i.at) }
}
const cleanTarget = (t) => (t && has(PLAN, t.goal) && inside(t.kcal, [FLOOR.f, 9000]) && inside(t.protein, [1, 600]) ? { goal: t.goal, kcal: Math.round(t.kcal), protein: Math.round(t.protein) } : null)
const byTime = (a, b) => a.at - b.at || (a.id < b.id ? -1 : 1)

// Descarta lo que no sirve. Lanza Error si la forma no es la esperada.
export function validateFood(raw) {
  if (raw === undefined || raw === null) return defaultFood()
  const obj = (x) => x && typeof x === 'object' && !Array.isArray(x)
  if (!obj(raw) || (raw.days != null && !obj(raw.days))) throw new Error(tr('La alimentación no tiene un formato válido.'))
  const days = {}
  for (const k of Object.keys(raw.days || {}).filter(isValidKey).sort()) {
    const d = raw.days[k]
    const by = new Map()
    for (const x of Array.isArray(d?.items) ? d.items : []) { const i = cleanItem(x); if (i && !by.has(i.id)) by.set(i.id, i) }
    if (by.size) days[k] = { target: cleanTarget(d.target), at: time(d.at), items: [...by.values()].sort(byTime).slice(0, HARD_ITEMS) }
  }
  return { base: cleanBase(raw.base), days }
}

// ---------- Meta ----------

// Sin meta ni puntuación: lo pidió, o es menor de edad.
export const isMinor = (age) => age != null && age < ADULT
export const isPlain = (base) => !!base && (base.plain === true || isMinor(base.age))
export const bmiOf = (b) => (b?.height ? b.weight / (b.height / 100) ** 2 : null)
export const canCut = (base) => !base.height || bmiOf(base) >= MIN_BMI

// kg -> kcal en reposo, por edad: [pendiente, base]. FAO/OMS/ONU 2001, tabla 5.2.
const BY_WEIGHT = { f: [[14.818, 486.6], [8.126, 845.6], [9.082, 658.5]], m: [[15.057, 692.2], [11.472, 873.1], [11.711, 587.7]] }
const MIFFLIN = { f: -161, m: 5 }
function restOf({ weight, height, age, sex }) {
  const mean = (fn) => (sex ? fn(sex) : (fn('f') + fn('m')) / 2)
  if (height && age) return mean((s) => 10 * weight + 6.25 * height - 5 * age + MIFFLIN[s])
  const band = !age ? 1 : age < 30 ? 0 : age < 60 ? 1 : 2
  return mean((s) => BY_WEIGHT[s][band][0] * weight + BY_WEIGHT[s][band][1])
}
const tens = (n) => Math.round(n / 10) * 10

// -> { goal, kcal, protein, keep: kcal de mantenimiento, floored: el suelo la subió } o null (sin datos, o solo registro)
export function targetOf(base) {
  if (!base || isPlain(base)) return null
  const keep = restOf(base) * FACTOR[base.activity]
  const { rate, cap } = PLAN[base.goal]
  const wanted = keep + Math.sign(rate) * Math.min(cap, Math.abs(rate) * keep)
  const floor = FLOOR[base.sex || 'm']
  const kcal = Math.max(floor, tens(wanted))
  const perKg = base.goal !== 'keep' ? 1.6 : base.activity === 'low' || base.activity === 'light' ? 1 : 1.4
  return { goal: base.goal, kcal, protein: Math.round(Math.min(perKg * base.weight, (kcal * 0.35) / 4)), keep: tens(keep), floored: wanted < floor }
}
const frozen = (base) => { const t = targetOf(base); return t && { goal: t.goal, kcal: t.kcal, protein: t.protein } }

// Qué falta para afinar y cuánto se pierde sin ello, o ''.
export function precisionText(base) {
  if (!base || isPlain(base)) return ''
  if (!base.height || !base.age) return base.sex ? tr('Sin tu talla y tu edad la calculo solo con el peso: puede desviarse unas 150 a 300 kcal al día.') : tr('Sin talla, edad ni sexo la calculo solo con el peso: puede desviarse unas 300 kcal al día o más.')
  return base.sex ? tr('Aun con todos los datos, lo normal es un margen de un 10 %.') : tr('Sin indicar el sexo uso un punto medio: puede desviarse unas 120 a 170 kcal al día más.')
}

export const goalHelp = (id) => ({
  cut: tr('Un 15 % menos que tu gasto estimado, hasta 500 kcal, y nunca por debajo del mínimo.'),
  keep: tr('Lo mismo que tu gasto estimado.'),
  bulk: tr('Un 10 % más que tu gasto estimado, hasta 300 kcal.'),
})[id]

// «12,5» o «12.5» -> 12.5. '' -> null. Lo que no es un número -> NaN.
export function numOf(text) {
  const t = String(text ?? '').trim().replace(',', '.')
  return t === '' ? null : /^\d{1,6}(?:\.\d{1,3})?$/.test(t) ? Number(t) : NaN
}

// b: { goal, weight, activity, height?, age?, sex?, plain? } con números o null. -> '' o por qué no vale
export function baseError(b) {
  const out = (n, range) => n != null && !inside(n, range)
  if (b.weight == null || out(b.weight, LIMITS.weight)) return tr('Escribe tu peso en kilos, entre {min} y {max}.', { min: LIMITS.weight[0], max: LIMITS.weight[1] })
  if (!has(FACTOR, b.activity)) return tr('Elige tu nivel de actividad.')
  if (out(b.height, LIMITS.height)) return tr('La talla va en centímetros, entre {min} y {max}, o vacía.', { min: LIMITS.height[0], max: LIMITS.height[1] })
  if (out(b.age, LIMITS.age)) return tr('La edad va entre {min} y {max}, o vacía.', { min: LIMITS.age[0], max: LIMITS.age[1] })
  if (!has(PLAN, b.goal)) return tr('Elige un objetivo.')
  if (b.goal === 'cut' && !canCut(b)) return tr('Con ese peso y esa talla no propongo un déficit: elige Mantenimiento o Superávit y, si dudas, consúltalo con un profesional de salud.')
  if (b.goal === 'cut' && isMinor(b.age)) return tr('Con menos de 18 años no propongo un déficit: elige Mantenimiento.')
  return ''
}

// ---------- El día ----------

export function totalsOf(items = []) {
  const t = { kcal: 0, protein: 0, carbs: 0, fat: 0 }
  for (const i of items) for (const k in t) t[k] += i[k]
  return { kcal: Math.round(t.kcal), protein: round1(t.protein), carbs: round1(t.carbs), fat: round1(t.fat) }
}

// Un día: el pasado, con la meta que tenía; hoy, con la de ahora.
export function dayOf(food, key, today) {
  const d = food.days[key]
  const target = key === today ? frozen(food.base) : d?.target || null
  const items = d?.items || []
  const totals = totalsOf(items)
  return { key, items, totals, target, left: target && { kcal: target.kcal - totals.kcal, protein: Math.max(0, Math.ceil(target.protein - totals.protein)) }, score: scoreOf(target, items) }
}

// PUNTUACIÓN, de 0 a 100: 60 por la energía y 40 por la proteína.
// Energía: completa dentro del margen del objetivo y baja en línea recta hasta 0 en los extremos, por exceso y por defecto. El margen depende
// del objetivo: en déficit admite un poco más de aire por arriba que por abajo de lo previsto, y en superávit pide llegar.
// Proteína: hasta la meta; pasarse no suma. Con muy poca energía registrada también baja: solo proteína no hace un buen día.
export const BAND = { cut: [0.6, 0.92, 1.07, 1.5], keep: [0.6, 0.92, 1.08, 1.5], bulk: [0.6, 0.96, 1.15, 1.6] } // [0 puntos, completa desde, hasta, 0 puntos]
export const GOOD = 80
export function scoreOf(target, items) {
  if (!target || !items.length) return null
  const t = totalsOf(items)
  const r = t.kcal / target.kcal
  const [zero, lo, hi, end] = BAND[target.goal]
  const clamp = (n) => Math.max(0, Math.min(1, n))
  const low = clamp((r - zero) / (lo - zero))
  const energy = Math.min(low, clamp((end - r) / (end - hi)))
  const protein = clamp(t.protein / target.protein)
  return { n: Math.round(60 * energy + 40 * protein * low), side: r < lo ? 'low' : r > hi ? 'high' : 'ok', far: r < 0.8, protein: protein >= 0.9 }
}

// Una frase neutral sobre el día. open: aún es hoy.
export function scoreText(score, goal, open) {
  if (!score) return ''
  if (score.side === 'low') {
    if (open) return tr('Va sumando con cada insumo que registres hoy.')
    return score.far ? tr('Lo registrado queda bastante por debajo de tu meta. Puede que falte algo por anotar. Si no falta nada, procura acercarte más a la meta: ya incluye el margen de tu objetivo.') : tr('Lo registrado queda algo por debajo de tu meta.')
  }
  if (score.side === 'high') return goal === 'cut' ? tr('Por encima de tu meta. Un día suelto no cambia la tendencia: mañana sigues igual, sin compensar.') : tr('Por encima de tu meta. Un día suelto no cambia la tendencia.')
  if (!score.protein) return tr('Energía cerca de tu meta; faltó algo de proteína.')
  return { cut: tr('Déficit moderado y proteína suficiente: justo lo que buscas.'), keep: tr('Energía y proteína cerca de tu meta.'), bulk: tr('Superávit moderado y proteína suficiente: justo lo que buscas.') }[goal]
}

// Días terminados que cuentan para la insignia. Un día muy por debajo de la meta no llega a GOOD.
export const goodDays = (food, today) => Object.keys(food.days).filter((k) => k < today && scoreOf(food.days[k].target, food.days[k].items)?.n >= GOOD).sort()

// ---------- Cambios (lanzan Error legible) ----------

const next = (now, prev = 0) => Math.max(now, prev + 1)

// Objetivo y datos base. Lo que no viene en `draft` se queda como estaba; null lo quita.
export function setBase(food, draft, today, now = Date.now()) {
  const b = { ...(food.base || { goal: 'keep' }), ...draft }
  if (isMinor(b.age) && b.goal === 'cut') b.goal = 'keep'
  const error = baseError(b)
  if (error) throw new Error(error)
  const base = cleanBase({ ...b, at: next(now, food.base?.at) })
  const day = food.days[today]
  return { base, days: day ? { ...food.days, [today]: { ...day, target: frozen(base), at: next(now, day.at) } } : food.days }
}

// i: { name, kcal, protein, carbs, fat } con números o null (sin macronutrientes cuentan 0).
export function itemError(i) {
  if (!oneLine(i.name)) return tr('Escribe qué comiste.')
  if (i.kcal == null || !inside(i.kcal, [0, LIMITS.kcal])) return tr('Escribe las calorías, entre 0 y {max}.', { max: LIMITS.kcal })
  if (['protein', 'carbs', 'fat'].some((k) => i[k] != null && !inside(i[k], [0, LIMITS.macro]))) return tr('Proteínas, carbohidratos y grasas van en gramos, entre 0 y {max}, o vacíos.', { max: LIMITS.macro })
  return ''
}
// Las calorías que darían los macronutrientes (4, 4 y 9 por gramo), si se alejan mucho de las escritas. Solo es un aviso.
export function mismatch({ kcal, protein, carbs, fat }) {
  const sum = 4 * (protein || 0) + 4 * (carbs || 0) + 9 * (fat || 0)
  return kcal != null && sum > 0 && Math.abs(sum - kcal) > Math.max(60, kcal * 0.25) ? Math.round(sum) : 0
}

const onlyToday = (key, today) => { if (key !== today) throw new Error(tr('Solo se registra y se corrige lo de hoy: los días pasados son de solo lectura.')) }
const withItems = (food, today, items, now) => {
  const { [today]: old, ...rest } = food.days
  return { ...food, days: items.length ? { ...rest, [today]: { target: frozen(food.base), at: next(now, old?.at), items } } : rest }
}
// Con id corrige ese insumo; sin id, añade uno.
export function saveItem(food, key, draft, today, now = Date.now()) {
  onlyToday(key, today)
  const error = itemError(draft)
  if (error) throw new Error(error)
  const items = food.days[key]?.items || []
  const old = draft.id ? items.find((i) => i.id === draft.id) : null
  if (draft.id && !old) throw new Error(tr('Ese insumo ya no existe.'))
  if (!old && items.length >= MAX_ITEMS) throw new Error(tr('Un día admite hasta {max} insumos.', { max: MAX_ITEMS }))
  const item = cleanItem({ ...draft, id: old?.id || uid().replace(/[^\w-]/g, ''), at: next(now, old?.at) })
  return withItems(food, key, old ? items.map((i) => (i.id === old.id ? item : i)) : [...items, item], now)
}
// Varios de una vez, o ninguno (la tarjeta de Dipas). Cada uno con su instante: así conservan el orden al unir dispositivos.
export const addItems = (food, key, drafts, today, now = Date.now()) => drafts.reduce((f, d, n) => saveItem(f, key, { ...d, id: '' }, today, now + n), food)
export function removeItem(food, key, id, today, now = Date.now()) {
  onlyToday(key, today)
  return withItems(food, key, (food.days[key]?.items || []).filter((i) => i.id !== id), now)
}

// ---------- Unión ----------

const stampOf = (x) => x.i.at
const flat = (food, keys = Object.keys(food.days)) => Object.fromEntries(keys.flatMap((k) => food.days[k].items.map((i) => [`${k}|${i.id}`, { k, i }])))
// Solo los últimos días registrados: un insumo solo se puede borrar en su propio día.
export const foodStamps = (food) => stampsOf(flat(food, Object.keys(food.days).sort().slice(-STAMP_DAYS)), stampOf)
const latest = (x, y) => (!x || !y ? x || y : x.at !== y.at ? (x.at > y.at ? x : y) : JSON.stringify(x) > JSON.stringify(y) ? x : y) // el mismo en los dos lados

// Dos dispositivos: insumo a insumo; de los datos base y de la meta de cada día, lo último. base: foodStamps de la versión común.
export function mergeFood(a, b, base) {
  const all = mergeById(flat(a), flat(b), base, stampOf, (x, y, id) => [[id, { k: x.k, i: latest(x.i, y.i) }]])
  const days = {}
  for (const { k, i } of Object.values(all)) {
    if (!days[k]) { const top = latest(...[a, b].map((f) => f.days[k] && { at: f.days[k].at, target: f.days[k].target })); days[k] = { ...top, items: [] } }
    days[k].items.push(i)
  }
  return validateFood({ base: latest(a.base, b.base), days })
}
