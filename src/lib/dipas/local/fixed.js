// Ingresos fijos en modo Local: «cambia mi sueldo a los días 2 de cada mes», «el lunes me pagan mi
// sueldo, me van a empezar a pagar los 20», «crea un ingreso fijo de 500 los 15 llamado Abono». Solo
// interpreta y pregunta; la validación, el efecto y la tarjeta son los de propose_fixed_income.
//
// Un ingreso fijo tiene UN día del mes. Una fecha suelta («el lunes») es un pago puntual: no cambia el
// día fijo ni registra dinero que aún no llega; como mucho se agenda un recordatorio de cobro.
//
// parseFixed(text, today, rules) -> null (no habla de un ingreso fijo)
//   | { line }                                     respuesta directa (no se puede, o falta precisar)
//   | { name, words, isNew, day, amount, when, start, change, scope }
import { fromKey, toKey, weekdayIndex, DAY_NAMES } from '../../dates.js'
import { formatMoney } from '../../finance.js'
import { effectiveDay, incomeRule, nextOccurrence } from '../../recurrence.js'
import { isPayday, paydayText, ruleAfter } from '../fixedIncome.js'
import { cleanText, normName } from '../schemas.js'
import { findDate } from './dates.js'
import { incomeAmounts } from './income.js'
import { chooseOptions, reply, tool, whenLabel } from './edit.js'
import { words } from './match.js'
import { maskQuotes } from './titles.js'
import { capFirst, collapse, fold, MONTH_RE, MONTHS, toInt, WEEKDAY_RE } from './text.js'

const NOUNS = [
  [/\bsueldos?\b/, 'Sueldo'], [/\bsalarios?\b/, 'Salario'], [/\bnomina\b/, 'Nómina'], [/\bpension\b/, 'Pensión'],
  [/\bmensualidad\b/, 'Mensualidad'], [/\bmesada\b/, 'Mesada'], [/\bhonorarios\b/, 'Honorarios'], [/\bquincena\b/, 'Quincena'],
  [/\b(?:mi|mis|el|un|del?|su|otro|nuevo)\s+abonos?\b/, 'Abono'], [/\bingresos?\s+fijos?\b/, ''],
]
const SALARY = /\b(?:sueldo|salario|nomina|quincena|mensualidad|trabajo|ingreso\s+fijo)\b/ // nombres equivalentes
const CHANGE = /\b(?:cambi\w*|mueve\w*|mover\w*|pasa(?:r|me|lo|la)?|ajusta\w*|edita\w*|modifica\w*|actualiza\w*|pon(?:me|er|le)?|reprograma\w*|corrige\w*|corregir\w*)\b/
const CREATE = /\b(?:crea\w*|agrega\w*|anad[ei]\w*|registra\w*|programa\w*|configura\w*|nuevo|otro)\b/
const IS_NEW = /\b(?:crea\w*|nuevo|otro)\b/
const PAY = /\bme\s+(?:pagan|pagaran|abonan|abonaran|depositan|depositaran|transfieren|llega|cae|cancelan)\b|\b(?:van?|empiezan?|empezaran?|comienzan?)\s+a\s+(?:(?:empezar|comenzar)\s+a\s+)?(?:pagar|abonar|depositar)(?:me)?\b|\b(?:cobro|cobrare|recibo|recibire)\b/
const PAST = /\bme\s+(?:pagaron|pago|depositaron|deposito|abonaron|abono|transfirieron|yapearon)\b|\b(?:cobre|recibi)\b/
const OTHER = /\b(?:elimin|borr|quit)\w*|\b(?:recordatorio|evento|habito|cobro\s+de)\b/ // lo atiende otra parte del diálogo
const SWITCH = /\b(?:paus|desactiv|activ|reactiv)(?:a|ar|es|e)\b/
const FIXED_EXPENSE = /\b(?:gastos?\s+fijos?|alquiler|renta|suscripcion|cuota|internet|luz|agua|recibo\s+de)\b/
// El cambio vale de aquí en adelante, no solo esta vez.
const FROM_NOW = /\b(?:ahora|siempre|a\s+partir|desde|empez\w*|empiez\w*|comenz\w*|comienz\w*|cada\s+mes|todos\s+los\s+meses)\b/

