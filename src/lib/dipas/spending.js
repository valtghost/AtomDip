// Gastos puntuales y borrado de gastos fijos desde Dipas (lógica pura). La usan el modo Local, la
// herramienta de los modelos y la tarjeta, así que los tres clasifican y calculan igual.
//
// Clasificar = elegir una CATEGORÍA del usuario (son suyas: puede haberlas renombrado, movido de bloque
// o borrado). Lo claro se decide aquí y no lo cambia un modelo:
//   ocio, alcohol y extras -> Gustos (nunca Necesidades); salud, emergencias, vivienda, transporte y
//   comida básica -> Necesidades. Lo que no está claro se queda sin categoría y se elige en la tarjeta.
import { fromKey } from '../dates.js'
import { blockOf, formatMoney, periodLabel, periodOf, periodSummary } from '../finance.js'
import { splitText } from '../budgetSplit.js'
import { expenseRule, projectedBetween } from '../recurrence.js'
import { normName } from './schemas.js'
import { findBlock, findCategory } from './local/purchase.js'
import { nameTokens, tokenScore, words } from './local/match.js'

// ---------- Clasificación ----------

// [bloque, palabras del gasto, nombres de categoría que le van (los primeros, preferidos)]
const CLASSES = [
  ['wants', /\b(?:cervezas?|cervecitas?|chelas?|chelitas?|birras?|tragos?|traguitos?|licor(?:es)?|pisco|whisky|ron|vodka|tequila|sangria|cocteles|coctel|alcohol|(?:el|un|de|en)\s+vino|^vino|vinos|cigarr(?:o|os|illos?)|vapes?)\b/, /bebida|alcohol|antojo|gusto|ocio|fiesta|salida|divers|entreten/],
  ['wants', /\b(?:antojos?|antojitos?|golosinas?|dulces?|chocolates?|helados?|postres?|snacks?|chucherias?)\b/, /antojo|gusto|dulce|snack/],
  ['wants', /\b(?:bar|bares|discotecas?|juergas?|fiestas?|cine|conciertos?|videojuegos?|netflix|spotify|disney|hbo|karaoke|casino|apuestas?|loteria|parque\s+de\s+diversiones|vacaciones)\b/, /salida|ocio|entreten|divers|fiesta|gusto|suscrip|juego|viaje/],
  ['needs', /\b(?:accidentes?|emergencias?|urgencias?|clinicas?|hospital(?:es)?|medic[oa]s?|doctor(?:a|es)?|medicinas?|medicamentos?|farmacias?|boticas?|pastillas|dentistas?|ambulancias?|operacion|cirugia|radiografias?|inyecci?on(?:es)?|vacunas?|salud)\b/, /salud|medic|farmacia|emergencia|imprevisto|seguro/],
  ['needs', /\b(?:alquiler|arriendo|hipoteca|vivienda|(?:recibo|pago)s?\s+de\s+(?:la\s+|el\s+)?(?:luz|agua|gas|internet)|electricidad|(?:la|de|en)\s+luz|^luz|(?:el|de|en)\s+(?:agua|gas)|gasfitero|electricista)\b/, /renta|alquiler|vivienda|casa|hogar|servicio/],
  ['needs', /\b(?:taxis?|bus|buses|micros?|combis?|mototaxis?|colectivo|metro|metropolitano|pasajes?|gasolina|combustible|peajes?|transporte)\b/, /transporte|movilidad|pasaje|auto|carro/],
  ['needs', /\b(?:supermercado|mercado|viveres|abarrotes|verduras?|frutas?|arroz|pan|leche|huevos|almuerzos?|menu|comida)\b/, /comida|aliment|mercado|super|despensa/],
  ['needs', /\b(?:colegio|universidad|matricula|pension\s+escolar|utiles\s+escolares)\b/, /educa|estudio|colegio|universidad/],
  ['savings', /\b(?:ahorros?|inversion(?:es)?|acciones|deposito\s+a\s+plazo|fondo\s+de\s+(?:emergencia|inversion|ahorro)s?)\b/, /ahorro|inversion/],
]
const GENERIC_CATEGORY = /\b(?:otros?|varios|general|imprevistos?)\b/

// -> { block, hint } | { mixed: true, leisure } (toca varios bloques) | null
export function classify(text) {
  const f = normName(text)
  let hits = CLASSES.filter(([, re]) => re.test(f))
  // «fondo de emergencia» es ahorro, no una emergencia.
  if (/\bfondo\s+de\s+emergencias?\b/.test(f)) hits = hits.filter(([b]) => b === 'savings')
  if (!hits.length) return null
  if (hits.some(([b]) => b !== hits[0][0])) return { mixed: true, leisure: hits.some(([b]) => b === 'wants') }
  return { block: hits[0][0], hint: hits[0][2] }
}

