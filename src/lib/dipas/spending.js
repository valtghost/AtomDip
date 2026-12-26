// Gastos puntuales y borrado de gastos fijos desde Dipas (lógica pura). La usan el modo Local, la
// herramienta de los modelos y la tarjeta, así que los tres clasifican y calculan igual.
//
// Clasificar = elegir el BLOQUE (Necesidades, Gustos, Ahorro / Inversión) y sugerir una etiqueta, mejor una
// que el usuario ya use. El bloque de lo claro se decide aquí y no lo cambia un modelo:
//   ocio, alcohol y extras -> Gustos (nunca Necesidades); salud, emergencias, vivienda, transporte y
//   comida básica -> Necesidades. Lo que no está claro se queda sin bloque y se elige en la tarjeta.
import { fromKey } from '../dates.js'
import { formatMoney, periodLabel, periodOf, periodSummary } from '../finance.js'
import { splitText } from '../budgetSplit.js'
import { expenseRule, projectedBetween } from '../recurrence.js'
import { forRules } from './english.js'
import { normName } from './schemas.js'
import { cleanTag, tagKey } from '../tags.js'
import { findBlock, findTag } from './local/purchase.js'
import { nameTokens, tokenScore, words } from './local/match.js'
import { tr, m } from '../i18n.js'

// ---------- Clasificación ----------

// [bloque, palabras del gasto, etiquetas del usuario que le van (las primeras, preferidas), etiqueta si no hay]
const CLASSES = [
  ['wants', /\b(?:cervezas?|cervecitas?|chelas?|chelitas?|birras?|tragos?|traguitos?|licor(?:es)?|pisco|whisky|ron|vodka|tequila|sangria|cocteles|coctel|alcohol|(?:el|un|de|en)\s+vino|^vino|vinos|cigarr(?:o|os|illos?)|vapes?)\b/, /bebida|alcohol|antojo|gusto|ocio|fiesta|salida|divers|entreten/, m('Bebidas')],
  ['wants', /\b(?:antojos?|antojitos?|golosinas?|dulces?|chocolates?|helados?|postres?|snacks?|chucherias?)\b/, /antojo|gusto|dulce|snack/, m('Antojos')],
  ['wants', /\b(?:bar|bares|discotecas?|juergas?|fiestas?|cine|conciertos?|videojuegos?|netflix|spotify|disney|hbo|karaoke|casino|apuestas?|loteria|parque\s+de\s+diversiones|vacaciones)\b/, /salida|ocio|entreten|divers|fiesta|gusto|suscrip|juego|viaje/, m('Salidas')],
  ['needs', /\b(?:accidentes?|emergencias?|urgencias?|clinicas?|hospital(?:es)?|medic[oa]s?|doctor(?:a|es)?|medicinas?|medicamentos?|farmacias?|boticas?|pastillas|dentistas?|ambulancias?|operacion|cirugia|radiografias?|inyecci?on(?:es)?|vacunas?|salud)\b/, /salud|medic|farmacia|emergencia|imprevisto|seguro/, m('Salud')],
  ['needs', /\b(?:alquiler|arriendo|hipoteca|vivienda|(?:recibo|pago)s?\s+de\s+(?:la\s+|el\s+)?(?:luz|agua|gas|internet)|electricidad|(?:la|de|en)\s+luz|^luz|(?:el|de|en)\s+(?:agua|gas)|gasfitero|electricista)\b/, /renta|alquiler|vivienda|casa|hogar|servicio/, m('Hogar')],
  ['needs', /\b(?:taxis?|bus|buses|micros?|combis?|mototaxis?|colectivo|metro|metropolitano|pasajes?|gasolina|combustible|peajes?|transporte)\b/, /transporte|movilidad|pasaje|auto|carro/, m('Transporte')],
  ['needs', /\b(?:supermercado|mercado|viveres|abarrotes|verduras?|frutas?|arroz|pan|leche|huevos|almuerzos?|menu|comida)\b/, /comida|aliment|mercado|super|despensa/, m('Comida')],
  ['needs', /\b(?:colegio|universidad|matricula|pension\s+escolar|utiles\s+escolares)\b/, /educa|estudio|colegio|universidad/, m('Educación')],
  ['savings', /\b(?:ahorros?|inversion(?:es)?|acciones|deposito\s+a\s+plazo|fondo\s+de\s+(?:emergencia|inversion|ahorro)s?)\b/, /ahorro|inversion/, m('Ahorro')],
]