const N = '(\\d{1,2}|primero|cinco|diez|quince|veinte|treinta)'
const NOT_MONEY = `(?!\\s*(?:soles?|mil|lucas|pesos?|dolares|euros|%|[.,:/]\\d|\\d|de\\s+(?:${MONTH_RE})\\b))`
const AND = `(?:\\s*(?:,|y|e)\\s*(?:los\\s+|el\\s+)?(?:dias?\\s+)?${N}\\b${NOT_MONEY})?`
const EVERY = [
  new RegExp(`\\b(?:(?:a|todos|para)\\s+)?los\\s+(?:dias?\\s+)?${N}\\b${NOT_MONEY}${AND}(?:\\s+de\\s+(?:cada\\s+mes|todos\\s+los\\s+meses))?`),
  new RegExp(`\\b(?:(?:para\\s+el|el|al?|cada)\\s+)?(?:dias?\\s+)?${N}\\b${NOT_MONEY}${AND}\\s+de\\s+(?:cada\\s+mes|todos\\s+los\\s+meses)\\b`),
  new RegExp(`\\bcada\\s+(?:dia\\s+)?${N}\\b(?!\\s+(?:dias|semanas))${NOT_MONEY}`),
]
const SOURCE = /\b(?:del|de\s+los)\s+(?:dias?\s+)?\d{1,2}\s+(?=(?:al?|para)\b)/ // «del 5 al 20»
const MONTH_END = /(?<!\beste\s)\b(?:(?:a|los|cada|al?)\s+)?(?:fin|fines|finales)\s+de\s+(?:cada\s+)?mes\b|\b(?:el\s+)?ultimo\s+dia\s+(?:del?|de\s+cada)\s+mes\b/
const MONTH_START = /\b(?:el\s+)?primer\s+dia\s+(?:del?|de\s+cada)\s+mes\b|\b(?:los\s+)?primeros\s+de\s+(?:cada\s+)?mes\b/
const ONE_DAY = new RegExp(`\\b(?:al|el|a|para\\s+el)\\s+(?:dia\\s+)?${N}\\b${NOT_MONEY}`)
const UNSUPPORTED = new RegExp(`\\bcada\\s+\\d+\\s+(?:dias|semanas)\\b|\\bsemanal(?:mente)?\\b|\\b(?:los|cada|todos\\s+los)\\s+(?:${WEEKDAY_RE})s?\\b`)
const START = new RegExp(`\\b(?:a\\s+partir\\s+de|desde)\\s+(${MONTH_RE})\\b|\\b(?:a\\s+partir\\s+del?|desde\\s+el|el)\\s+(?:proximo\\s+mes|mes\\s+que\\s+viene|siguiente\\s+mes)\\b`)

const cut = (s, m) => `${s.slice(0, m.index)}${'|'.repeat(m[0].length)}${s.slice(m.index + m[0].length)}`
const dayNum = (t) => (t === 'primero' ? 1 : toInt(t))

// Día(s) del mes que se repiten. -> { days: [n], rest } (rest: el texto sin ese tramo) o null.
function everyMonth(text, weak = false) {
  const f = fold(text)
  for (const [re, day] of [[MONTH_END, 31], [MONTH_START, 1]]) { const m = re.exec(f); if (m) return { days: [day], rest: cut(text, m) } }
  for (const re of weak ? [...EVERY, ONE_DAY] : EVERY) {
    const m = re.exec(f)
    if (m) return { days: [...new Set(m.slice(1).filter(Boolean).map(dayNum))], rest: cut(text, m) }
  }
  return null
}

function startOf(f, today) {
  const m = START.exec(f)
  if (!m) return null
  const mon = m[1] ? MONTHS[m[1]] : (today.getMonth() + 1) % 12
  const year = today.getFullYear() + (mon < today.getMonth() ? 1 : 0)
  return { m, date: mon === today.getMonth() ? '' : toKey(new Date(year, mon, 1)) }
}

const badDay = (n) => `El día ${n} no existe: tiene que ser del 1 al 31.`

