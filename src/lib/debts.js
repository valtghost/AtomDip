// Deudas (lógica pura, en centavos enteros). Contrato completo: docs/contratos.md.
//
// UNA SOLA FUENTE DE VERDAD PARA LOS ABONOS. Un abono ES un gasto de Finanzas con `debtId`: aquí no se guarda ninguna lista ni ningún
// contador. Se guarda el PUNTO DE PARTIDA (cuotas ya pagadas y próxima fecha al registrarla) y debtStatus() deduce installmentsPaid,
// saldo y nextDueDate de los abonos. Editar o borrar el gasto corrige la deuda, sincronizar dos veces no duplica nada y borrar un año
// deja en su marca lo abonado (purge.js). Las cuotas anteriores al registro no crean gastos.
//
// CRONOGRAMA. Cuota fija mensual (sistema francés) en la moneda de la deuda: C = P·i / (1 − (1 + i)^−n), con i mensual. Una tasa anual es
// efectiva (TEA): i = (1 + TEA)^(1/12) − 1. Con tasa 0, C = P / n. Todo se redondea al centavo y la última cuota absorbe lo que falte. Es
// una estimación: no incluye seguros, comisiones ni mora, y manda el cronograma de quien prestó.
//
// ABONOS DE OTRO MONTO. Se acumulan en orden: una cuota cuenta como pagada solo cuando está cubierta entera; lo que sobra queda a cuenta de
// la siguiente. Adelantar no baja el interés estimado. Si se liquidó por menos, se da por pagada (`settledAt`) sin inventar un gasto.
import { fromKey, isValidKey, toKey } from './dates.js'
import { BLOCK_IDS, formatMoney } from './finance.js'
import { convert, fxError, isRate, isValidCurrency, MAX_CENTS, RATE_SCALE } from './fx.js'
import { uid } from './habits.js'
import { exchange, returnsOf } from './investments.js'
import { isLink } from './marks.js'
import { mergeById } from './merge.js'
import { m, opts, tr, quoted } from './i18n.js'

export const DEBT_TYPES = opts([['bad', m('Deuda mala')], ['good', m('Deuda buena')]])
export const NO_DEBTS = m('Sin deudas por el momento.')
export const DEBT_TAG = 'Deudas'
export const MAX_NAME = 60
export const MAX_DEBTS = 100
export const MAX_INSTALLMENTS = 480
const MAX_ITEMS = 500 // al leer
export const PCT_SCALE = 10_000 // tasas: % × 10 000 (35.9 % = 359 000)
const MAX_PCT = { annual: 1000, monthly: 100 }
// Bloque inicial de los abonos: la mala es consumo y ocupa Gustos; la buena financia algo que devuelve dinero, así que ocupa Ahorro / Inversión.
export const DEFAULT_BLOCK = { bad: 'wants', good: 'savings' }

export const defaultDebts = () => ({ items: [] })

const oneLine = (s, max) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, max).trim() : '')
const isCents = (n) => Number.isSafeInteger(n) && n > 0 && n <= MAX_CENTS
const isInt = (n, min, max) => Number.isInteger(n) && n >= min && n <= max
const stamp = (n) => (Number.isSafeInteger(n) && n > 0 ? n : 0)
const sum = (list, k) => list.reduce((a, x) => a + x[k], 0)

// ---------- Tasa ----------

// «35.9», «35,9 %» -> 359000; '' -> 0; null si no se entiende o tiene más de 4 decimales.
export function parsePct(input) {
  const s = String(input ?? '').replace(/[\s%]/g, '')
  if (!s) return 0
  const m = /^(\d{1,4})(?:[.,](\d{1,4}))?$/.exec(s)
  return m ? Number(m[1]) * PCT_SCALE + Number((m[2] || '').padEnd(4, '0')) : null
}
export const pctInput = (n) => (n ? String(n / PCT_SCALE) : '')
export const rateLabel = (d) => (d.interestRate ? (d.ratePeriod === 'monthly' ? tr('{interestRate} % mensual', { interestRate: pctInput(d.interestRate) }) : tr('{interestRate} % TEA (anual)', { interestRate: pctInput(d.interestRate) })) : tr('Sin interés'))
export function monthlyRate({ interestRate, ratePeriod }) {
  const r = interestRate / PCT_SCALE / 100
  return ratePeriod === 'monthly' ? r : (1 + r) ** (1 / 12) - 1
}

