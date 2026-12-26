// Dipas opera (lógica pura): crear, corregir y eliminar inversiones; crear, corregir, pausar y reanudar suscripciones y pagos fijos; y cumplir,
// reabrir, abandonar o eliminar metas. Aquí se valida contra lo que escribió el usuario y se arma la tarjeta; si se hace directa o espera
// Confirmar lo decide policy.js. Eliminar una suscripción es eliminar un gasto fijo (propose_delete_fixed_expense).
//
// Tarjetas: 'invest'  { type: create | edit | remove, id?, name, assetType, symbol?, date, expense, amount, currency, rate, base, prev? }
//           'sub'     { type: create | edit | pause | resume, id?, name, sub, day, block, tag, amount, currency, rate, base, prev? }
//           'goalset' { type: complete | reopen | abandon | remove, id, name } | { type: edit, id, name, amount?, currency?, targetDate?, prev } (solo lo que cambia)
// amount va en `currency`; base, en la moneda principal (0: falta el tipo de cambio `rate`, y no se supone ninguno).
import { fromKey, isValidKey } from '../dates.js'
import { BLOCK_IDS, blockOf, formatMoney } from '../finance.js'
import { convert, foreignIn, isRate, needsBaseCurrency, rateText, suggestRate } from '../fx.js'
import { canRemove, canReopen, editGoal, MAX_TITLE, settleGoal } from '../goals.js'
import { ASSET_TYPES, investmentError } from '../investments.js'
import { isDay } from '../recurrence.js'
import { cycleLabel, subError } from '../subs.js'
import { cleanTag } from '../tags.js'
import { fmtOnceLong } from '../habits.js'
import { amountsIn, datesIn } from './goaling.js'
import { fold } from './local/text.js'
import { cleanText, normName, toCents } from './schemas.js'
import { matchFixedExpenses, placeExpense } from './spending.js'
import { locale, tr } from '../i18n.js'

const MAX_NAME = 60
const ok = (value) => ({ ok: true, value })
const fail = (error) => ({ ok: false, error })
const typeName = (id) => ASSET_TYPES.find(([x]) => x === id)?.[1] || ''
export const monthLabel = (m) => new Date(2026, m - 1, 1).toLocaleDateString(locale(), { month: 'long' })

// ---------- Lo que dijo el usuario ----------

const recentOf = ({ turnText = '', userText = '' }) => [...new Set(`${userText}\n${turnText}`.split('\n').filter(Boolean).slice(-6))]

// ¿Cuál? target: id exacto o nombre. Con varias, manda lo que escribió el usuario; si no lo aclara, se pregunta.
// -> { item, sure } | { error }
export function pickTarget(target, list, said, { what, picked = '' }) {
  const names = list.slice(0, 10).map((x) => x.name).join('; ')
  if (!list.length) return { error: `No hay ninguna ${what}: díselo.` }
  const byId = list.find((x) => x.id === target)
  if (byId && picked === byId.id) return { item: byId, sure: true }
  const exact = list.filter((x) => normName(x.name) === normName(String(target || '')))
  const wanted = byId || (exact.length === 1 ? exact[0] : null)
  // El último mensaje que nombra alguna. Un nombre escrito entero gana a los que solo comparten una palabra.
  let named = []
  for (const line of [...said].reverse()) {
    named = matchFixedExpenses(line, list)
    const full = named.filter((x) => ` ${normName(line).replace(/[^a-z0-9ñ]+/g, ' ')} `.includes(` ${normName(x.name).replace(/[^a-z0-9ñ]+/g, ' ').trim()} `))
    if (full.length === 1 && !named.some((x) => x !== full[0] && normName(x.name).startsWith(normName(full[0].name)))) named = full
    if (named.length) break
  }
  if (named.length > 1) return { error: `Hay varias que encajan (${named.slice(0, 10).map((x) => x.name).join('; ')}): pregunta cuál, no elijas tú.` }
  if (named.length === 1) return !target || named[0] === wanted ? { item: named[0], sure: true } : { error: `El usuario habló de «${named[0].name}»: usa esa o pregúntale cuál.` }
  if (list.length > 1) return { error: `Hay varias (${names}): pregunta cuál, no elijas tú.` }
  return wanted || !target ? { item: list[0], sure: false } : { error: `No existe esa ${what}. Lo que hay: ${names}.` }
}
const NOT_SURE = () => tr('No la nombraste: revisa que sea esta.')

