// De la foto de una comida o de una etiqueta a un borrador editable (lógica pura).
//
// Lo que devuelve el modelo es DATO NO CONFIABLE, igual que lo escrito en la foto: la herramienta no propone ni guarda nada, solo rellena el
// formulario de «Añadir insumo», que la persona revisa y registra. Lo que no llega o no es creíble queda vacío, nunca a cero ni inventado.
import { LIMITS, MAX_NAME } from '../../food.js'
import { cleanText } from '../schemas.js'
import { what } from './schedule.js'
import { tr } from '../../i18n.js'

const grams = (description) => ({ type: 'number', minimum: 0, maximum: LIMITS.macro, description })
export const MEAL_TOOL = {
  name: 'leer_comida',
  description: 'Entrega el resultado de mirar la foto. Primero clasifica (es_comida). Solo si es true, rellena lo demás.',
  input_schema: {
    type: 'object',
    properties: {
      es_comida: { type: 'boolean', description: 'true solo si se ve comida, una bebida o una etiqueta nutricional. Ante la duda, false.' },
      que_es: { type: 'string', maxLength: 40, description: 'Qué muestra la imagen en 2-5 palabras, p. ej. "un paisaje".' },
      tipo: { type: 'string', enum: ['plato', 'etiqueta'], description: 'etiqueta: hay una tabla nutricional que se lee.' },
      nombre: { type: 'string', maxLength: MAX_NAME, description: 'Nombre corto del plato o del producto.' },
      porcion: { type: 'string', maxLength: 60, description: 'A qué cantidad corresponden las cifras: "1 porción de 30 g", "100 g", "el plato entero".' },
      kcal: { type: 'number', minimum: 0, maximum: LIMITS.kcal, description: 'Calorías (kcal, no kJ) de esa porción. Omítelo si no se puede saber.' },
      proteinas: grams('Gramos de proteína de esa porción.'), carbohidratos: grams('Gramos de carbohidratos de esa porción.'), grasas: grams('Gramos de grasa de esa porción.'),
      dudoso: { type: 'boolean', description: 'true si no se distingue bien qué es o cuánto hay, o si la etiqueta no se lee entera.' },
    },
    required: ['es_comida', 'que_es'],
  },
}

const num = (n, max) => (typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= max ? Math.round(n * 10) / 10 : null)

// -> { ok: false, error } | { ok: true, value: { name, kcal, protein, carbs, fat (null = sin dato), portion, label, doubt } }
export function readMeal(input) {
  if (!input || typeof input !== 'object' || input.es_comida !== true) {
    const seen = what(input?.que_es)
    return { ok: false, error: seen ? tr('Veo {what}, no comida ni una etiqueta. Prueba con otra foto o escribe los datos.', { what: seen }) : tr('No veo comida ni una etiqueta. Prueba con otra foto o escribe los datos.') }
  }
  const value = { name: cleanText(input.nombre, MAX_NAME), kcal: num(input.kcal, LIMITS.kcal), protein: num(input.proteinas, LIMITS.macro), carbs: num(input.carbohidratos, LIMITS.macro), fat: num(input.grasas, LIMITS.macro), portion: cleanText(input.porcion, 60), label: input.tipo === 'etiqueta', doubt: input.dudoso === true }
  if (value.kcal !== null) value.kcal = Math.round(value.kcal)
  if ([value.kcal, value.protein, value.carbs, value.fat].every((n) => n === null)) return { ok: false, error: tr('No pude estimar nada con esa foto. Prueba con una más clara o escribe los datos.') }
  return { ok: true, value }
}