// ---------- Cronograma ----------

const cache = new WeakMap()
// -> { installment, rows: [{ number, amount, interest, principal, balance }], total, interest } o null si con esos datos no sale una cuota estable.
export function schedule(d) {
  if (cache.has(d)) return cache.get(d)
  const s = build(d)
  cache.set(d, s)
  return s
}
function build(d) {
  const { principal, installmentsTotal: n } = d
  const i = monthlyRate(d)
  const installment = n === 1 ? principal + Math.round(principal * i) : i > 0 ? Math.round((principal * i) / (1 - (1 + i) ** -n)) : Math.floor(principal / n)
  const rows = []
  let balance = principal
  for (let number = 1; number <= n; number++) {
    const interest = Math.round(balance * i)
    const part = number === n ? balance : Math.min(balance, installment - interest)
    if (part <= 0) return null
    balance -= part
    rows.push({ number, amount: part + interest, interest, principal: part, balance })
  }
  if (rows[n - 1].amount > installment * 2 || !Number.isSafeInteger(sum(rows, 'amount'))) return null
  return { installment: rows[0].amount, rows, total: sum(rows, 'amount'), interest: sum(rows, 'interest') }
}

// Vencimiento de la cuota `number`. Si el día no existe ese mes, el último; el mes siguiente vuelve a su día.
export function dueDate(d, number) {
  const from = fromKey(d.nextDueDate)
  const [y, m] = [from.getFullYear(), from.getMonth() + number - d.installmentsPaid - 1]
  return toKey(new Date(y, m, Math.min(d.dueDay, new Date(y, m + 1, 0).getDate())))
}
export const isMonthEnd = (key) => isValidKey(key) && fromKey(key).getDate() < 31 && toKey(new Date(fromKey(key).getFullYear(), fromKey(key).getMonth() + 1, 0)) === key

// ---------- Validación ----------

// Guardado: installmentsPaid y nextDueDate son los del momento del registro. fxRate: unidades de la principal por 1 de `currency` al registrarla.
function validateDebt(x) {
  const name = oneLine(x?.name, MAX_NAME)
  if (!isLink(x?.id) || !name || !isCents(x.principal) || !isValidCurrency(x.currency) || !isValidCurrency(x.baseCurrency) || !isValidKey(x.nextDueDate)) return null
  if (x.currency === x.baseCurrency ? x.fxRate !== RATE_SCALE : !isRate(x.fxRate)) return null
  if (!isInt(x.installmentsTotal, 1, MAX_INSTALLMENTS) || !isInt(x.installmentsPaid, 0, x.installmentsTotal - 1)) return null
  const ratePeriod = x.ratePeriod === 'monthly' ? 'monthly' : 'annual'
  if (!isInt(x.interestRate, 0, MAX_PCT[ratePeriod] * PCT_SCALE)) return null
  const debtType = x.debtType === 'good' ? 'good' : 'bad'
  const day = fromKey(x.nextDueDate).getDate()
  const d = {
    id: x.id, name, principal: x.principal, currency: x.currency, baseCurrency: x.baseCurrency, fxRate: x.fxRate, interestRate: x.interestRate, ratePeriod,
    installmentsTotal: x.installmentsTotal, installmentsPaid: x.installmentsPaid, nextDueDate: x.nextDueDate, dueDay: isInt(x.dueDay, day, 31) && (x.dueDay === day || isMonthEnd(x.nextDueDate)) ? x.dueDay : day,
    debtType, block: BLOCK_IDS.includes(x.block) ? x.block : DEFAULT_BLOCK[debtType], ...(debtType === 'good' && isLink(x.investmentId) ? { investmentId: x.investmentId } : {}),
    settledAt: isValidKey(x.settledAt) ? x.settledAt : '', createdAt: stamp(x.createdAt), at: stamp(x.at), coreAt: stamp(x.coreAt), statusAt: stamp(x.statusAt),
  }
  return schedule(d) ? d : null
}