function money(input, { finance, today, said }) {
  const cents = toCents(input.amount)
  if (!cents) return fail('Falta un monto válido: pregúntaselo.')
  const line = said.findLast((l) => amountsIn(l, today).some((a) => a.cents === cents))
  if (!line) return fail('El usuario no dijo ese monto: pregúntaselo, no lo supongas.')
  if (needsBaseCurrency(finance)) return fail('Primero tiene que elegir su moneda principal en Finanzas.')
  const currency = foreignIn(line, finance.currency) || finance.currency
  if (input.currency && input.currency !== currency) return fail(`El usuario no dijo que fuera en ${String(input.currency).slice(0, 3)}: pregunta en qué moneda está.`)
  if (currency === finance.currency) return ok({ amount: cents, currency, rate: 0, base: cents })
  const rate = suggestRate(finance, currency)?.rate || 0
  return ok({ amount: cents, currency, rate, base: (rate && convert(cents, rate)) || 0 })
}
const saidDate = (date, { today, said }) => date === today || said.some((l) => datesIn(l, today).some((d) => d.date === date))
const saidDay = (day, { today, said }) => said.some((l) => new RegExp(`(?:^|\\D)0?${day}(?:\\D|$)`).test(l) || datesIn(l, today).some((d) => Number(d.date.slice(8)) === day)
  || (day >= 30 && /\b(?:ultimo\s+dia|fin(?:es)?\s+de\s+mes)\b/.test(fold(l))) || (day === fromKey(today).getDate() && /\bhoy\b/.test(fold(l))))

// ---------- Validación ----------

const twin = (name, list) => list.some((x) => normName(x.name) === normName(name))

// ctx: { today, finance, investments, goals, turnText, userText, picked }
export function validateInvestment(input, ctx) {
  const said = recentOf(ctx)
  const { today, finance, investments } = ctx
  const env = { ...ctx, said }
  const active = investments.items.filter((i) => i.status === 'active')
  const date = input?.date == null ? null : isValidKey(input.date) ? input.date : ''
  if (date === '' || (date && date > today)) return fail('La fecha de compra no es válida o es futura: pregúntala.')
  if (date && !saidDate(date, env)) return fail('El usuario no dijo esa fecha de compra: pregúntala o déjala en hoy.')
  if (input?.action === 'create') {
    const name = cleanText(input.name, MAX_NAME)
    if (!name) return fail('Falta el nombre de la inversión: pregúntalo.')
    if (!ASSET_TYPES.some(([t]) => t === input.asset_type)) return fail('asset_type debe ser crypto, gold, equity o custom.')
    const m = money(input, env)
    if (!m.ok) return m
    const item = { type: 'create', name, assetType: input.asset_type, ...(input.symbol ? { symbol: cleanText(input.symbol, 12).toUpperCase() } : {}), date: date || today, expense: input.register_expense === true, ...m.value }
    const wrong = item.base && investmentError(investmentDraft(item, finance), { finance, today })
    if (wrong) return fail(wrong)
    return ok({ ...item, ...(twin(name, active) ? { warning: tr('Ya tienes una inversión activa con ese nombre.') } : {}) })
  }
  if (input?.action !== 'edit' && input?.action !== 'delete') return fail('action debe ser create, edit o delete.')
  const list = input.action === 'edit' ? active : investments.items
  const p = pickTarget(input.target, list, said, { what: 'inversión', picked: ctx.picked })
  if (p.error) return fail(p.error)
  const inv = p.item
  const base = { id: inv.id, name: inv.name, assetType: inv.assetType, ...(p.sure ? {} : { warning: NOT_SURE() }) }
  const prev = { name: inv.name, amount: inv.costBasis, currency: inv.buyCurrency, date: inv.buyDate }
  if (input.action === 'delete') return ok({ type: 'remove', ...base, date: inv.buyDate, amount: inv.costBasis, currency: inv.buyCurrency, rate: 0, base: 0 })
  const name = cleanText(input.new_name, MAX_NAME) || inv.name
  let sum = { amount: 0, currency: finance.currency, rate: 0, base: 0 }
  if (input.amount != null) {
    const m = money({ ...input, currency: undefined }, env)
    if (!m.ok) return m
    sum = m.value
  }
  if (name === inv.name && !sum.amount && (!date || date === inv.buyDate)) return fail('No hay nada que cambiar: di qué cambia (new_name, amount o date).')
  return ok({ type: 'edit', ...base, name, date: date || inv.buyDate, ...sum, prev })
}

