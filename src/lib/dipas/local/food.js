// Modo Local: alimentación. Solo interpreta lo que trae cifras («comí arroz con pollo, 650 kcal y 40 g de proteína», «peso 72 kg», «cambia mi objetivo
// a déficit», «¿cuántas proteínas me faltan?»). No sabe calcular calorías y lo dice. Las reglas y las tarjetas son las de feeding.js.
import { PAST, POUNDS, statedIn } from '../feeding.js'
import { reply, tool } from './edit.js'
import { capFirst, collapse, fold } from './text.js'

export const FOOD_LINES = {
  kcal: 'En modo Local no puedo calcular calorías. Dímelas, p. ej. «comí arroz con pollo, 650 kcal y 40 g de proteína», o usa Hábitos › Alimentación › Añadir insumo.',
  past: 'Solo se registra lo de hoy: los días pasados quedan como están. Seguimos con lo de hoy.',
  kilos: 'Dímelo en kilos, por favor: no quiero convertirlo mal.',
  card: 'Revisa las cifras en la tarjeta y confirma para registrarlo.',
  base: 'Revisa la tarjeta y confirma. Los días pasados no cambian.',
  other: 'Eso se edita en Hábitos › Alimentación.',
}
const ATE = /\b(?:comi|desayune|almorce|cene|merende|me\s+comi)\b/
const NOTE = /\b(?:registra|anota|apunta|agrega|anade)(?:me|r)?\b/
const ASK = /\b(?:cuant[ao]s?|que)\b.*\b(?:protein\w*|calorias?|kcal)\b.*\b(?:falt\w+|quedan?|llevo|voy|he\s+comido)\b|\b(?:como\s+voy\s+con|resumen\s+de)\s+(?:mi\s+|la\s+)?(?:comida|alimentacion|dieta)\b|\bque\s+(?:he\s+comido|comi)\s+hoy\b/
const WEIGHT = /^\s*(?:hoy\s+|ahora\s+|ya\s+)?(?:(?:me\s+)?peso|mi\s+peso\s+(?:es|ahora\s+es)(?:\s+de)?|(?:actualiza|cambia|registra|pon|anota)\w*\s+mi\s+peso(?:\s+(?:a|en|de|como))?)\s+(\d{2,3}(?:[.,]\d{1,2})?)\s*(kg|kilos?|libras?|lbs?)?\s*[.!]?\s*$/
const GOAL = { cut: /\bdeficit\b/, keep: /\bmantenimiento\b/, bulk: /\bsuperavit\b/ }
const FIELDS = /(?:,|\s+y|\s+con|\s+de)?\s*\d+(?:[.,]\d+)?\s*(?:kcal|calorias?|cal\b|(?:g|gr|gramos)?\s*(?:de\s+)?(?:proteinas?|carbohidratos?|carbos|hidratos|grasas?))/g

// -> null | respuesta o llamada a una herramienta
export function parseFood(text) {
  const f = fold(text)
  if (ASK.test(f)) return tool('get_food_today', {}, {}, '')
  const w = WEIGHT.exec(f)
  if (w) return POUNDS.test(w[2] || '') ? reply(FOOD_LINES.kilos) : tool('propose_food_profile', { weight_kg: Number(w[1].replace(',', '.')) }, {}, FOOD_LINES.base)
  const goal = /\b(?:objetivo|alimentacion|caloric[oa])\b/.test(f) && Object.keys(GOAL).filter((k) => GOAL[k].test(f))
  if (goal && goal.length === 1 && !/[?¿]/.test(text)) return tool('propose_food_profile', { goal: goal[0] }, {}, FOOD_LINES.base)
  if (/[?¿]/.test(text) || /\b(?:gaste|pague|compre|costo|soles)\b/.test(f)) return null
  const { kcal, protein, carbs, fat } = statedIn(f)
  if (!ATE.test(f) && !(NOTE.test(f) && kcal.length)) return null
  if (PAST.test(f)) return reply(FOOD_LINES.past)
  if (kcal.length !== 1) return reply(FOOD_LINES.kcal)
  const name = capFirst(collapse(cut(text, f, [ATE, NOTE, FIELDS, /\bhoy\b/g]).replace(/[.,;:!¡()]+/g, ' ')).replace(/^(?:me|un[ao]?s?|el|la|los|las|de|con|y)\s+/i, '').replace(/(?:^|\s+)(?:con|y|de|en|a|por)$/i, '').trim())
  if (!name) return reply(FOOD_LINES.kcal)
  return tool('propose_food', { items: [{ name, kcal: kcal[0], protein: protein[0] || 0, carbs: carbs[0] || 0, fat: fat[0] || 0 }] }, {}, FOOD_LINES.card)
}
// Quita de `text` lo que casa en su versión sin tildes (miden lo mismo).
function cut(text, f, patterns) {
  let out = text
  for (const re of patterns) for (const x of f.matchAll(new RegExp(re.source, 'g'))) out = out.slice(0, x.index) + ' '.repeat(x[0].length) + out.slice(x.index + x[0].length)
  return out
}

const n1 = (n) => String(n).replace('.', ',')
export function formatFood(c) {
  const eaten = c.registrado.length ? `Hoy llevas ${c.total.kcal} kcal y ${n1(c.total.proteinas_g)} g de proteína.` : 'Hoy aún no registraste nada.'
  if (c.sin_configurar) return `${eaten} Para calcular tu meta, pon tu peso, actividad y objetivo en Hábitos › Alimentación.`
  if (c.sin_metas) return eaten
  return `${eaten} ${c.faltan_proteinas_g > 0 ? `Te faltan ${c.faltan_proteinas_g} g de proteína para tu meta de ${c.meta.proteinas_g} g.` : 'Ya llegaste a tu meta de proteína.'} Tu meta de energía es de unas ${c.meta.kcal} kcal: es una estimación orientativa.`
}