// Lanza Error si no es un objeto; lo que no valga se descarta.
export function validateDebts(raw) {
  if (raw === undefined || raw === null) return defaultDebts()
  if (typeof raw !== 'object' || Array.isArray(raw) || (raw.items != null && !Array.isArray(raw.items))) throw new Error(tr('Las deudas no tienen un formato válido.'))
  const by = new Map()
  for (const x of raw.items || []) { const v = validateDebt(x); if (v && !by.has(v.id)) by.set(v.id, v) }
  return { items: [...by.values()].sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1)).slice(-MAX_ITEMS) }
}

// ---------- Abonos ----------

// Lo que un gasto paga de la deuda, en la moneda de la deuda.
export function paidIn(d, x) {
  if (d.currency === d.baseCurrency) return x.amount
  return x.fx?.currency === d.currency ? x.fx.amount : Math.round((x.amount * RATE_SCALE) / d.fxRate)
}
// Del más antiguo al más reciente: [{ id? (del gasto), date, amount (principal), paid (moneda de la deuda) }]. Sin id: de un año borrado.
export function paymentsOf(finance, d) {
  const past = []
  for (let m = finance.purged; m; m = m.prev) for (const r of m.payments || []) if (r.id === d.id) past.push({ date: r.date, amount: r.amount, paid: paidIn(d, r) })
  const now = finance.expenses.filter((x) => x.debtId === d.id).map((x) => ({ id: x.id, date: x.date, amount: x.amount, paid: paidIn(d, x) }))
  return [...past, ...now].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
}
// Lo que resume purge.js de los abonos que se van a borrar: [{ id, date, amount, fx?: { currency, amount } }].
export function paymentsUpTo(finance, to) {
  const by = new Map()
  for (const x of finance.expenses) {
    if (!x.debtId || x.date > to) continue
    const k = `${x.date}|${x.debtId}|${x.fx?.currency || ''}`
    const was = by.get(k)
    by.set(k, { id: x.debtId, date: x.date, amount: (was?.amount || 0) + x.amount, ...(x.fx ? { fx: { currency: x.fx.currency, amount: (was?.fx.amount || 0) + x.fx.amount } } : {}) })
  }
  return [...by.values()]
}

// ---------- Estado ----------

// Centavos de la deuda -> moneda principal, con el tipo que el usuario tiene hoy en Finanzas o, si no hay, el que escribió al registrarla.
export function toBase(d, n, finance) {
  if (d.currency === finance.currency) return n
  return exchange(n, d.currency, finance.currency, finance) ?? (d.baseCurrency === finance.currency && n ? convert(n, d.fxRate) : n && null) ?? 0
}