const EXPLICIT = /\b(?:pon(?:lo|la|er)?|registral[oa]|anotal[oa]|clasifical[oa]|guardal[oa]|va|como|es)\s+(?:un\s+|una\s+)?(?:(?:en|a|de)\s+)?|\bcategoria\s+(?:de\s+)?/g

// Bloque o categoría que el usuario pidió expresamente («…, ponlo en Salidas», «es una necesidad»).
function asked(text, categories) {
  const f = normName(text)
  for (const m of f.matchAll(EXPLICIT)) {
    const tail = f.slice(m.index + m[0].length).split(/[,.;]/)[0]
    const category = findCategory(tail, categories)
    if (category) return { category }
    const block = findBlock(tail)
    if (block) return { block }
  }
  return null
}

const byHint = (list, hint) => {
  for (const part of hint ? hint.source.split('|') : []) { const c = list.find((x) => normName(x.name).includes(part)); if (c) return c }
  return null
}

// Categoría para un gasto. suggested: nombre de categoría, y block: bloque, que propone un modelo.
// -> { category | null, note }
export function pickCategory({ description = '', text = '', suggested = '', block = '' }, categories = []) {
  const inBlock = (id, hint) => {
    const list = categories.filter((c) => c.block === id)
    if (!list.length) return { category: null, note: `No tienes categorías de ${blockOf(id).label}: elige una, o créala en Finanzas.` }
    const own = list.find((c) => normName(c.name) === normName(suggested)) || findCategory(description, list)
      || byHint(list, hint)
    if (own) return { category: own, note: '' }
    const c = list.find((x) => GENERIC_CATEGORY.test(normName(x.name))) || list[0]
    return { category: c, note: list.length > 1 ? `No tienes una categoría específica: puse una de ${blockOf(id).label}. Cámbiala si quieres.` : '' }
  }
  const cls = classify(description) || classify(text)
  const leisure = cls && (cls.block === 'wants' || cls.leisure)
  const want = asked(text, categories)
  if (want?.category && !(leisure && want.category.block === 'needs')) return { category: want.category, note: '' }
  if (want?.block && !(leisure && want.block === 'needs')) return inBlock(want.block, cls?.hint)
  const unsure = { category: null, note: 'No me queda claro qué tipo de gasto es: elige la categoría.' }
  if (cls?.mixed) return unsure
  if (cls) return inBlock(cls.block, cls.hint)
  const named = findCategory(description, categories) || findCategory(text, categories) || categories.find((c) => normName(c.name) === normName(suggested))
  if (named) return { category: named, note: '' }
  return block ? inBlock(block) : unsure
}

// ---------- Monto que se deduce del chat ----------

const RECENT_MESSAGES = 10
const RECENT_MS = 24 * 3600 * 1000

// Ingreso extra que el usuario confirmó hace poco en este chat y que sigue en Finanzas, menos los gastos
// que confirmó después. Es lo único que puede servir de monto sugerido: nunca el disponible total.
// -> { amount (centavos, lo que queda), total, description } | null
export function recentIncome(messages, finance, now = Date.now()) {
  let spent = 0
  for (const m of (Array.isArray(messages) ? messages : []).slice(-RECENT_MESSAGES).reverse()) {
    if (m.ts && now - m.ts > RECENT_MS) return null
    if (m.role !== 'proposal' || m.status !== 'confirmed') continue
    const items = m.items.filter((i) => i.include !== false)
    if (m.kind === 'expense') spent += items.reduce((a, i) => a + i.amount, 0)
    const x = m.kind === 'income' ? items[0] : m.kind === 'finance' ? items.find((i) => i.type === 'extra') : null
    if (!x) continue
    const alive = (finance?.extras || []).some((e) => e.amount === x.amount && e.date === x.date && normName(e.description) === normName(x.description))
    return alive && x.amount > spent ? { amount: x.amount - spent, total: x.amount, description: x.description } : null
  }
  return null
}

// ---------- Tarjeta de gasto ----------

export const isDuplicateExpense = (finance, { amount, date, description }) =>
  finance.expenses.some((x) => x.date === date && x.amount === amount && normName(x.description) === normName(description))