export function parseFixed(rawText, today, rules = []) {
  const q = maskQuotes(String(rawText || '').normalize('NFC').trim())
  const src = q.text
  const f0 = fold(src)
  const noun = NOUNS.find(([re]) => re.test(f0))
  const change = CHANGE.test(f0)
  if (!src || OTHER.test(f0) || (/[?¿]/.test(src) && !change)) return null
  const known = rules.some((r) => shared(r.name, f0) > 0)
  if (!noun && !known) {
    return change && everyMonth(src) && FIXED_EXPENSE.test(f0) ? { line: 'Los gastos fijos se cambian en Finanzas. Desde aquí puedo eliminarlos, y cambiar ingresos fijos.' } : null
  }
  if (noun && SWITCH.test(f0)) return { line: 'Pausar, activar o eliminar un ingreso fijo se hace en Finanzas. Yo puedo crearlo o cambiarle el día o el monto.' }

  let s = src
  const from = SOURCE.exec(fold(s))
  if (from) s = cut(s, from)
  const start = startOf(fold(s), today)
  if (start) s = cut(s, start.m)
  const every = everyMonth(s)
  if (every) s = every.rest
  if (PAST.test(f0) && !every) return null // «me pagaron el sueldo»: income.js
  if (!every && !change && (/\b(?:extra|adicional)\b/.test(f0) || (noun?.[1] === 'Abono' && !PAY.test(f0)))) return null
  const active = change || CREATE.test(f0) || PAY.test(f0)
  if (!every && !active) return null
  if (!noun && !(every && active) && !change) return null
  if (!every && UNSUPPORTED.test(f0)) return { line: 'Los ingresos fijos van por día del mes (1 a 31), no por semana. Dime un día, p. ej. «los 15 de cada mes».' }

  let day = every?.days[0] ?? null
  let when = null
  let scope = false
  const d = findDate(s, today)
  if (d?.error) return { line: `${d.error} ¿Qué fecha es?` }
  if (d) {
    const key = d.date
    if (d.statedWeekday != null && weekdayIndex(fromKey(key)) !== d.statedWeekday) return { line: `El ${fromKey(key).toLocaleDateString('es', { day: 'numeric', month: 'long' })} cae en ${DAY_NAMES[weekdayIndex(fromKey(key))].toLowerCase()}, no en ${DAY_NAMES[d.statedWeekday].toLowerCase()}. ¿Qué fecha es?` }
    s = cut(s, { index: d.start, 0: src.slice(d.start, d.end) })
    if (!every && d.kind === 'daynum' && (change || CREATE.test(f0) || FROM_NOW.test(f0))) day = fromKey(key).getDate()
    else {
      when = key
      // «cámbialo al lunes», «me pagan el 28»: ¿solo esta vez o siempre?
      scope = !every && (change || d.kind === 'daynum')
    }
  } else if (!every && change) {
    const one = everyMonth(s, true)
    if (one) { day = one.days[0]; s = one.rest }
  }
  if (every?.days.length > 1) return { line: `Un ingreso fijo tiene un solo día. Para cobrar los ${every.days.join(' y ')} hacen falta dos, cada uno con su monto. Dime uno, p. ej. «crea un ingreso fijo de 800 los ${every.days[0]} llamado Sueldo 1».` }
  if (day != null && (day < 1 || day > 31)) return { line: badDay(day) }

  const fs = fold(s)
  const amounts = incomeAmounts(s, null).filter((a) => !/^[a-z]/.test(fs.slice(a.end)))
  const named = /\b(?:llamad[oa]|con\s+(?:el\s+)?nombre(?:\s+de)?|que\s+se\s+llame)\s+([^|,.;]+)/.exec(fs)
  const own = q.quotes[0] || (named ? s.slice(named.index + named[0].length - named[1].length, named.index + named[0].length) : '')
  return {
    name: cleanText(own ? capFirst(collapse(own)) : noun?.[1] || '', 60), words: `${fs} ${fold(own)}`, isNew: IS_NEW.test(f0),
    day, amount: amounts.length === 1 ? amounts[0].cents : null, when, start: start?.date || '', change, scope,
  }
}

// ---------- ¿Cuál de los ingresos fijos? ----------

const WEAK = new Set(['ingreso', 'ingresos', 'fijo', 'fijos', 'mes', 'pago', 'dia', 'de', 'del', 'la', 'el', 'los', 'las', 'mi', 'y', 'a'])
// Palabras del nombre que aparecen en el texto («Depa 2B – Carlos» en «cambia depa 2b al 12»).
function shared(name, f) {
  const text = new Set(words(f).flatMap((w) => [w, w.replace(/s$/, '')]))
  return words(name).filter((w) => !WEAK.has(w) && text.has(w)).length
}

function matches(fx, rules) {
  const scored = rules.map((r) => ({ r, n: shared(r.name, fx.words) }))
  const best = Math.max(0, ...scored.map((x) => x.n))
  if (best) return scored.filter((x) => x.n === best).map((x) => x.r)
  if (SALARY.test(fold(fx.name || 'ingreso fijo'))) return fx.name ? rules.filter((r) => SALARY.test(fold(r.name))) : rules
  return []
}