// Todo lo que se muestra de una deuda, en su moneda. base: lo mismo en la principal.
//  installment: cuota estimada · installmentsPaid · next: { number, amount (cuota entera), missing (lo que falta de ella), date } o null
//  partial: abonado a cuenta de la siguiente · remaining: total por pagar, con interés · capital: principal pendiente tras las cuotas cubiertas
//  interestPaid: el de las cuotas cubiertas · interestLeft · paid: pagado en total (con lo anterior al registro) · progress: 0 a 100
//  active · settled: se dio por pagada con saldo (waived) · overdue: cuotas vencidas sin cubrir · mismatch: se registró con otra moneda principal
export function debtStatus(d, finance, today) {
  const s = schedule(d)
  const payments = paymentsOf(finance, d)
  const before = sum(s.rows.slice(0, d.installmentsPaid), 'amount')
  let left = sum(payments, 'paid')
  const since = left
  let covered = d.installmentsPaid
  while (covered < d.installmentsTotal && left >= s.rows[covered].amount) left -= s.rows[covered++].amount
  const done = covered === d.installmentsTotal
  const settled = !done && !!d.settledAt
  const active = !done && !settled
  const owed = Math.max(0, s.total - before - since)
  const row = active ? s.rows[covered] : null
  const next = row && { number: row.number, amount: row.amount, missing: row.amount - left, date: dueDate(d, row.number) }
  let overdue = 0
  if (active) while (covered + overdue < d.installmentsTotal && dueDate(d, covered + overdue + 1) < today) overdue++
  const interestPaid = sum(s.rows.slice(0, covered), 'interest')
  const remaining = active ? owed : 0
  const conv = (n) => toBase(d, n, finance)
  const out = {
    id: d.id, currency: d.currency, installment: s.installment, installmentsPaid: covered, installmentsTotal: d.installmentsTotal, next, partial: done ? 0 : left, extra: done ? left : 0,
    remaining, waived: settled ? owed : 0, capital: active ? (covered ? s.rows[covered - 1].balance : d.principal) : 0, total: s.total, paid: Math.min(s.total, before + since),
    interestTotal: s.interest, interestPaid, interestLeft: active ? s.interest - interestPaid : 0, active, settled, overdue, payments,
    paidAt: active ? '' : settled ? d.settledAt : payments.at(-1)?.date || '', mismatch: d.baseCurrency !== finance.currency,
  }
  out.progress = active ? Math.min(99, Math.floor((out.paid / s.total) * 100)) : 100
  out.base = { remaining: conv(remaining), installment: conv(row?.amount || s.installment), missing: next ? conv(next.missing) : 0, paid: conv(before) + sum(payments, 'amount'), total: conv(before) + sum(payments, 'amount') + conv(remaining), interestLeft: conv(out.interestLeft) }
  return out
}
export const activeDebts = (debts, finance, today) => (debts?.items || []).map((debt) => ({ debt, status: debtStatus(debt, finance, today) })).filter((x) => x.status.active)

// Motivo por el que un gasto no se puede guardar por su vínculo con una deuda, o ''. prev: como estaba (null si es nuevo); next: como quedará.
export function paymentError(prev, next, debts, finance, today) {
  if (!next?.debtId) return ''
  const same = prev && ['debtId', 'amount', 'date'].every((k) => (prev[k] || '') === (next[k] || '')) && (prev.fx?.amount || 0) === (next.fx?.amount || 0) && (prev.fx?.currency || '') === (next.fx?.currency || '')
  if (same) return ''
  const d = debts.items.find((x) => x.id === next.debtId)
  if (!d) return prev?.debtId === next.debtId ? '' : tr('Esa deuda ya no existe.') // vínculo con una eliminada: es un gasto normal
  if (d.baseCurrency !== finance.currency) return tr('«{name}» se registró con {baseCurrency} como moneda principal: no admite abonos con la actual.', { name: d.name, baseCurrency: d.baseCurrency })
  if (d.settledAt && prev?.debtId !== d.id) return tr('«{name}» está dada por pagada: reábrela en Deudas para añadir abonos.', { name: d.name })
  if (next.date > today) return tr('Un abono se registra cuando ya lo pagaste: usa hoy o una fecha pasada.')
  if (d.currency !== finance.currency && next.fx?.currency !== d.currency) return tr('«{name}» está en {currency}: escribe el abono en {currency}, con el tipo de cambio que te aplicaron.', { name: d.name, currency: d.currency })
  const others = { ...finance, expenses: finance.expenses.filter((x) => x.id !== prev?.id) }
  const owed = debtStatus({ ...d, settledAt: '' }, others, today).remaining
  if (!owed) return tr('«{name}» ya está pagada.', { name: d.name })
  return paidIn(d, next) > owed ? tr('Es más de lo que falta: {owed}. Lo que pagaste de seguros, comisiones o mora regístralo como un gasto aparte.', { owed: formatMoney(owed, d.currency) }) : ''
}