const investmentDraft = (i, finance) => ({ name: i.name, assetType: i.assetType, symbol: i.symbol || '', buyDate: i.date, costBasis: i.amount, buyCurrency: i.currency, ...(i.currency === finance.currency ? {} : { fxRateAtBuy: i.rate }) })

export function validateSubscription(input, ctx) {
  const said = recentOf(ctx)
  const { finance } = ctx
  const env = { ...ctx, said }
  const { action } = input || {}
  if (!['create', 'edit', 'pause', 'resume'].includes(action)) return fail('action debe ser create, edit, pause o resume. Para eliminarla usa propose_delete_fixed_expense.')
  const day = input.day == null ? null : input.day
  if (day != null && !isDay(day)) return fail('El día de cobro va del 1 al 31.')
  if (day != null && !saidDay(day, env)) return fail('El usuario no dijo ese día de cobro: pregúntaselo.')
  const cycle = input.cycle === 'yearly' ? { cycle: 'yearly', month: input.month } : input.cycle === 'monthly' ? { cycle: 'monthly' } : null
  if (action === 'create') {
    const name = cleanText(input.name, MAX_NAME)
    if (!name) return fail('Falta el nombre de la suscripción: pregúntalo.')
    const m = money(input, env)
    if (!m.ok) return m
    if (day == null) return fail('Falta qué día del mes se cobra: pregúntaselo.')
    const sub = cycle || { cycle: 'monthly' }
    const wrong = subError({ ...sub, day })
    if (wrong) return fail(wrong)
    const at = placeExpense({ description: name, text: ctx.turnText || '', tag: cleanTag(input.tag || ''), block: BLOCK_IDS.includes(input.block) ? input.block : '' }, finance.tags || [])
    const warning = twin(name, finance.fixedExpenses) ? tr('Ya tienes un pago fijo o suscripción con ese nombre.') : at.note
    return ok({ type: 'create', name, sub, day, block: at.block, tag: at.tag, ...m.value, ...(warning ? { warning } : {}) })
  }
  const list = finance.fixedExpenses.filter((r) => action === 'edit' || r.active === (action === 'pause'))
  if (!list.length && finance.fixedExpenses.length) return fail(action === 'pause' ? 'No hay ninguna activa que pausar.' : 'No hay ninguna en pausa que reanudar.')
  const p = pickTarget(input.target, list, said, { what: 'suscripción o pago fijo', picked: ctx.picked })
  if (p.error) return fail(p.error)
  const r = p.item
  const own = r.fx ? { amount: r.fx.amount, currency: r.fx.currency, rate: r.fx.rate, base: r.amount } : { amount: r.amount, currency: finance.currency, rate: 0, base: r.amount }
  const item = { id: r.id, name: r.name, sub: r.sub || null, day: r.day, block: r.block, tag: r.tag || '', ...own, ...(p.sure ? {} : { warning: NOT_SURE() }) }
  if (action !== 'edit') return ok({ type: action, ...item })
  const next = { ...item, name: cleanText(input.new_name, MAX_NAME) || r.name, ...(day != null ? { day } : {}), ...(cycle ? { sub: cycle } : {}) }
  if (input.amount != null) {
    const m = money({ ...input, currency: undefined }, env)
    if (!m.ok) return m
    Object.assign(next, m.value)
  }
  const wrong = next.sub && subError({ ...next.sub, day: next.day })
  if (wrong) return fail(wrong)
  if (['name', 'day', 'amount', 'currency'].every((k) => next[k] === item[k]) && JSON.stringify(next.sub) === JSON.stringify(item.sub)) return fail('No hay nada que cambiar: di qué cambia (new_name, amount, day o cycle).')
  return ok({ type: 'edit', ...next, prev: { name: r.name, amount: own.amount, currency: own.currency, day: r.day, sub: r.sub || null } })
}