// Efecto previsto (centavos), con el mismo periodSummary que usa Finanzas.
export function expensePreview(finance, todayKey, { amount, date, description, categoryId }) {
  const period = periodOf(finance.period, fromKey(date))
  const category = finance.categories.find((c) => c.id === categoryId)
  const before = periodSummary(finance, period, todayKey)
  const after = periodSummary({ ...finance, expenses: [...finance.expenses, { id: '__preview__', amount, date, description, categoryId, createdAt: 0 }] }, period, todayKey)
  const at = category ? before.blocks.findIndex((b) => b.id === category.block) : -1
  const b = at >= 0 ? after.blocks[at] : null
  const money = (c) => formatMoney(c, finance.currency)
  const warnings = []
  if (after.available < 0) warnings.push(`Supera tu disponible: quedarías en ${money(after.available)}.`)
  if (b && b.free < 0) warnings.push(`Te pasas de ${b.label} (${b.pct} %) por ${money(-b.free)}.`)
  if (category?.block === 'needs' && classify(description)?.block === 'wants') warnings.push('Este gasto suele ir en Gustos, no en Necesidades.')
  if (isDuplicateExpense(finance, { amount, date, description })) warnings.push('Ya registraste uno igual ese día (mismo monto y concepto).')
  const fixed = finance.fixedExpenses.find((r) => r.active && namesRule(r, description))
  if (fixed) warnings.push(`Ya tienes el gasto fijo «${fixed.name}» (día ${fixed.day}), que se carga solo: confirma solo si este es aparte.`)
  return {
    period_label: periodLabel(period), current_period: todayKey >= period.start && todayKey <= period.end,
    available_before: before.available, available_after: after.available, budget_method: splitText(after.split),
    block: b && { label: b.label, pct: b.pct, free_before: before.blocks[at].free, free_after: b.free },
    warnings,
  }
}

// ---------- Gastos fijos: ¿cuál? ----------

const WEAK = new Set(['gasto', 'gastos', 'fijo', 'fijos', 'pago', 'pagos', 'mes', 'mensual', 'mensualidad', 'cuota', 'suscripcion', 'servicio', 'servicios', 'plan', 'ese', 'esa', 'este', 'esta', 'eso', 'elimina', 'borra', 'quita', 'ya', 'no'])
const SYNONYMS = [['gym', 'gimnasio', 'gimnacio'], ['alquiler', 'renta', 'arriendo', 'depa', 'departamento'], ['luz', 'electricidad'], ['celular', 'telefono', 'cel', 'movil'], ['internet', 'wifi'], ['carro', 'auto', 'coche'], ['universidad', 'uni']]
const same = (a, b) => (Math.min(a.length, b.length) >= 3 ? tokenScore(a, b) >= 0.7 : a === b) || SYNONYMS.some((s) => s.includes(a) && s.includes(b))
const strong = (text) => nameTokens(text).filter((w) => !WEAK.has(w))
const hitsOf = (name, text) => { const said = strong(text); return strong(name).filter((n) => said.some((w) => same(w, n))).length }
const namesRule = (r, text) => { const n = strong(r.name).length; return n > 0 && hitsOf(r.name, text) === n }

// Gastos fijos de los que habla un texto: por palabras del nombre y, si no hay, por su categoría.
// Con varios igual de probables los devuelve todos: hay que preguntar.
export function matchFixedExpenses(text, rules, categories = []) {
  const scored = rules.map((r) => ({ r, n: hitsOf(r.name, text) }))
  const best = Math.max(0, ...scored.map((x) => x.n))
  if (best) return scored.filter((x) => x.n === best).map((x) => x.r)
  const said = words(text)
  const cats = categories.filter((c) => nameTokens(c.name).some((n) => !/^(?:gastos?|fijos?)$/.test(n) && said.some((w) => same(w, n)))).map((c) => c.id)
  return rules.filter((r) => cats.includes(r.categoryId))
}

export const fixedLabel = (r, currency) => `${r.name} (${formatMoney(r.amount, currency)} · día ${r.day}${r.active ? '' : ' · pausado'})`

// Estado actual de un gasto fijo propuesto para borrar: si sigue igual y qué deja de cargarse.
export function fixedDeletePreview(finance, todayKey, item) {
  const r = finance.fixedExpenses.find((x) => x.id === item.id)
  if (!r) return { missing: true }
  if (r.name !== item.name || r.amount !== item.amount || r.day !== item.day) return { changed: fixedLabel(r, finance.currency) }
  const horizon = fromKey(todayKey)
  const to = `${horizon.getFullYear() + 5}-12-31`
  return { registered: finance.expenses.filter((x) => x.ruleId === r.id).length, next: projectedBetween(expenseRule(r), todayKey, to, todayKey)[0]?.date || '' }
}