// ---------- Diálogo ----------

const money = (c, env) => formatMoney(c, env.currency || 'MXN')
const optionOf = (r, env) => ({ id: r.id, name: r.name, label: `${r.name} (${money(r.amount, env)} · día ${r.day}${r.active ? '' : ' · pausado'})` })
const list = (opts) => opts.map((o, i) => `${i + 1}. ${o.label}`).join('\n')
const ask = (p, need, text, extra = {}) => ({ ask: { ...p, ...extra, need }, text })
const rulesOf = (env) => env.fixedIncomes || []
const whichText = (opts) => `¿Cuál ingreso fijo cambio?\n${list(opts)}\nResponde con el número o el nombre.`
const scopeText = (p, env) => `¿Es solo esta vez o cambia siempre?\n1. Solo esta vez: agendo un recordatorio de cobro ${whenLabel(p.when, env.today)}\n2. Siempre: pasa a ${paydayText(fromKey(p.when).getDate())}`

export function handleFixed(fx, env) {
  if (fx.line) return reply(fx.line)
  const { words: _w, ...p } = { kind: 'fixed', id: '', ...fx }
  if (fx.isNew) return next(p, env)
  const hits = matches(fx, rulesOf(env))
  if (hits.length === 1) return next({ ...p, id: hits[0].id }, env)
  if (hits.length) { const options = hits.map((r) => optionOf(r, env)); return ask(p, 'choice', whichText(options), { options }) }
  if (rulesOf(env).length && fx.change) {
    const options = [...rulesOf(env).map((r) => optionOf(r, env)), { id: '', name: p.name || 'Nuevo', label: `Crear uno nuevo${p.name ? `: ${p.name}` : ''}` }]
    return ask(p, 'choice', `No tienes un ingreso fijo «${p.name}». ${whichText(options)}`, { options })
  }
  return next(p, env)
}

// Pago puntual sin cambiar el día fijo: un recordatorio. Nunca se registra dinero que aún no llega.
function oneOff(p, rule, env) {
  const auto = rule && nextOccurrence(incomeRule(rule), env.today)
  if (auto?.date === p.when) return reply(`«${rule.name}» ya se abona solo ${whenLabel(p.when, env.today)}: no hay nada que cambiar.`)
  const amount = p.amount || rule?.amount
  const name = rule?.name || p.name
  return tool('propose_events', { events: [{ title: `Cobro de ${name || 'ingreso'}`.slice(0, 60), date: p.when, note: amount ? money(amount, env) : '' }] }, {},
    `Te propongo un recordatorio de cobro: no suma dinero hasta que lo recibas.${rule ? ` Tu ingreso fijo sigue igual (${paydayText(rule.day)}).` : ''} Si el día cambia siempre, dímelo, p. ej. «${rule ? 'cambia' : 'programa'} mi ${(name || 'sueldo').toLowerCase()} a los ${fromKey(p.when).getDate()} de cada mes».`)
}

function next(p, env) {
  const rule = p.id ? rulesOf(env).find((r) => r.id === p.id) : null
  if (p.id && !rule) return reply('Ese ingreso fijo ya no existe.')
  if (p.scope && !(rule && isPayday(rule.day, p.when))) return ask(p, 'scope', scopeText(p, env))
  if (!p.day && p.when) return oneOff(p, rule, env)
  if (!p.day && !(rule && p.amount)) return ask(p, 'day', rule ? `«${rule.name}» se abona ${paydayText(rule.day)}. ¿A qué día del mes lo cambio?` : '¿Qué día del mes te lo pagan? (1 a 31)')
  if (!rule && !p.name) return ask(p, 'name', '¿Cómo se llama ese ingreso? (p. ej. «Sueldo»)')
  if (!rule && !p.amount) return ask(p, 'amount', `${p.isNew ? '' : `No tienes un ingreso fijo «${p.name}». `}Lo creo para ${paydayText(p.day)}: ¿de cuánto es?`)
  const day = p.day || rule.day
  const amount = p.amount || rule.amount
  if (rule && day === rule.day && amount === rule.amount && !p.start) {
    return p.when && !isPayday(day, p.when) ? oneOff(p, rule, env) : reply(`«${rule.name}» ya se abona ${paydayText(day)} (${money(amount, env)}): no hay nada que cambiar.`)
  }
  const dup = !rule && rulesOf(env).some((r) => normName(r.name) === normName(p.name))
  return tool('propose_fixed_income', {
    ...(rule ? { id: rule.id } : { name: p.name, ...(dup ? { separate: true } : {}) }),
    ...(p.day ? { day: p.day } : {}), ...(p.amount ? { amount: p.amount / 100 } : {}),
    ...(p.start ? { start_date: p.start } : {}), ...(p.when ? { payment_date: p.when } : {}),
  }, {}, `${p.when ? whenText(p, rule, day, amount, env) : 'Revisa la tarjeta y confirma.'}`)
}