// El gasto de un abono, listo para saveExpense. rate: solo si la deuda está en otra moneda.
export const paymentExpense = (d, { amount, date, rate }, finance) => ({
  ...(d.currency === finance.currency ? { amount } : { fx: { amount, currency: d.currency, rate } }), date, description: tr('Abono: {name}', { name: d.name }), block: d.block, tag: DEBT_TAG, debtId: d.id,
})
// Qué cambia con un abono, antes de confirmarlo. -> { error } o { before, after, amount (en la principal) }
export function paymentPreview(d, { amount, date, rate }, debts, finance, today) {
  if (!isCents(amount)) return { error: tr('Escribe un monto mayor que 0.') }
  const x = paymentExpense(d, { amount, date, rate }, finance)
  const wrong = x.fx && fxError(x.fx, finance.currency)
  if (wrong) return { error: wrong }
  const expense = { ...x, id: '__preview__', amount: x.fx ? convert(x.fx.amount, x.fx.rate) : amount }
  if (!isValidKey(date)) return { error: tr('Elige una fecha válida.') }
  const error = paymentError(null, expense, debts, finance, today)
  if (error) return { error }
  return { before: debtStatus(d, finance, today), after: debtStatus(d, { ...finance, expenses: [...finance.expenses, expense] }, today), amount: expense.amount }
}

// ---------- Cambios ----------

const CORE = ['name', 'principal', 'currency', 'fxRate', 'interestRate', 'ratePeriod', 'installmentsTotal', 'installmentsPaid', 'nextDueDate', 'dueDay', 'debtType', 'block', 'investmentId']

// Motivo por el que un borrador no vale, o ''. investments: para comprobar el vínculo; prevLink: el que ya tenía.
export function debtError(x, { finance, investments = { items: [] }, prevLink = '' }) {
  if (!oneLine(x.name, MAX_NAME)) return tr('Escribe un nombre para la deuda.')
  if (!isCents(x.principal)) return tr('Escribe el monto de la deuda.')
  if (x.currency !== finance.currency) { const e = fxError({ amount: x.principal, currency: x.currency, rate: x.fxRate }, finance.currency); if (e) return e }
  if (!isInt(x.interestRate, 0, MAX_PCT[x.ratePeriod === 'monthly' ? 'monthly' : 'annual'] * PCT_SCALE)) return tr('La tasa va de 0 a {x} %, con un solo separador decimal (ej. 35.9).', { x: MAX_PCT[x.ratePeriod === 'monthly' ? 'monthly' : 'annual'] })
  if (!isInt(x.installmentsTotal, 1, MAX_INSTALLMENTS)) return tr('El número de cuotas va de 1 a {maxInstallments}.', { maxInstallments: MAX_INSTALLMENTS })
  if (!isInt(x.installmentsPaid, 0, x.installmentsTotal - 1)) return tr('Las cuotas ya pagadas tienen que ser menos que el total.')
  if (!isValidKey(x.nextDueDate)) return tr('Elige la próxima fecha de pago.')
  if (x.debtType !== 'good' && x.debtType !== 'bad') return tr('Elige si es una deuda buena o mala.')
  if (!schedule({ ...x })) return tr('Con ese monto, esa tasa y tantas cuotas no sale una cuota estable. Revisa los datos.')
  if (x.debtType === 'good' && x.investmentId && x.investmentId !== prevLink && !investments.items.some((i) => i.id === x.investmentId)) return tr('Esa inversión ya no existe.')
  return ''
}
const settle = (x, base) => { const currency = x.currency || base; return { interestRate: 0, ratePeriod: 'annual', installmentsPaid: 0, ...x, currency, fxRate: currency === base ? RATE_SCALE : x.fxRate, investmentId: x.debtType === 'good' ? x.investmentId || undefined : undefined } }
const core = (x) => Object.fromEntries(CORE.filter((k) => x[k] !== undefined).map((k) => [k, x[k]]))

export function createDebt(state, draft, { finance, investments, now = Date.now(), id = uid() }) {
  const x = settle(core(draft), finance.currency)
  const error = debtError(x, { finance, investments }) || (state.items.length >= MAX_DEBTS ? tr('Ya tienes {maxDebts} deudas.', { maxDebts: MAX_DEBTS }) : '')
  if (error) throw new Error(error)
  return validateDebts({ items: [...state.items, { ...x, id, baseCurrency: finance.currency, createdAt: now, at: now, coreAt: now, statusAt: now }] })
}