// El monto y la fecha ya pasaron por goalGuard: los dijo el usuario.
function validateGoalEdit(input, { item: g, sure }, { goals, finance, today }) {
  const title = input.new_title == null ? g.name : cleanText(input.new_title, MAX_TITLE)
  const amount = input.amount == null ? undefined : toCents(input.amount)
  if (amount === null || amount === 0) return fail('Falta un monto válido: pregúntaselo.')
  const next = {
    ...(title && title !== g.name ? { title } : {}), ...(amount && amount !== g.saving?.amount ? { amount } : {}),
    ...(input.deadline && input.deadline !== g.targetDate ? { targetDate: input.deadline } : {}),
  }
  try {
    editGoal(goals, g.id, next, { finance, today }) // primero las reglas: si ya no se puede corregir, que lo diga
  } catch (e) { return fail(e.message) }
  if (!Object.keys(next).length) return fail('No hay nada que cambiar: di qué cambia (new_title, amount o deadline).')
  return ok({
    type: 'edit', id: g.id, name: next.title || g.name, ...(next.amount ? { amount: next.amount, currency: finance.currency } : {}), ...(next.targetDate ? { targetDate: next.targetDate } : {}),
    prev: { name: g.name, targetDate: g.targetDate, ...(g.saving ? { amount: g.saving.amount } : {}) }, ...(sure ? {} : { warning: NOT_SURE() }),
  })
}

const GOAL_DO = { complete: 'done', abandon: 'dropped' }
export function validateGoalChange(input, ctx) {
  const { goals, today } = ctx
  const { action } = input || {}
  if (!['complete', 'edit', 'abandon', 'reopen', 'delete'].includes(action)) return fail('action debe ser complete, edit, abandon, reopen o delete.')
  const all = goals.items.map((g) => ({ ...g, name: g.title }))
  const list = all.filter((g) => (action === 'reopen' ? canReopen(g, today) : action === 'delete' ? canRemove(g, today) : g.state === 'open'))
  if (!list.length) return fail(action === 'reopen' ? tr('Solo se deshace el mismo día en que se marcó.') : action === 'delete' ? tr('Una meta solo se elimina el día en que se creó. Desde el siguiente puedes abandonarla, pero su fecha límite cuenta igual.') : 'No hay metas abiertas.')
  const p = pickTarget(input.target, list, recentOf(ctx), { what: 'meta', picked: ctx.picked })
  if (p.error) return fail(p.error)
  if (action === 'edit') return validateGoalEdit(input, p, ctx)
  try { if (GOAL_DO[action]) settleGoal(goals, p.item.id, GOAL_DO[action], today) } catch (e) { return fail(e.message) }
  return ok({ type: action === 'delete' ? 'remove' : action, id: p.item.id, name: p.item.name, ...(p.sure ? {} : { warning: NOT_SURE() }) })
}