// «El lunes me pagan… y me van a empezar a pagar los 20»: ¿el lunes es ya un día 20?
function whenText(p, rule, day, amount, env) {
  const after = ruleAfter({ fixedIncomes: rule ? [rule] : [] }, { id: rule?.id || '', name: p.name, amount, day, startDate: p.start }, env.today)
  const first = nextOccurrence(incomeRule(after), env.today)?.date
  const label = whenLabel(p.when, env.today)
  if (first === p.when) return `${label.charAt(0).toUpperCase()}${label.slice(1)} ya es día de pago: será el primer abono con el día nuevo. Revisa la tarjeta y confirma.`
  const d = fromKey(p.when)
  return `${label.charAt(0).toUpperCase()}${label.slice(1)} no es día ${effectiveDay(day, d.getFullYear(), d.getMonth())}, así que lo trato aparte: ${rule ? 'cambio el día fijo' : 'creo el ingreso fijo'} y te agendo un recordatorio de ese cobro, que no suma dinero hasta que lo recibas. Desmarca lo que no quieras.`
}

const ONCE = /^(?:1|uno|la\s+1|(?:la|el)\s+primer[oa]|(?:solo\s+)?(?:por\s+)?(?:esta|una)\s+vez|solo\s+(?:este|ese)\s+(?:mes|pago|dia)|este\s+mes)$/
const ALWAYS = /^(?:2|dos|la\s+2|(?:la|el)\s+segund[oa]|siempre|(?:cambia\s+)?(?:todos\s+los|cada)\s+mes(?:es)?|cambia\s+siempre|para\s+siempre)$/

export function fillFixed(p, body, c, env) {
  if (/[?¿\n]/.test(body)) return null
  const today = fromKey(env.today)
  if (p.need === 'choice') {
    const r = chooseOptions(p.options, body, c)
    if (r?.picked?.length !== 1) return r ? ask(p, 'choice', `Uno a la vez. ${whichText(r.narrowed || p.options)}`) : null
    const { options: _o, ...rest } = p
    return next({ ...rest, id: r.picked[0].id }, env)
  }
  if (p.need === 'scope') {
    if (ONCE.test(c)) return next({ ...p, scope: false }, env)
    return ALWAYS.test(c) ? next({ ...p, scope: false, day: fromKey(p.when).getDate(), when: null }, env) : null
  }
  if (p.need === 'day') {
    const m = everyMonth(body, true) || (/^\d{1,2}$/.test(c) ? { days: [Number(c)], rest: '' } : /^(?:el\s+)?dia\s+\d{1,2}$/.test(c) ? { days: [Number(c.match(/\d+/)[0])], rest: '' } : null)
    if (!m || m.days.length > 1 || words(m.rest).length > 3) return null
    return m.days[0] >= 1 && m.days[0] <= 31 ? next({ ...p, day: m.days[0] }, env) : ask(p, 'day', `${badDay(m.days[0])} ¿Qué día es?`)
  }
  if (p.need === 'amount') {
    const a = incomeAmounts(body, today)
    return a.length === 1 && c.split(' ').length <= 6 ? next({ ...p, amount: a[0].cents }, env) : null
  }
  const name = cleanText(maskQuotes(body).quotes[0] || capFirst(body.replace(/^\s*(?:se\s+llama|ll[aá]malo|ponle)\s+/i, '')), 60)
  return name && c.split(' ').length <= 6 ? next({ ...p, name }, env) : null
}

export function fixedPrompt(p, env) {
  if (p.need === 'choice') return whichText(p.options)
  if (p.need === 'scope') return scopeText(p, env)
  return { day: '¿Qué día del mes es? (1 a 31)', amount: '¿De cuánto es? (p. ej. «2000»)', name: '¿Cómo se llama ese ingreso?' }[p.need]
}