// -> { block, hint, tag } | { mixed: true, leisure } (toca varios bloques) | null
export function classify(text) {
  const f = normName(forRules(text))
  let hits = CLASSES.filter(([, re]) => re.test(f))
  // «fondo de emergencia» es ahorro, no una emergencia.
  if (/\bfondo\s+de\s+emergencias?\b/.test(f)) hits = hits.filter(([b]) => b === 'savings')
  if (!hits.length) return null
  if (hits.some(([b]) => b !== hits[0][0])) return { mixed: true, leisure: hits.some(([b]) => b === 'wants') }
  return { block: hits[0][0], hint: hits[0][2], tag: hits[0][3] }
}

const EXPLICIT = /\b(?:pon(?:lo|la|er)?|registral[oa]|anotal[oa]|clasifical[oa]|guardal[oa]|va|como|es)\s+(?:un\s+|una\s+)?(?:(?:en|a|de)\s+)?|\b(?:categoria|etiqueta)\s+(?:de\s+)?/g

// Bloque o etiqueta que el usuario pidió expresamente («…, ponlo en Salidas», «es una necesidad»).
function asked(text, tags) {
  const f = normName(text)
  for (const m of f.matchAll(EXPLICIT)) {
    const tail = f.slice(m.index + m[0].length).split(/[,.;]/)[0]
    const block = findBlock(tail)
    if (block) return { block }
    const tag = findTag(tail, tags)
    if (tag) return { block: tag.block, tag: tag.name }
  }
  return null
}

const byHint = (list, hint) => {
  for (const part of hint ? hint.source.split('|') : []) { const t = list.find((x) => normName(x.name).includes(part)); if (t) return t }
  return null
}