const find = (state, id) => { const x = state.items.find((i) => i.id === id); if (!x) throw new Error(tr('Esa deuda ya no existe.')); return x }
const put = (state, d, patch, now, kind) => { const at = Math.max(now, d.at + 1); return validateDebts({ items: state.items.map((x) => (x.id === d.id ? { ...x, ...patch, at, [kind]: at } : x)) }) }

// Corregir los datos recalcula todo. Los gastos ya registrados no cambian de bloque ni de monto.
export function editDebt(state, id, patch, { finance, investments, today, now = Date.now() }) {
  const d = find(state, id)
  if (d.baseCurrency !== finance.currency) throw new Error(tr('Se registró con {baseCurrency} como moneda principal: no se puede corregir con la actual.', { baseCurrency: d.baseCurrency }))
  const x = settle({ ...core(d), ...core(patch), investmentId: Object.hasOwn(patch, 'investmentId') ? patch.investmentId : d.investmentId, ...(patch.nextDueDate && patch.dueDay === undefined ? { dueDay: undefined } : {}) }, d.baseCurrency)
  const error = debtError(x, { finance, investments, prevLink: d.investmentId })
  if (error) throw new Error(error)
  if (x.currency !== d.currency && paymentsOf(finance, d).length) throw new Error(tr('Ya tiene abonos: su moneda no se puede cambiar.'))
  const next = { ...d, ...x }
  if (debtStatus(next, finance, today).extra > 0) throw new Error(tr('Lo que ya abonaste supera el total con esos datos. Revisa el monto, la tasa o las cuotas.'))
  return put(state, d, x, now, 'coreAt')
}
// Liquidada por menos de lo estimado (o perdonada): deja de estar activa. No registra ningún gasto.
export function settleDebt(state, id, { finance, today, now = Date.now() }) {
  const d = find(state, id)
  if (!debtStatus(d, finance, today).active) throw new Error(tr('Esa deuda ya está pagada.'))
  return put(state, d, { settledAt: today }, now, 'statusAt')
}
export function reopenDebt(state, id, now = Date.now()) {
  const d = find(state, id)
  if (!d.settledAt) throw new Error(tr('Esa deuda no está dada por pagada. Para deshacer un abono, borra su gasto.'))
  return put(state, d, { settledAt: '' }, now, 'statusAt')
}
// Sus abonos se quedan en Finanzas como gastos normales.
export const removeDebt = (state, id) => { find(state, id); return { items: state.items.filter((x) => x.id !== id) } }

// ---------- Próximas cuotas ----------