// Metas y lo que se puede hacer hoy con cada una (modo Local). -> [{ id, name, can: ['complete', …] }]
export const goalTargets = (goals, today) => (goals?.items || []).map((g) => ({ id: g.id, name: g.title, can: [...(g.state === 'open' ? ['abandon', 'complete', 'edit'] : []), ...(canReopen(g, today) ? ['reopen'] : []), ...(canRemove(g, today) ? ['delete'] : [])] }))

export const buildOperation = (kind, item, key) => ({ kind, items: [{ key, include: true, ...item }] })

// ---------- Tarjeta ----------

const cost = (amount, currency) => formatMoney(amount, currency)
const when = (i) => (i.sub?.cycle === 'yearly' ? tr('cada año, el {day} de {month}', { day: i.day, month: monthLabel(i.sub.month) }) : tr('cada mes, el día {day}', { day: i.day }))
const pair = (a, b) => (a && a !== b ? `${a} → ${b}` : b)

// [[etiqueta, valor]] de lo que hará. Los nombres los pone el usuario; las cifras, la app.
export function operationRows(kind, i, base) {
  const p = i.prev
  const sum = i.amount ? pair(p && cost(p.amount, p.currency), cost(i.amount, i.currency)) : ''
  const foreign = i.amount > 0 && i.currency !== base && i.type !== 'pause' && i.type !== 'remove'
  const fx = foreign && i.base ? [[tr('En tu moneda'), `${cost(i.base, base)} (1 ${i.currency} = ${rateText(i.rate)} ${base})`]] : []
  if (kind === 'invest') {
    return [
      ...(p && p.name !== i.name ? [[tr('Nombre'), `${p.name} → ${i.name}`]] : []), [tr('Tipo'), `${typeName(i.assetType)}${i.symbol ? ` · ${i.symbol}` : ''}`], ...(sum ? [[tr('Invertido'), sum]] : []), ...fx,
      [tr('Fecha de compra'), pair(p && fmtOnceLong(p.date), fmtOnceLong(i.date))],
    ]
  }
  if (kind === 'sub') {
    return [
      ...(p && p.name !== i.name ? [[tr('Nombre'), `${p.name} → ${i.name}`]] : []), [i.sub ? tr('Suscripción') : tr('Pago fijo'), i.sub ? cycleLabel(i) : tr('Mensual')], [tr('Monto'), sum], ...fx,
      [tr('Se cobra'), pair(p && when(p), when(i))], ...(i.block ? [[tr('Bloque'), [blockOf(i.block).label, i.tag].filter(Boolean).join(' · ')]] : []),
    ]
  }
  if (i.type === 'edit') {
    return [
      ...(p.name !== i.name ? [[tr('Título'), `${p.name} → ${i.name}`]] : []), ...(i.amount ? [[tr('Monto'), pair(p.amount && cost(p.amount, i.currency), cost(i.amount, i.currency))]] : []),
      ...(i.targetDate ? [[tr('Fecha límite'), pair(fmtOnceLong(p.targetDate), fmtOnceLong(i.targetDate))]] : []),
    ]
  }
  return []
}

// ---------- Aplicar ----------

const inBase = (i, finance) => i.currency === finance.currency
const rated = (i, finance) => { if (i.amount && !inBase(i, finance) && !isRate(i.rate)) throw new Error(tr('Escribe el tipo de cambio.')) }