// Dónde va un gasto. tag y block: lo que propone un modelo; tags: las etiquetas del usuario ({ name, block }).
// -> { block ('' = lo elige el usuario), tag ('' = ninguna), note }
export function placeExpense({ description = '', text = '', tag = '', block = '' }, tags = []) {
  const known = (name) => tags.find((t) => tagKey(t.name) === tagKey(name))
  const cls = classify(description) || classify(text)
  const want = asked(text, tags)
  const label = (id) => {
    if (want?.tag) return want.tag
    if (tag) return known(tag)?.name || cleanTag(tag)
    const own = tags.filter((t) => t.block === id)
    return (findTag(description, own) || byHint(own, cls?.hint) || findTag(description, tags) || byHint(tags, cls?.hint))?.name || (cls?.block === id ? tr(cls.tag) : '')
  }
  const at = (id) => ({ block: id, tag: label(id), note: '' })
  const leisure = cls && (cls.block === 'wants' || cls.leisure)
  if (want && !(leisure && want.block === 'needs')) return at(want.block)
  const unsure = { block: '', tag: label(''), note: tr('No me queda claro qué tipo de gasto es: elige el bloque.') }
  if (cls?.mixed) return unsure
  if (cls) return at(cls.block)
  const near = findTag(description, tags) || findTag(text, tags)
  if (near) return { ...at(near.block), tag: tag ? label('') : near.name }
  if (block) return at(block)
  return known(tag) ? at(known(tag).block) : unsure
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
export function expensePreview(finance, todayKey, { amount, date, description, block, tag = '' }) {
  const period = periodOf(finance.period, fromKey(date))
  const before = periodSummary(finance, period, todayKey)
  const after = periodSummary({ ...finance, expenses: [...finance.expenses, { id: '__preview__', amount, date, description, block: block || 'needs', tag, createdAt: 0 }] }, period, todayKey)
  const at = before.blocks.findIndex((x) => x.id === block)
  const b = at >= 0 ? after.blocks[at] : null
  const money = (c) => formatMoney(c, finance.currency)
  const warnings = []
  if (after.available < 0) warnings.push(tr('Supera tu disponible: quedarías en {amount}.', { amount: money(after.available) }))
  if (b && b.free < 0) warnings.push(tr('Te pasas de {label} ({pct} %) por {over}.', { label: b.label, pct: b.pct, over: money(-b.free) }))
  if (block === 'needs' && classify(description)?.block === 'wants') warnings.push(tr('Este gasto suele ir en Gustos, no en Necesidades.'))
  if (isDuplicateExpense(finance, { amount, date, description })) warnings.push(tr('Ya registraste uno igual ese día (mismo monto y concepto).'))
  const fixed = finance.fixedExpenses.find((r) => r.active && namesRule(r, description))
  if (fixed) warnings.push(tr('Ya tienes el gasto fijo «{name}» (día {day}), que se carga solo: confirma solo si este es aparte.', { name: fixed.name, day: fixed.day }))
  return {
    period_label: periodLabel(period), current_period: todayKey >= period.start && todayKey <= period.end,
    available_before: before.available, available_after: after.available, budget_method: splitText(after.split),
    block: b && { label: b.label, pct: b.pct, free_before: before.blocks[at].free, free_after: b.free },
    warnings, twice: !!fixed || isDuplicateExpense(finance, { amount, date, description }),
  }
}

// ---------- Gastos fijos: ¿cuál? ----------

const WEAK = new Set(['gasto', 'gastos', 'fijo', 'fijos', 'pago', 'pagos', 'mes', 'mensual', 'mensualidad', 'cuota', 'suscripcion', 'servicio', 'servicios', 'plan', 'ese', 'esa', 'este', 'esta', 'eso', 'elimina', 'borra', 'quita', 'ya', 'no'])
const SYNONYMS = [['gym', 'gimnasio', 'gimnacio'], ['alquiler', 'renta', 'arriendo', 'depa', 'departamento'], ['luz', 'electricidad'], ['celular', 'telefono', 'cel', 'movil'], ['internet', 'wifi'], ['carro', 'auto', 'coche'], ['universidad', 'uni']]
const same = (a, b) => (Math.min(a.length, b.length) >= 3 ? tokenScore(a, b) >= 0.7 : a === b) || SYNONYMS.some((s) => s.includes(a) && s.includes(b))
const strong = (text) => nameTokens(text).filter((w) => !WEAK.has(w))
const hitsOf = (name, text) => { const said = strong(text); return strong(name).filter((n) => said.some((w) => same(w, n))).length }
const namesRule = (r, text) => { const n = strong(r.name).length; return n > 0 && hitsOf(r.name, text) === n }

// Gastos fijos de los que habla un texto: por palabras del nombre y, si no hay (y `byTag`), por su etiqueta.
// Con varios igual de probables los devuelve todos: hay que preguntar.
export function matchFixedExpenses(text, rules, byTag = false) {
  const scored = rules.map((r) => ({ r, n: hitsOf(r.name, text) }))
  const best = Math.max(0, ...scored.map((x) => x.n))
  if (best) return scored.filter((x) => x.n === best).map((x) => x.r)
  if (!byTag) return []
  const said = words(text)
  return rules.filter((r) => nameTokens(r.tag || '').some((n) => !/^(?:gastos?|fijos?)$/.test(n) && said.some((w) => same(w, n))))
}

export const fixedLabel = (r, currency) => r.active ? tr('{name} ({amount} · día {day})', { name: r.name, amount: formatMoney(r.amount, currency), day: r.day }) : tr('{name} ({amount} · día {day} · pausado)', { name: r.name, amount: formatMoney(r.amount, currency), day: r.day })

// Estado actual de un gasto fijo propuesto para borrar: si sigue igual y qué deja de cargarse.
export function fixedDeletePreview(finance, todayKey, item) {
  const r = finance.fixedExpenses.find((x) => x.id === item.id)
  if (!r) return { missing: true }
  if (r.name !== item.name || r.amount !== item.amount || r.day !== item.day) return { changed: fixedLabel(r, finance.currency) }
  const horizon = fromKey(todayKey)
  const to = `${horizon.getFullYear() + 5}-12-31`
  return { registered: finance.expenses.filter((x) => x.ruleId === r.id).length, next: projectedBetween(expenseRule(r), todayKey, to, todayKey)[0]?.date || '' }
}