const DAY = 864e5
const daysTo = (a, b) => Math.round((fromKey(b) - fromKey(a)) / DAY)
// Cuotas sin cubrir que vencen entre dos fechas (incluidas): [{ id, name, block, number, total, date, amount (lo que falta), base }], por fecha.
export function dueBetween(debts, finance, from, to, today) {
  const out = []
  for (const { debt: d, status: s } of activeDebts(debts, finance, today)) {
    for (let k = s.next.number; k <= d.installmentsTotal; k++) {
      const date = dueDate(d, k)
      if (date > to) break
      if (date < from) continue
      const amount = k === s.next.number ? s.next.missing : schedule(d).rows[k - 1].amount
      out.push({ id: d.id, name: d.name, debtType: d.debtType, block: d.block, number: k, total: d.installmentsTotal, date, amount, currency: d.currency, base: toBase(d, amount, finance) })
    }
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
}
// Avisos: la próxima cuota de cada deuda si vence en `within` días o ya venció. days < 0: vencida.
export const debtAlerts = (debts, finance, today, within = 3) => activeDebts(debts, finance, today)
  .map(({ debt: d, status: s }) => ({ id: d.id, name: d.name, date: s.next.date, days: daysTo(today, s.next.date), overdue: s.overdue, amount: s.next.missing, currency: d.currency, base: s.base.missing }))
  .filter((x) => x.days <= within).sort((a, b) => a.days - b.days)

// Las cuotas como si fueran gastos fijos, para «¿cabe en mi ingreso?» (fixedPlan). Un pago único no es un compromiso mensual.
export const debtRules = (debts, finance, today) => activeDebts(debts, finance, today).filter(({ debt: d, status: s }) => d.installmentsTotal > 1 && !s.mismatch && s.base.installment > 0)
  .map(({ debt: d, status: s }) => ({ id: `debt.${d.id}`, name: d.name, amount: s.base.installment, block: d.block, day: d.dueDay, active: true }))
export function debtCommitment(debts, finance, today) {
  const rules = debtRules(debts, finance, today)
  const byBlock = { needs: 0, wants: 0, savings: 0 }
  for (const r of rules) byBlock[r.block] += r.amount
  return { monthly: sum(rules, 'amount'), byBlock, count: rules.length }
}
// Totales de las activas en la moneda principal.
export function debtTotals(debts, finance, today) {
  const list = activeDebts(debts, finance, today).filter((x) => !x.status.mismatch)
  const of = (type) => sum(list.filter((x) => x.debt.debtType === type).map((x) => x.status.base), 'remaining')
  return { count: list.length, remaining: of('good') + of('bad'), good: of('good'), bad: of('bad'), interestLeft: sum(list.map((x) => x.status.base), 'interestLeft') }
}

// ---------- Deuda buena: saldo frente a retorno ----------

// null si no está vinculada (o su inversión ya no existe). Todo en la principal. returnPct: retorno sobre el costo total de la deuda, con interés.
export function debtReturn(d, status, finance, investments) {
  const inv = d.investmentId && investments?.items.find((i) => i.id === d.investmentId)
  if (d.debtType !== 'good' || !inv) return null
  const returned = sum(returnsOf(finance, inv.id), 'amount')
  const { paid, total } = status.base
  return { name: inv.name, closed: inv.status === 'closed', returned, returnPct: total > 0 ? Math.floor((returned / total) * 100) : 0, debtPct: status.progress, gap: returned - paid }
}
export const leftText = (s) => (s.active ? tr('Te faltan {remaining} para terminar de pagar la deuda', { remaining: formatMoney(s.remaining, s.currency) }) : tr('Deuda pagada'))
export function returnText(r, currency) {
  const head = tr('«{name}» te ha devuelto {returned}: el {returnPct} % de lo que cuesta la deuda, y llevas pagado el {debtPct} %.', { name: r.name, returned: formatMoney(r.returned, currency), returnPct: r.returnPct, debtPct: r.debtPct })
  return r.gap >= 0 ? tr('{head} Hasta hoy el retorno cubre lo que has pagado.', { head }) : tr('{head} Hasta hoy el retorno va {gap} por detrás de lo que has pagado.', { head, gap: formatMoney(-r.gap, currency) })
}
// Deudas buenas sin terminar que financian esa inversión.
export const debtsOfInvestment = (id, debts, finance, today) => activeDebts(debts, finance, today).filter((x) => x.debt.debtType === 'good' && x.debt.investmentId === id)

// ---------- Deuda mala: impacto en Gustos ----------

// Sale de los gastos: un abono en Gustos es siempre de consumo. Vale también cuando la deuda ya no existe.
export const wantsDebtSpent = (expenses) => sum(expenses.filter((e) => e.debtId && e.block === 'wants'), 'amount')
// block: el de Gustos de periodSummary. due: cuotas del periodo aún sin pagar (y las vencidas, si es el actual). left: para gustos nuevos.
export function wantsImpact(debts, finance, summary, period, today) {
  const spent = wantsDebtSpent(summary.expenses)
  const current = today >= period.start && today <= period.end
  const due = sum(dueBetween(debts, finance, current ? '0000-01-01' : period.start, period.end, today).filter((x) => x.block === 'wants' && period.end >= today), 'base')
  const block = summary.blocks.find((b) => b.id === 'wants')
  return { spent, due, left: block.free - due, assigned: block.assigned }
}
export function wantsText({ spent, due, left }, currency) {
  if (!spent && !due) return ''
  const money = (c) => formatMoney(c, currency)
  const what = [spent && tr('{spent} de Gustos ya se fue en deudas', { spent: money(spent) }), due && (spent ? tr('faltan {due} en cuotas', { due: money(due) }) : tr('Faltan {due} en cuotas', { due: money(due) }))].filter(Boolean).join(tr(' y '))
  return left > 0 ? tr('{what}. Para gustos nuevos quedan {left}: primero la cuota.', { what, left: money(left) }) : tr('{what}. Este periodo no queda para gustos nuevos: primero la cuota, luego lo demás.', { what })
}
// Veredicto de un periodo (mes o año). amount: abonado en Gustos.
export const debtVerdict = (amount, currency, when = tr('este ciclo')) => tr('{amount} de Gustos {when} pagó consumo pasado. Eso ya está decidido; lo que decides ahora es no sumar otra cuota y seguir hasta dejarla en cero.', { amount: formatMoney(amount, currency), when })
export const DEBT_STEPS = [m('Paga la cuota el mismo día que cobras, antes de cualquier gusto.'), m('No abras otra compra en cuotas hasta terminar la que tienes.')]

// ---------- Avisos al registrar ----------

const fold = (s) => String(s || '').toLocaleLowerCase('es').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
const WEAK = /^(?:deudas?|prestamos?|cuotas?|creditos?|tarjetas?|pagos?|compras?|para|del|los|las|una?)$/
const tokens = (s) => fold(s).split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !WEAK.test(w))
const alike = (a, b) => { const t = tokens(a); return t.length > 0 && tokens(b).some((w) => t.includes(w)) }
// Lo que ya está en Finanzas y podría contarse dos veces con los abonos. -> [texto]
export function doubleCountNotes({ name, principal, currency, fxRate }, finance) {
  const out = []
  const base = !principal ? 0 : currency === finance.currency ? principal : convert(principal, fxRate) || 0
  const rule = finance.fixedExpenses.find((r) => r.active && alike(name, r.name))
  if (rule) out.push(tr('Ya tienes el pago recurrente «{name}», que se carga solo. Si es esta misma cuota, páusalo o elimínalo: si no, se contaría dos veces.', { name: rule.name }))
  const loan = base && finance.extras.find((x) => x.amount === base && /prest|credito/.test(fold(x.description)))
  if (loan) out.push(tr('El dinero ya está como ingreso extra («{description}»). No lo registres otra vez: al devolverlo, los abonos lo compensan.', { description: loan.description }))
  const buy = base && !loan && finance.expenses.find((x) => !x.debtId && x.amount === base)
  if (buy) out.push(tr('Ya hay un gasto de {base}{x}. Si es la compra que pagas a cuotas, bórralo: los abonos ya la cuentan.', { base: formatMoney(base, finance.currency), x: buy.description ? ` (${quoted(buy.description)})` : '' }))
  return out
}

