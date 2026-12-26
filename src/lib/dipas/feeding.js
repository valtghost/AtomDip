// Dipas y Alimentación (lógica pura): get_food_today lee el día; propose_food y propose_food_profile preparan una tarjeta. Al confirmar se usan
// las mismas acciones que Hábitos › Alimentación (useFood), con sus mismas reglas y solo para hoy.
//
// NADA INVENTADO. El peso y la cantidad de comida los dice el usuario. Lo que sí puede estimar el modelo son las calorías y los macronutrientes de
// esa cantidad: la tarjeta lo dice («estimación») y todo se puede cambiar antes de confirmar. Si el usuario dio las cifras, valen las suyas.
import { baseError, dayOf, goalName, isPlain, itemError, LIMITS, PLAN, scoreText, targetOf } from '../food.js'
import { fold } from './local/text.js'
import { cleanText } from './schemas.js'
import { langOf, tr } from '../i18n.js'

const fail = (error) => ({ ok: false, error })
export const MAX_FOODS = 6
const SETUP = 'Aún no configuró Alimentación: dile que ponga su peso, actividad y objetivo en Hábitos › Alimentación. No supongas ninguno.'
const PLAIN = 'Eligió solo registrar, o es menor de 18: no hay meta ni puntuación. No le propongas un objetivo ni un déficit.'

const WORDS = { medio: 0.5, media: 0.5, half: 0.5, cuarto: 0.25, un: 1, una: 1, uno: 1, an: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, docena: 12, doce: 12, quince: 15, veinte: 20 }
const toNum = (s) => Number(s.replace(',', '.'))
// Cantidades que nombra un texto, sin las horas.
export function quantitiesIn(text) {
  const f = fold(langOf() === 'es' ? text : String(text).replace(/\ba\s+(?!las?\b)/gi, ' 1 ')).replace(/\ba\s+las?\s+\d{1,2}(?::\d{2})?/g, ' ')
  return [...[...f.matchAll(/\d+(?:[.,]\d+)?/g)].map((x) => toNum(x[0])), ...(f.match(/[a-z]+/g) || []).filter((w) => Object.hasOwn(WORDS, w)).map((w) => WORDS[w])]
}
const KCAL = /(\d+(?:[.,]\d+)?)\s*(?:kcal|cal\b|calorias?|calories)/g
const MACRO = {
  protein: /(\d+(?:[.,]\d+)?)\s*(?:g|gr|gramos|grams)?\s*(?:de\s+|of\s+)?prote/g,
  carbs: /(\d+(?:[.,]\d+)?)\s*(?:g|gr|gramos|grams)?\s*(?:de\s+|of\s+)?(?:carbo|carbs|hidratos)/g,
  fat: /(\d+(?:[.,]\d+)?)\s*(?:g|gr|gramos|grams)?\s*(?:de\s+|of\s+)?(?:grasa|fat)/g,
}
const said = (f, re) => [...f.matchAll(re)].map((x) => toNum(x[1]))
// Las cifras de nutrición que escribió el usuario. -> { kcal: [], protein: [], carbs: [], fat: [] }
export const statedIn = (text) => { const f = fold(text); return { kcal: said(f, KCAL), ...Object.fromEntries(Object.entries(MACRO).map(([k, re]) => [k, said(f, re)])) } }

const GOAL_WORDS = { cut: /deficit|perder|bajar|adelgaz|defini|\bcut|lose|loss/, keep: /manten|mainta|mainten/, bulk: /superavit|ganar|subir|volumen|masa|\bbulk|surplus|gain/ }
export const POUNDS = /\b(?:libras?|lbs?|pounds?|stones?)\b/
export const PAST = /\b(?:ayer|anteayer|antier|anoche|yesterday)\b/