// Mismas acciones que los formularios. stores: { finance, investments, goals, saveFixedExpense, setFixedExpenseActive } · ref: id de la tarjeta: repetirla no
// crea otra inversión. -> { ok, error? }
export function applyOperation({ kind, items }, stores, { ref }) {
  const i = items[0]
  const { finance } = stores
  if (kind === 'goalset' && i.type === 'edit') {
    if (i.amount && !inBase(i, finance)) return { ok: false, error: tr('Tu moneda principal cambió desde la propuesta: pídemela de nuevo.') }
    return stores.goals.edit(i.id, { ...(i.name !== i.prev.name ? { title: i.name } : {}), ...(i.amount ? { amount: i.amount } : {}), ...(i.targetDate ? { targetDate: i.targetDate } : {}) }, finance)
  }
  if (kind === 'goalset') return stores.goals[{ complete: 'complete', reopen: 'reopen', abandon: 'abandon', remove: 'remove' }[i.type]](i.id)
  if (kind === 'invest') {
    if (i.type === 'remove') return stores.investments.investments.items.some((x) => x.id === i.id) ? stores.investments.remove(i.id) : { ok: false, error: tr('Esa inversión ya no existe.') }
    rated(i, finance)
    if (i.type === 'create') return stores.investments.create(investmentDraft(i, finance), { expense: i.expense, id: ref })
    const { name, buyDate, ...cost } = investmentDraft(i, finance)
    return stores.investments.edit(i.id, { name, buyDate, ...(i.amount ? { costBasis: cost.costBasis, buyCurrency: cost.buyCurrency, fxRateAtBuy: cost.fxRateAtBuy } : {}) })
  }
  if (i.type !== 'create' && !finance.fixedExpenses.some((r) => r.id === i.id)) return { ok: false, error: tr('Ese pago ya no existe.') }
  if (i.type === 'pause' || i.type === 'resume') { stores.setFixedExpenseActive(i.id, i.type === 'resume'); return { ok: true } }
  if (!BLOCK_IDS.includes(i.block)) return { ok: false, error: tr('Elige el bloque.') }
  rated(i, finance)
  const same = i.type === 'edit' && i.amount === i.prev.amount && i.currency === i.prev.currency // el monto no cambió: su tipo de cambio tampoco
  const sum = same ? {} : inBase(i, finance) ? { amount: i.amount, fx: null } : { fx: { amount: i.amount, currency: i.currency, rate: i.rate } }
  const rule = { name: i.name, day: i.day, block: i.block, tag: i.tag, ...sum, ...(i.sub ? { sub: i.sub } : {}) }
  return stores.saveFixedExpense(i.type === 'create' ? { ...rule, startDate: stores.today, active: true } : { ...rule, id: i.id })
}

// Lo que se lee en el chat y lo que recibe el modelo.
export function operationText(kind, i) {
  const name = i.name
  const amount = i.amount ? cost(i.amount, i.currency) : ''
  if (kind === 'invest') {
    if (i.type === 'remove') return tr('Inversión eliminada: «{name}». Sus movimientos siguen en Finanzas.', { name })
    if (i.type === 'edit') return tr('Inversión actualizada: «{name}».', { name })
    return i.expense ? tr('Inversión creada: «{name}», {amount}. La compra quedó también como gasto.', { name, amount }) : tr('Inversión creada: «{name}», {amount}. No se anotó como gasto.', { name, amount })
  }
  if (kind === 'sub') {
    if (i.type === 'pause') return tr('En pausa: «{name}». No se cobrará hasta que la reanudes.', { name })
    if (i.type === 'resume') return tr('Reanudada: «{name}», {when}.', { name, when: when(i) })
    return i.type === 'create' ? tr('Suscripción registrada: «{name}», {amount} {when}.', { name, amount, when: when(i) }) : tr('Actualizada: «{name}», {amount} {when}.', { name, amount, when: when(i) })
  }
  if (i.type === 'edit') return tr('Meta corregida: «{name}».', { name })
  return { complete: tr('Meta cumplida: «{name}».', { name }), reopen: tr('Meta reabierta: «{name}».', { name }), abandon: tr('Meta abandonada: «{name}».', { name }), remove: tr('Meta eliminada: «{name}».', { name }) }[i.type]
}

// ---------- Herramientas ----------

