// Modo Local: preguntas de dinero -> check_purchase o get_finance_snapshot (las mismas herramientas
// que usa el modelo; el cálculo lo hace siempre checkPurchase en código, aquí solo se interpreta).
import { parseAmount } from '../../finance.js'
import { normName } from '../schemas.js'
import { classify } from '../spending.js'
import { findDate } from './dates.js'
import { fold } from './text.js'

const AMOUNT_RE = /(?:(?:s\/\.?|\$|€|usd|mxn|pen|eur|cop|ars|clp)\s*)?(\d{1,3}(?:[.,\s]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)(\s*mil\b)?(?:\s*(?:soles?|pesos?|dolares?|euros?|lucas|bolivares|quetzales|colones))?/g
const PURCHASE_KW = /\b(?:comprar|compra|comprarme|cuesta|cuestan|costaria|vale|valen|gastar|gastarme|gasto|alcanza(?:ria)?|algo\s+de|quiero|precio)\b/g
const MONEY_INTENT = /\b(?:compr\w*|alcanz\w*|gast\w*|cuest\w*|cost\w*|vale|valen|precio|presupuesto|disponible|saldo|finanzas|dinero|plata)\b|\bme\s+(?:queda|quedan|sobra|sobran)\b/

const BLOCK_WORDS = [
  [/\b(?:gustos?|deseos?|caprichos?|ocio)\b/, 'wants'],
  [/\b(?:necesidades|necesidad|basicos)\b/, 'needs'],
  [/\b(?:ahorros?|inversion(?:es)?|invertir|ahorrar)\b/, 'savings'],
]

// Montos del texto (centavos) con su posición; se excluyen horas y fechas.
export function findAmounts(text, today) {
  const f = fold(text)
  const d = today ? findDate(text, today) : null
  const out = []
  let m
  const re = new RegExp(AMOUNT_RE.source, 'g')
  while ((m = re.exec(f))) {
    const start = m.index
    const end = start + m[0].length
    if (/^\s*[:h]\d/.test(f.slice(end, end + 3)) || /\d:$/.test(f.slice(Math.max(0, start - 1), start))) continue
    if (d && !d.error && start < d.end && end > d.start) continue
    const num = m[1].replace(/\s/g, '')
    let cents = parseAmount(num)
    if (cents == null) continue
    if (m[2]) cents *= 1000
    if (cents <= 0) continue
    out.push({ cents, start, end, text: text.slice(start, end).trim() })
  }
  return out
}

// Etiqueta del usuario mencionada (nombre completo, sin tildes; admite singular/plural simple).
export function findTag(text, tags = []) {
  const f = ` ${fold(text).replace(/[^a-z0-9 ]+/g, ' ')} `
  let best = null
  for (const t of tags) {
    const n = normName(t.name).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()
    if (!n) continue
    const variants = new Set([n, n.replace(/s$/, ''), `${n}s`])
    // "Renta / Servicios": también cada parte por separado
    for (const part of n.split(' ')) if (part.length >= 4) variants.add(part)
    for (const v of variants) if (v.length >= 3 && f.includes(` ${v} `) && (!best || v.length > best.len)) best = { tag: t, len: v.length }
  }
  return best?.tag || null
}

export function findBlock(text) {
  const f = fold(text)
  for (const [re, id] of BLOCK_WORDS) if (re.test(f)) return id
  return null
}

// -> null | { kind:'check', amount (unidades), block?, tag?, otherAmounts, unknownTag? }
//         | { kind:'snapshot', focus:'block'|'available'|'summary', block? }
export function parsePurchase(text, { tags = [], today } = {}) {
  const f = fold(text)
  const amounts = findAmounts(text, today)
  const tag = findTag(text, tags)
  // Sin decirlo, por lo que es: «400 en cerveza» -> Gustos, «300 en la clínica» -> Necesidades.
  const block = tag ? tag.block : findBlock(text) || classify(text)?.block || null
  const snapshotAsk = /\bcuanto\s+(?:me\s+)?(?:queda|quedan|tengo|sobra|sobran|hay|llevo)\b|\b(?:resumen|estado)\s+(?:de\s+)?(?:mis\s+)?finanzas\b|\bcomo\s+(?:van|estan|voy\s+con)\s+(?:mis\s+)?finanzas\b|\bmi\s+(?:saldo|disponible|presupuesto)\b|\bque\s+(?:tengo|hay)\s+disponible\b/.test(f)

  if (amounts.length && MONEY_INTENT.test(f)) {
    // El monto de la compra: el primero tras una palabra de compra ("algo de 400", "para 400").
    const kw = [...f.matchAll(PURCHASE_KW)].map((x) => x.index)
    const para = [...f.matchAll(/\bpara\b/g)].map((x) => x.index)
    const anchors = [...kw, ...para].sort((a, b) => a - b)
    let main = null
    for (const a of anchors) { main = amounts.find((x) => x.start > a); if (main) break }
    if (!main) main = amounts[amounts.length - 1]
    let unknownTag = null
    if (!block) {
      const u = /\ben\s+(?:la\s+(?:categoria|etiqueta)\s+)?(?:mis\s+|los\s+|las\s+)?([a-z]{3,})\b/.exec(f.slice(main.end)) || /\ben\s+(?:la\s+(?:categoria|etiqueta)\s+)?(?:mis\s+|los\s+|las\s+)?([a-z]{3,})\b/.exec(f)
      if (u && !/^(?:algo|total|efectivo|cash|tarjeta|linea|oferta|descuento|cuotas|soles|pesos|dolares|euros)$/.test(u[1])) unknownTag = text.slice(f.indexOf(u[1]), f.indexOf(u[1]) + u[1].length)
    }
    return {
      kind: 'check',
      amount: main.cents / 100,
      ...(tag ? { tag: tag.name } : block ? { block } : {}),
      otherAmounts: amounts.filter((x) => x !== main).map((x) => x.text),
      ...(unknownTag ? { unknownTag } : {}),
    }
  }
  if (snapshotAsk || (/\b(?:disponible|saldo|presupuesto)\b/.test(f) && /[?¿]|\bcuanto\b/.test(text + f))) {
    if (block) return { kind: 'snapshot', focus: 'block', block, ...(tag ? { tag: tag.name } : {}) }
    if (/\b(?:resumen|estado|como\s+van|como\s+estan|como\s+voy)\b/.test(f)) return { kind: 'snapshot', focus: 'summary' }
    return { kind: 'snapshot', focus: 'available' }
  }
  return null
}