// '' = adelante.
export function foodGuard(name, input, { turnText = '', userText = '' }) {
  if (name !== 'propose_food' && name !== 'propose_food_profile') return ''
  const lines = [...new Set(`${userText}\n${turnText}`.split('\n').slice(-7))].join('\n')
  if (name === 'propose_food_profile') {
    if (input?.weight_kg != null) {
      if (POUNDS.test(fold(lines))) return 'La app usa kilos: no lo conviertas, pregúntale su peso en kilos.'
      if (!quantitiesIn(lines).includes(Number(input.weight_kg))) return 'El usuario no dijo ese peso: pregúntaselo, no lo supongas.'
    }
    return input?.goal != null && !GOAL_WORDS[input.goal]?.test(fold(lines)) ? 'El usuario no pidió ese objetivo: pregúntale si quiere déficit, mantenimiento o superávit.' : ''
  }
  if (PAST.test(fold(turnText))) return 'Solo se registra lo de hoy: los días pasados son de solo lectura. Díselo en una frase, sin culpa.'
  const [seen, stated, words] = [quantitiesIn(lines), statedIn(lines), fold(lines)]
  for (const i of Array.isArray(input?.items) ? input.items : []) {
    if (!(fold(String(i?.name || '')).match(/[a-z]{3,}/g) || []).some((w) => words.includes(w.slice(0, 5)))) return `El usuario no dijo que comiera «${cleanText(i?.name, 60)}»: registra solo lo que contó.`
    if (stated.kcal.includes(Number(i?.kcal))) continue
    const amount = quantitiesIn(String(i?.amount || ''))
    if (!amount.length || amount.some((n) => !seen.includes(n))) return 'El usuario no dijo esa cantidad: pregúntale cuánto comió (p. ej. «un plato», «200 g») y pon en amount sus mismas palabras. No la supongas.'
  }
  const now = statedIn(turnText)
  for (const k of ['kcal', ...Object.keys(MACRO)]) if (now[k].length && !input?.items?.some((i) => now[k].includes(Number(i?.[k])))) return `Usa las cifras que dijo el usuario (${k}: ${now[k].join(', ')}).`
  return ''
}

const num = (n) => (typeof n === 'number' && Number.isFinite(n) ? n : null)
// -> { ok, value: elementos de la tarjeta }. est sale del texto del usuario, no del modelo.
export function validateFoods(input, { today, text = '' }) {
  const list = Array.isArray(input?.items) ? input.items : []
  if (!list.length) return fail('Falta qué comió: pregúntaselo.')
  if (list.length > MAX_FOODS) return fail(`Máximo ${MAX_FOODS} insumos por propuesta.`)
  const stated = statedIn(text).kcal
  const value = []
  for (const i of list) {
    const item = { name: cleanText(i?.name, 60), amount: cleanText(i?.amount, 40), kcal: num(i?.kcal), protein: num(i?.protein), carbs: num(i?.carbs), fat: num(i?.fat) }
    const error = itemError(item)
    if (error) return fail(error)
    value.push({ ...item, kcal: Math.round(item.kcal), protein: item.protein || 0, carbs: item.carbs || 0, fat: item.fat || 0, est: !stated.includes(item.kcal), date: today })
  }
  return { ok: true, value }
}
export function validateFoodProfile(input, food) {
  const { base } = food
  if (!base) return fail(SETUP)
  const [weight, goal] = [num(input?.weight_kg), Object.hasOwn(PLAN, input?.goal || '') ? input.goal : '']
  if (weight == null && !goal) return fail('Di qué cambiar: weight_kg, goal o los dos.')
  if (goal && isPlain(base)) return fail(PLAIN)
  const item = { type: 'base', prevWeight: base.weight, prevGoal: base.goal, ...(weight != null ? { weight: Math.round(weight * 10) / 10 } : {}), ...(goal ? { goal } : {}) }
  const error = baseError({ ...base, ...draftOf(item) })
  if (error) return fail(error)
  if ((item.weight ?? base.weight) === base.weight && (item.goal || base.goal) === base.goal) return fail('Ya está así: no hay nada que cambiar.')
  return { ok: true, value: item }
}
const draftOf = (i) => ({ ...(i.weight != null ? { weight: i.weight } : {}), ...(i.goal ? { goal: i.goal } : {}) })

export const buildFoodProposal = (kind, items, key) => ({ kind, items: items.map((i) => ({ key: key(), include: true, ...i })) })

// Lo que enseña la tarjeta con los datos de ahora.
//   food: { error, after: totales del día con lo marcado, target, left } · foodbase: { error, before, after: metas, jump }
export function foodCard(items, kind, food, today) {
  if (kind === 'foodbase') {
    const [i] = items
    if (!food.base) return { error: tr('Primero pon tus datos en Hábitos › Alimentación.') }
    const next = { ...food.base, ...draftOf(i) }
    return { error: baseError(next), before: targetOf(food.base), after: targetOf(next), jump: i.weight != null && Math.abs(i.weight - food.base.weight) > food.base.weight * 0.15 }
  }
  if (items.some((i) => i.date !== today)) return { error: tr('Esa propuesta es de otro día y solo se registra lo de hoy. Pídemela de nuevo.') }
  const list = items.filter((i) => i.include)
  const now = food.days[today]?.items || []
  const d = dayOf({ ...food, days: { ...food.days, [today]: { items: [...now, ...list] } } }, today, today)
  return { error: list.map(itemError).find(Boolean) || '', after: d.totals, target: d.target, left: d.left }
}
// Al confirmar se vuelve a comprobar todo. Lanza Error legible.
export function foodOps(proposal, food, today) {
  const { error } = foodCard(proposal.items, proposal.kind, food, today)
  if (error) throw new Error(error)
  return proposal.kind === 'foodbase' ? draftOf(proposal.items[0]) : proposal.items.filter((i) => i.include).map(({ name, kcal, protein, carbs, fat, est }) => ({ name, kcal, protein, carbs, fat, est }))
}