const target = { type: 'string', maxLength: 80, description: 'Cuál: su id o su nombre tal como está guardado.' }
const amount = { type: 'number', exclusiveMinimum: 0, description: 'Monto que dijo el usuario, en la moneda que dijo. No lo conviertas: lo hace la app.' }
const currency = { type: 'string', description: 'Código de 3 letras solo si dijo otra moneda ("20 dólares": USD).' }
const DECIDES = 'La app decide si lo hace al momento o pide confirmar; te lo dice el resultado.'
export const OPERATE_TOOLS = [
  {
    name: 'propose_investment',
    description: `Crea, corrige o elimina una inversión. ${DECIDES} create: name, asset_type y amount obligatorios. edit: solo lo que cambia. delete quita la inversión y conserva sus movimientos; para terminarla porque la vendió usa propose_close_investment. Si falta el monto o cuál es, pregunta.`,
    input_schema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['create', 'edit', 'delete'] }, target,
        name: { type: 'string', maxLength: MAX_NAME, description: 'Nombre de la nueva: "Bitcoin".' }, new_name: { type: 'string', maxLength: MAX_NAME, description: 'edit: nombre nuevo.' },
        asset_type: { type: 'string', enum: ASSET_TYPES.map(([t]) => t), description: 'crypto; gold: oro y metales; equity: acciones y ETF; custom: mercadería, negocio o proyecto propio.' },
        symbol: { type: 'string', maxLength: 12, description: 'Símbolo si es inequívoco: BTC, VOO.' }, amount, currency,
        date: { type: 'string', description: 'Fecha de compra YYYY-MM-DD si la dijo; por defecto hoy.' },
        register_expense: { type: 'boolean', description: 'create: true solo si pidió anotar también la compra como gasto o descontarla.' },
      },
      required: ['action'],
    },
  },
  {
    name: 'propose_subscription',
    description: `Registra una suscripción nueva, o corrige, pausa o reanuda una suscripción o un pago fijo que ya existe (fixed_expenses). ${DECIDES} create: name, amount y day obligatorios. Para quitarla, propose_delete_fixed_expense. Si falta el monto, el día o cuál es, pregunta.`,
    input_schema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['create', 'edit', 'pause', 'resume'] }, target,
        name: { type: 'string', maxLength: MAX_NAME, description: 'Nombre de la nueva: "Netflix".' }, new_name: { type: 'string', maxLength: MAX_NAME, description: 'edit: nombre nuevo.' }, amount, currency,
        day: { type: 'integer', minimum: 1, maximum: 31, description: 'Día del mes en que se cobra, si lo dijo.' },
        cycle: { type: 'string', enum: ['monthly', 'yearly'] }, month: { type: 'integer', minimum: 1, maximum: 12, description: 'Mes del cobro si es anual.' },
        block: { type: 'string', enum: BLOCK_IDS, description: 'Solo si es claro.' }, tag: { type: 'string', maxLength: 30 },
      },
      required: ['action'],
    },
  },
  {
    name: 'propose_goal_change',
    description: `Marca una meta como cumplida (complete), la reabre el mismo día (reopen), la abandona (abandon), o la corrige (edit) o elimina (delete), estas dos solo el día en que se creó. ${DECIDES} Una meta de ahorro se cumple sola. edit: solo lo que cambia (new_title, amount si es de ahorro, deadline); pasado el día en que se creó, la app lo rechaza. Si hay varias, pregunta cuál.`,
    input_schema: { type: 'object', properties: { action: { type: 'string', enum: ['complete', 'edit', 'abandon', 'reopen', 'delete'] }, target, new_title: { type: 'string', maxLength: MAX_TITLE, description: 'edit: título nuevo.' }, amount: { type: 'number', exclusiveMinimum: 0, description: 'edit: monto nuevo que dijo el usuario, en su moneda principal.' }, deadline: { type: 'string', description: 'edit: fecha límite nueva YYYY-MM-DD que dijo el usuario, desde mañana.' } }, required: ['action'] },
  },
]
