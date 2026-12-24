// Ingresos fijos desde Dipas (lógica pura): qué pasaría al crear o cambiar uno. Usa las mismas funciones
// que Finanzas (editRule, nextOccurrence), así que la tarjeta muestra exactamente lo que hará guardar.
//
// Cambiar el día solo afecta a los próximos abonos; lo ya registrado no se toca y nunca se registra
// nada hacia atrás. Por eso, el mes del cambio puede quedarse sin abono o tener dos: se avisa.
import { fmtShort, fromKey, toKey } from '../dates.js'
import { editRule, effectiveDay, incomeRule, nextOccurrence } from '../recurrence.js'
import { tr } from '../i18n.js'

// «los 20 de cada mes»; 31 = siempre el último día.
export const paydayText = (day) => (day === 31 ? tr('el último día de cada mes') : tr('los {day} de cada mes', { day }))

// ¿La fecha cae en ese día de pago? (día 30 -> 28 de febrero)
export const isPayday = (day, key) => {
  const d = fromKey(key)
  return effectiveDay(day, d.getFullYear(), d.getMonth()) === d.getDate()
}

// Regla tal como quedaría al guardar. item: { id, name, amount, day, startDate }. null si ya no existe.
export function ruleAfter(finance, item, today) {
  const { id, name, amount, day, startDate } = item
  if (!id) return { id: '__preview__', name, amount, day, active: true, startDate: startDate || today, lastProcessed: '' }
  const prev = (finance.fixedIncomes || []).find((r) => r.id === id)
  return prev ? editRule(prev, { amount, day, ...(startDate ? { startDate } : {}) }, today) : null
}

export function fixedPreview(finance, today, item) {
  const after = ruleAfter(finance, item, today)
  if (!after) return null
  const t = fromKey(today)
  const monthStart = toKey(new Date(t.getFullYear(), t.getMonth(), 1))
  const monthEnd = toKey(new Date(t.getFullYear(), t.getMonth() + 1, 0))
  const nextMonth = toKey(new Date(t.getFullYear(), t.getMonth() + 1, 1))
  const short = (k) => fmtShort(fromKey(k))
  const next = nextOccurrence(incomeRule(after), today)?.date || ''
  const prev = item.id ? finance.fixedIncomes.find((r) => r.id === item.id) : null
  const paid = prev ? (finance.incomes || []).filter((x) => x.ruleId === prev.id && x.date >= monthStart && x.date <= monthEnd) : []
  const inMonth = !!next && next <= monthEnd
  const notes = []
  let second = false
  if (!prev) {
    if (next === today) notes.push(tr('Hoy es día de pago: el abono de hoy se registrará al confirmar.'))
    else if (!inMonth && !item.startDate) notes.push(tr('El de este mes ya pasó: no se registra.'))
  } else if (!prev.active) notes.push(tr('Está pausado: no se abonará hasta que lo actives en Finanzas.'))
  else if (paid.length) {
    second = inMonth && prev.day !== item.day
    notes.push(second
      ? tr('Este mes ya se abonó ({date}): el {next} habría un segundo abono.', { date: short(paid[0].date), next: short(next) })
      : tr('El abono de este mes ({date}) ya se registró y no cambia.', { date: short(paid[0].date) }))
  } else if (!inMonth && prev.day !== item.day) notes.push(tr('Este mes no habrá abono automático: ese día ya pasó.'))
  if (item.day === 29 || item.day === 30) notes.push(tr('En meses más cortos, el último día.'))
  return { next, notes, second, nextMonth }
}