// ---------- Unión ----------

// Cambiaron en los dos dispositivos: los datos y el «dada por pagada» se eligen por separado (gana lo último de cada uno).
function join(x, y) {
  const later = (k) => { const [a, b] = [k(x), k(y)]; return a !== b ? (a > b ? x : y) : JSON.stringify(x) < JSON.stringify(y) ? x : y }
  const [data, status] = [later((i) => i.coreAt), later((i) => i.statusAt)]
  const m = validateDebt({ ...data, settledAt: status.settledAt, statusAt: status.statusAt, at: 0 }) || data
  const last = later((i) => i.at)
  const bare = (i) => JSON.stringify({ ...i, at: 0 })
  return { ...m, at: bare(m) === bare(last) ? last.at : last.at + 1 } // una mezcla nueva es otro cambio
}
export const debtStamp = (x) => x.at
const byId = (s) => Object.fromEntries(s.items.map((x) => [x.id, x]))
export const mergeDebts = (a, b, base) => validateDebts({ items: Object.values(mergeById(byId(a), byId(b), base, debtStamp, (x, y, id) => [[id, join(x, y)]])) })
// Importar un respaldo o restaurar una copia nunca quita deudas: se unen con las de ahora.
export const importDebts = (current, incoming) => mergeDebts(current, incoming, {})