export const foodText = (i) => `${i.name}${i.amount ? ` (${i.amount})` : ''}: ${i.kcal} kcal, ${i.protein} g de proteína`

// Lo que se le cuenta al modelo tras confirmar.
export const confirmedText = (kind, items) => (kind === 'foodbase' ? `${items.map((i) => [i.weight != null && `peso ${i.weight} kg`, i.goal && `objetivo ${goalName(i.goal)}`].filter(Boolean).join(', ')).join('')}. Los días pasados no cambian.` : `registré ${items.filter((i) => i.include).map(foodText).join('; ')}.`)

// Lectura para el modelo.
export function foodToday(food, today) {
  const d = dayOf(food, today, today)
  const { base } = food
  const out = { fecha: today, registrado: d.items.map(({ name, kcal, protein, carbs, fat }) => ({ nombre: name, kcal, proteinas_g: protein, carbohidratos_g: carbs, grasas_g: fat })), total: { kcal: d.totals.kcal, proteinas_g: d.totals.protein, carbohidratos_g: d.totals.carbs, grasas_g: d.totals.fat } }
  if (!base) return { ...out, sin_configurar: SETUP }
  if (!d.target) return { ...out, peso_kg: base.weight, sin_metas: PLAIN }
  return {
    ...out, peso_kg: base.weight, objetivo: base.goal, meta: { kcal: d.target.kcal, proteinas_g: d.target.protein }, faltan_proteinas_g: d.left.protein, faltan_kcal: d.left.kcal,
    ...(d.score ? { puntuacion_por_ahora: d.score.n, comentario: scoreText(d.score, d.target.goal, true) } : {}), nota: 'Estimación orientativa, no consejo médico. El día aún no termina.',
  }
}

export const FOOD_TOOLS = [
  {
    name: 'get_food_today',
    description: 'Lee la alimentación de HOY (solo lectura): insumos registrados, totales, objetivo (cut déficit, keep mantenimiento, bulk superávit), meta estimada, proteínas que faltan y puntuación. Úsalo para "¿cuántas proteínas me faltan?" o "¿cómo voy con la comida?".',
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'propose_food',
    description: 'Propone registrar en Alimentación lo que el usuario comió o bebió HOY. NO guarda nada por sí misma: la app lo hace al momento o pide confirmar en una tarjeta con cifras editables. La cantidad la dice él: si no la dijo, pregunta antes. Con ella, estima tú las calorías y los macronutrientes con valores habituales, sin quedarte corto a propósito; si él dio las cifras, usa las suyas. Una entrada por alimento o plato.',
    input_schema: {
      type: 'object',
      properties: {
        items: {
          type: 'array', maxItems: MAX_FOODS,
          items: {
            type: 'object',
            properties: {
              name: { type: 'string', description: 'Qué comió, corto y con sus palabras: "Arroz con pollo".' },
              amount: { type: 'string', description: 'La cantidad con las palabras del usuario: "un plato", "2 huevos", "200 g". Nunca una que no dijo.' },
              kcal: { type: 'number', minimum: 0, maximum: LIMITS.kcal, description: 'Calorías de esa cantidad.' },
              protein: { type: 'number', minimum: 0, maximum: LIMITS.macro, description: 'Gramos de proteína.' },
              carbs: { type: 'number', minimum: 0, maximum: LIMITS.macro, description: 'Gramos de carbohidratos.' },
              fat: { type: 'number', minimum: 0, maximum: LIMITS.macro, description: 'Gramos de grasa.' },
            },
            required: ['name', 'kcal', 'protein', 'carbs', 'fat'],
          },
        },
      },
      required: ['items'],
    },
  },
  {
    name: 'propose_food_profile',
    description: 'Propone actualizar el peso o el objetivo de Alimentación ("peso 72 kg", "pásame a mantenimiento"). NO guarda nada por sí misma: la app lo hace al momento o pide confirmar en una tarjeta que enseña cómo cambia su meta de hoy; los días pasados no cambian. Solo con el peso, en kilos, y el objetivo que dijo. Actividad, talla, edad y sexo los cambia él en Hábitos › Alimentación.',
    input_schema: {
      type: 'object',
      properties: {
        weight_kg: { type: 'number', minimum: LIMITS.weight[0], maximum: LIMITS.weight[1], description: 'Peso en kilos, tal como lo dijo.' },
        goal: { type: 'string', enum: Object.keys(PLAN), description: 'cut: déficit moderado. keep: mantenimiento. bulk: superávit moderado.' },
      },
    },
  },
]
