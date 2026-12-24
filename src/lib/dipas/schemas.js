// Validación de las entradas de herramientas de Dipas (lógica pura, sin React).
//
// Todo lo que llega del modelo (y, a través de él, del texto que pegó el usuario) se trata como
// DATO NO CONFIABLE: se valida aquí antes de mostrarse en una tarjeta o de aplicarse al store.
// Cada validador devuelve { ok: true, value } o { ok: false, error } (error legible, en español,
// que se devuelve al modelo como tool_result con is_error para que corrija o pregunte).
import { addDays, fromKey, isValidKey, toKey, weekdayIndex, DAY_NAMES } from '../dates.js'
import { COLORS, DEFAULT_COLOR } from '../habits.js'
import { BLOCKS, MAX_CENTS, parseAmount } from '../finance.js'
import { cleanTag, MAX_TAG, tagKey } from '../tags.js'
import { isDay } from '../recurrence.js'
import { isFolder, MAX_SUBTASK_NAME, MAX_SUBTASKS } from '../folders.js'
import { fmtDuration, isDuration, MAX_TIMER } from '../timers.js'
import { isClosingDay, isMonth, LAST } from '../stats.js'
import { closedError } from '../timeline.js'
import { DEFAULT_LIMIT, DEFAULT_MAX, isQuit, isQuitKind, limitError } from '../quit.js'
import { fmtTime, liftTime, padTime, splitItem, splitNote } from '../times.js'
import { parseDuration } from './local/duration.js'
import { collapse, fold, removeSpans } from './local/text.js'

export const MAX_ITEMS = 60 // máximo de eventos/hábitos por propuesta de creación
export const MAX_TITLE = 60 // como el campo Nombre del modal de hábitos
export const MAX_NOTE = 60 // como la meta/nota de un hábito
export const MAX_RANGE_DAYS = 62 // get_schedule: rango máximo consultable
export const YEARS_AHEAD = 5 // fechas aceptadas: de hace 1 año a 5 años vista
export const COLOR_NAMES = Object.keys(COLORS)

const ok = (value) => ({ ok: true, value })
const fail = (error) => ({ ok: false, error })
const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x)

// Texto limpio: sin caracteres de control, espacios colapsados, recortado.
export function cleanText(s, max) {
  if (typeof s !== 'string') return ''
  // eslint-disable-next-line no-control-regex
  return s.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)
}

export const normName = (s) => cleanText(s, 200).toLocaleLowerCase('es').normalize('NFD').replace(/[\u0300-\u036f]/g, '')

// Fecha válida y dentro de un rango razonable respecto a hoy.
export function checkDate(k, todayKey, label = 'La fecha') {
  if (!isValidKey(k)) return `${label} "${String(k).slice(0, 20)}" no es una fecha válida (formato YYYY-MM-DD).`
  const today = fromKey(todayKey)
  const min = toKey(addDays(today, -366))
  const max = toKey(new Date(today.getFullYear() + YEARS_AHEAD, today.getMonth(), today.getDate()))
  if (k < min || k > max) return `${label} ${k} está fuera del rango permitido (${min} a ${max}).`
  return null
}

// Igual, y además hoy o futura: en un día cerrado no se agenda ni se cambia nada (lib/timeline.js).
export const checkOpenDate = (k, todayKey, label = 'La fecha') => checkDate(k, todayKey, label) || (k < todayKey ? `${label} ${k} ya pasó y un día cerrado no se reescribe: elige hoy o una fecha futura.` : null)

// Montos: unidades normales de moneda (número o texto) -> centavos enteros con parseAmount de finance.js.
// Los números se fijan antes a 2 decimales ("400.5" -> "400.50") para que parseAmount no lea un
// tercer decimal como separador de miles.
export function toCents(amount) {
  if (typeof amount === 'number') {
    if (!Number.isFinite(amount) || amount <= 0) return null
    return parseAmount(amount.toFixed(2))
  }
  if (typeof amount === 'string') return parseAmount(amount)
  return null
}

// ---------- Hora y duración ----------
//
// La hora va en `time` y la duración en el temporizador; ninguna se queda como texto. Se aplica aquí, a lo que
// llegue de Local o de un modelo: «15:00 · con Ana» -> hora + nota; «Meditar 15 minutos» -> «Meditar» + 15 min.
// Solo se retira lo que ES la duración: si la nota dice algo más, eso se queda.

const NOT_TIMED = /\b(?:dormir|sueno|ayun\w*|viaj\w*|vuelo)\b/ // duran, pero nadie les pone una cuenta atrás
const SETS = /\b(?:series?|repeticiones|veces|rondas|x)\s*(?:de\s+)?$/ // «3 series de 30 segundos»
const FILL = /^(?:[\s:.()]|(?:de|por|durante|unos|unas|con|duracion|dura|temporizador)\b)*$/
const TIDY_START = /^(?:de|por|durante|unos|unas)\s+/i
const TIDY_END = /[\s,.;:(–-]+(?:(?:de|por|durante|unos|unas|al\s+d[ií]a|por\s+d[ií]a|diari[oa]s?)[\s,.;:)]*)*$/i

function lengthIn(text) {
  const d = parseDuration(text)
  if (!d || d.error || SETS.test(fold(text).slice(0, d.start))) return null
  return { ...d, rest: collapse(removeSpans(text, [[d.start, d.end]])) }
}

// keep(name): el nombre es literal (entre comillas, de un hábito que ya existe o corregido en la tarjeta).
export function readWhen({ name, note, time = '', timer = 0 }, keep) {
  let rest = cleanText(note, 200)
  const s = splitNote(rest)
  if (s.time && (!time || time === s.time)) { time = s.time; rest = s.note }
  if (!NOT_TIMED.test(fold(name))) {
    rest = rest.split(/\s*·\s*/).map((p) => {
      const d = lengthIn(p)
      if (!d || (timer && timer !== d.seconds)) return p
      const more = p.slice(d.end)
      if (!FILL.test(fold(d.rest)) && !(d.start === 0 && /^(?:\s*[,;(]|\s+(?:en|con|sin|de|cada)\s)/i.test(more))) return p
      timer = d.seconds
      return FILL.test(fold(d.rest)) ? '' : more.replace(/^[\s,;]+/, '').replace(TIDY_START, '')
    }).filter(Boolean).join(' · ')
    const d = !keep?.(name) && lengthIn(name)
    const bare = d && (!timer || timer === d.seconds) ? d.rest.replace(TIDY_START, '').replace(TIDY_END, '').trim() : ''
    if (bare) { name = bare.charAt(0).toLocaleUpperCase('es') + bare.slice(1); timer = d.seconds }
  }
  return { name, note: rest.slice(0, MAX_NOTE).trim(), time, timer }
}

// '' o undefined: sin hora. -> { time } o { error }
export const readTime = (raw, n = '') => {
  if (raw == null || raw === '') return { time: '' }
  const time = padTime(raw)
  return time ? { time } : { error: `${n}"time" debe ser una hora real en formato HH:MM de 24 horas (p. ej. "15:00").` }
}
const extras = ({ time, timer }) => ({ ...(time ? { time } : {}), ...(timer ? { timer } : {}) })
const readTimer = (h, n) => {
  if (h.timer_minutes == null) return { timer: 0 }
  const timer = toSeconds({ minutes: h.timer_minutes })
  return timer ? { timer } : { error: `${n}"timer_minutes" no es válido. ${TIMER_LIMIT}` }
}

// ---------- propose_events ----------

export function validateEvents(input, todayKey, { keep } = {}) {
  if (!isObj(input) || !Array.isArray(input.events)) return fail('Falta la lista "events".')
  if (!input.events.length) return fail('La lista "events" está vacía.')
  if (input.events.length > MAX_ITEMS) return fail(`Máximo ${MAX_ITEMS} eventos por propuesta.`)
  const out = []
  for (const [i, e] of input.events.entries()) {
    const n = `Evento ${i + 1}`
    if (!isObj(e)) return fail(`${n}: formato inválido.`)
    const title = cleanText(e.title, MAX_TITLE)
    if (!title) return fail(`${n}: falta el título.`)
    const dateErr = checkOpenDate(e.date, todayKey, `${n}: la fecha`)
    if (dateErr) return fail(dateErr)
    // Verificación determinista del día de la semana que dijo el usuario ("el lunes 21 de enero"):
    // si no coincide con la fecha, se rechaza para que el modelo pregunte en vez de adivinar.
    if (e.stated_weekday != null) {
      if (!Number.isInteger(e.stated_weekday) || e.stated_weekday < 0 || e.stated_weekday > 6) return fail(`${n}: stated_weekday debe ser un entero de 0 (lunes) a 6 (domingo).`)
      const real = weekdayIndex(fromKey(e.date))
      if (real !== e.stated_weekday) {
        return fail(`${n}: ${e.date} cae en ${DAY_NAMES[real].toLowerCase()}, no en ${DAY_NAMES[e.stated_weekday].toLowerCase()}. No propongas nada: pregunta al usuario qué fecha quiere.`)
      }
    }
    const at = readTime(e.time, `${n}: `)
    const dur = readTimer(e, `${n}: `)
    if (at.error || dur.error) return fail(at.error || dur.error)
    const w = readWhen({ name: title, note: e.note, time: at.time, timer: dur.timer }, keep)
    const color = COLOR_NAMES.includes(e.color) ? e.color : 'amber'
    out.push({ title: w.name, date: e.date, note: w.note, color, ...extras(w) })
  }
  return ok(out)
}

// ---------- propose_habits ----------

export function validateHabits(input, { keep } = {}) {
  if (!isObj(input) || !Array.isArray(input.habits)) return fail('Falta la lista "habits".')
  if (!input.habits.length) return fail('La lista "habits" está vacía.')
  if (input.habits.length > MAX_ITEMS) return fail(`Máximo ${MAX_ITEMS} hábitos por propuesta.`)
  const out = []
  for (const [i, h] of input.habits.entries()) {
    const n = `Hábito ${i + 1}`
    if (!isObj(h)) return fail(`${n}: formato inválido.`)
    const name = cleanText(h.name, MAX_TITLE)
    if (!name) return fail(`${n}: falta el nombre.`)
    if (isQuitKind(h.kind)) {
      const limit = h.monthly_limit ?? Math.min(DEFAULT_LIMIT, h.max_monthly_limit ?? DEFAULT_LIMIT)
      const max = h.max_monthly_limit ?? Math.max(DEFAULT_MAX, Number.isInteger(limit) ? limit : 0)
      const bad = h.kind === 'quit_limit' && limitError(limit, max)
      if (bad) return fail(`${n} ("${name}"): ${bad}`)
      out.push({ name, goal: cleanText(h.goal, MAX_NOTE), color: COLOR_NAMES.includes(h.color) ? h.color : 'slate', freq: { type: 'daily' }, habitKind: h.kind, ...(h.kind === 'quit_limit' ? { monthlyLimit: limit, maxMonthlyLimit: max } : {}) })
      continue
    }
    let freq
    if (h.daily === true) {
      if (Array.isArray(h.days) && h.days.length && h.days.length < 7) return fail(`${n} ("${name}"): usa "daily" o "days", no ambos.`)
      freq = { type: 'daily' }
    } else {
      if (!Array.isArray(h.days) || !h.days.length) return fail(`${n} ("${name}"): indica "days" (0 = lunes … 6 = domingo) o "daily": true.`)
      if (h.days.length > 7 || !h.days.every((d) => Number.isInteger(d) && d >= 0 && d <= 6)) return fail(`${n} ("${name}"): los días deben ser enteros de 0 (lunes) a 6 (domingo).`)
      const days = [...new Set(h.days)].sort((a, b) => a - b)
      freq = days.length === 7 ? { type: 'daily' } : { type: 'weekly', days }
    }
    const at = readTime(h.time, `${n} ("${name}"): `)
    const dur = readTimer(h, `${n} ("${name}"): `)
    if (at.error || dur.error) return fail(at.error || dur.error)
    const w = readWhen({ name, note: h.goal, time: at.time, timer: dur.timer }, keep)
    const color = COLOR_NAMES.includes(h.color) ? h.color : DEFAULT_COLOR
    out.push({ name: w.name, goal: w.note, color, freq, ...extras(w) })
  }
  return ok(out)
}

// ---------- get_schedule ----------

export function validateRange(input, todayKey) {
  if (!isObj(input)) return fail('Faltan "from" y "to".')
  const fromErr = checkDate(input.from, todayKey, '"from"')
  if (fromErr) return fail(fromErr)
  const to = input.to == null ? input.from : input.to
  const toErr = checkDate(to, todayKey, '"to"')
  if (toErr) return fail(toErr)
  if (to < input.from) return fail('"to" no puede ser anterior a "from".')
  const span = Math.round((fromKey(to) - fromKey(input.from)) / 86400000) + 1
  if (span > MAX_RANGE_DAYS) return fail(`El rango máximo es de ${MAX_RANGE_DAYS} días.`)
  return ok({ from: input.from, to })
}

// ---------- find_items ----------

export const MAX_QUERY = 80

export function validateFind(input, todayKey) {
  if (!isObj(input)) return fail('Falta "query".')
  const query = cleanText(input.query, MAX_QUERY)
  let date = ''
  if (input.date != null && input.date !== '') {
    const err = checkDate(input.date, todayKey, '"date"')
    if (err) return fail(err)
    date = input.date
  }
  if (!query && !date) return fail('Indica "query" (nombre o parte del nombre) o "date".')
  return ok({ query, date })
}

// ---------- propose_delete ----------

export const MAX_DELETE = 10 // máximo de elementos por propuesta de borrado

// habits: lista actual del store. Cada id debe existir: ids inventados o de otra cosa se rechazan.
export function validateDelete(input, habits, todayKey) {
  if (!isObj(input) || !Array.isArray(input.items)) return fail('Falta la lista "items" con los "id" que devolvió find_items.')
  if (!input.items.length) return fail('La lista "items" está vacía.')
  if (input.items.length > MAX_DELETE) return fail(`Máximo ${MAX_DELETE} elementos por propuesta de borrado. No propongas borrados masivos: pregunta al usuario cuáles exactamente.`)
  const seen = new Set()
  const out = []
  for (const [i, it] of input.items.entries()) {
    const id = isObj(it) && typeof it.id === 'string' ? it.id.trim().slice(0, 80) : typeof it === 'string' ? it.trim().slice(0, 80) : ''
    if (!id) return fail(`Elemento ${i + 1}: falta "id".`)
    if (seen.has(id)) return fail(`Elemento ${i + 1}: el id "${id}" está repetido.`)
    seen.add(id)
    const h = habits.find((x) => x.id === id)
    if (!h) return fail(`No existe ningún hábito o evento con id "${id}". Usa find_items para obtener los ids reales; no los inventes.`)
    out.push(h)
  }
  let date = ''
  if (input.date != null && input.date !== '') {
    const err = checkDate(input.date, todayKey, '"date"')
    if (err) return fail(err)
    date = input.date
  }
  return ok({ habits: out, date })
}

// ---------- rename_habit ----------

const findById = (input, habits, n = '') => {
  const id = isObj(input) && typeof input.id === 'string' ? input.id.trim().slice(0, 80) : ''
  if (!id) return { error: `${n}Falta "id" (el que devolvió find_items).` }
  const habit = habits.find((x) => x.id === id)
  return habit ? { habit } : { error: `${n}No existe ningún hábito o evento con id "${id}". Usa find_items para obtener los ids reales; no los inventes.` }
}

// todayKey: sin él no se comprueba si es un evento de un día cerrado.
export function validateRename(input, habits, todayKey = '') {
  const { habit, error } = findById(input, habits)
  if (error) return fail(error)
  const raw = cleanText(input.new_name, 400)
  if (!raw) return fail('Falta "new_name": pregunta al usuario qué nombre quiere.')
  if (raw.length > MAX_TITLE) return fail(`"new_name" es demasiado largo (máximo ${MAX_TITLE} caracteres): propón uno corto.`)
  if (raw === habit.name) return fail(`«${habit.name}» ya se llama así: no hay nada que cambiar.`)
  const closed = closedError(habit, { ...habit, name: raw }, todayKey)
  if (closed) return fail(closed)
  return ok({ habit, newName: raw })
}

// ---------- propose_move ----------

// Evento de un día: "date". Hábito recurrente: "days" o "daily" (una fecha suelta se rechaza para no
// destruir su frecuencia). "time" ('' la quita) y "note" sirven en los dos.
export function validateMove(input, habits, todayKey) {
  if (!isObj(input) || !Array.isArray(input.items) || !input.items.length) return fail('Falta la lista "items".')
  if (input.items.length > MAX_DELETE) return fail(`Máximo ${MAX_DELETE} elementos por propuesta.`)
  const out = []
  for (const [i, it] of input.items.entries()) {
    const { habit, error } = findById(it, habits, `Elemento ${i + 1}: `)
    if (error) return fail(error)
    if (out.some((x) => x.habit.id === habit.id)) return fail(`Elemento ${i + 1}: «${habit.name}» está repetido.`)
    if (isQuit(habit)) return fail(`«${habit.name}» es un hábito a dejar o moderar: no tiene días que mover. Su límite se cambia en Hábitos.`)
    const hasDays = it.daily === true || (Array.isArray(it.days) && it.days.length > 0)
    const hasDate = it.date != null && it.date !== ''
    const hasNote = typeof it.note === 'string'
    const at = readTime(it.time, `«${habit.name}»: `)
    if (at.error) return fail(at.error)
    if (!hasDays && !hasDate && !hasNote && typeof it.time !== 'string') return fail(`«${habit.name}»: indica la nueva "date" (evento), los nuevos "days" (hábito) o la nueva "time".`)
    let freq = habit.freq
    if (habit.freq.type === 'once') {
      if (hasDays) return fail(`«${habit.name}» es un evento de un solo día: usa "date", no "days".`)
      if (hasDate) {
        const err = checkOpenDate(it.date, todayKey, `«${habit.name}»: la fecha`)
        if (err) return fail(err)
        if (it.stated_weekday != null && weekdayIndex(fromKey(it.date)) !== it.stated_weekday) return fail(`${it.date} cae en ${DAY_NAMES[weekdayIndex(fromKey(it.date))].toLowerCase()}, no en el día que dijo el usuario. No propongas nada: pregunta qué fecha quiere.`)
        freq = { type: 'once', date: it.date }
      }
    } else {
      if (hasDate) return fail(`«${habit.name}» es un hábito que se repite, no un evento: no se mueve a una fecha. Pregunta al usuario si quiere cambiar sus días de la semana ("days") o agendarlo solo esa vez (propose_events, sin tocar el hábito).`)
      if (hasDays) {
        const v = validateHabits({ habits: [{ name: habit.name, ...(it.daily === true ? { daily: true } : { days: it.days }) }] })
        if (!v.ok) return fail(v.error)
        freq = v.value[0].freq
      }
    }
    const cur = liftTime(habit) // con la hora en su campo aunque aún la tenga en la nota
    const said = splitNote(hasNote ? cleanText(it.note, 200) : '')
    const goal = hasNote ? said.note.slice(0, MAX_NOTE) : cur.goal || ''
    const time = typeof it.time === 'string' ? at.time : said.time || cur.time || ''
    if (JSON.stringify(freq) === JSON.stringify(habit.freq) && goal === (cur.goal || '') && time === (cur.time || '')) return fail(`«${habit.name}» ya está así: no hay nada que mover.`)
    const closed = closedError(habit, { ...habit, freq, goal, time }, todayKey)
    if (closed) return fail(closed)
    out.push({ habit, freq, goal, time })
  }
  return ok(out)
}

// ---------- propose_extra_income ----------

export const MAX_CONCEPT = 60
export const DEFAULT_CONCEPT = 'Ingreso extra'

// Fecha: hoy por defecto; nunca futura ni de hace más de un año.
export function validateExtraIncome(input, todayKey) {
  if (!isObj(input)) return fail('Faltan "amount" y "description".')
  const amount = toCents(input.amount)
  if (amount == null || amount <= 0) return fail('"amount" debe ser un monto positivo en unidades de la moneda (p. ej. 150 o 150.50). Si el usuario no lo dijo, pregúntale de cuánto fue.')
  if (amount > MAX_CENTS) return fail('"amount" es demasiado grande.')
  const description = cleanText(input.description, MAX_CONCEPT) || DEFAULT_CONCEPT
  let date = todayKey
  if (input.date != null && input.date !== '') {
    if (!isValidKey(input.date)) return fail(`La fecha "${String(input.date).slice(0, 20)}" no es válida (formato YYYY-MM-DD).`)
    if (input.date > todayKey) return fail('No se registran ingresos con fecha futura: usa hoy o una fecha pasada.')
    const min = toKey(addDays(fromKey(todayKey), -366))
    if (input.date < min) return fail(`La fecha ${input.date} es de hace más de un año; no se registra desde Dipas.`)
    date = input.date
  }
  return ok({ amount, description, date })
}

// ---------- propose_expense ----------

export const DEFAULT_EXPENSE = 'Gasto'

// value: { amount (centavos), description, date, tag, block } (tag y block: propuestos;
// los definitivos los elige placeExpense, en spending.js).
export function validateExpense(input, todayKey) {
  if (!isObj(input)) return fail('Faltan "amount" y "description".')
  const amount = toCents(input.amount)
  if (!amount) return fail('"amount" debe ser un monto positivo en unidades de la moneda. Si el usuario no lo dijo, pregúntale cuánto gastó.')
  if (amount > MAX_CENTS) return fail('"amount" es demasiado grande.')
  let date = todayKey
  if (input.date != null && input.date !== '') {
    const err = checkDate(input.date, todayKey, 'La fecha del gasto')
    if (err) return fail(err)
    if (input.date > todayKey) return fail('No se registran gastos con fecha futura: ofrece un recordatorio con propose_events.')
    date = input.date
  }
  const b = readBlock(input.block)
  if (b.error) return fail(b.error)
  return ok({ amount, description: cleanText(input.description, MAX_CONCEPT) || DEFAULT_EXPENSE, date, tag: cleanTag(cleanText(input.tag, MAX_TAG)), block: b.block || '' })
}

// ---------- propose_delete_fixed_expense ----------

// value: [regla de gasto fijo]
export function validateDeleteFixed(input, rules) {
  const ids = isObj(input) && Array.isArray(input.ids) ? input.ids : []
  if (!ids.length) return fail('Falta "ids": los de fixed_expenses en get_finance_snapshot.')
  if (ids.length > MAX_DELETE) return fail(`Máximo ${MAX_DELETE} gastos fijos por propuesta: pregunta al usuario cuáles exactamente.`)
  const out = []
  for (const x of ids) {
    const id = typeof x === 'string' ? x.trim().slice(0, 80) : ''
    const rule = rules.find((r) => r.id === id)
    if (!rule) return fail(`No existe ningún gasto fijo con id "${id}". Usa los ids de fixed_expenses en get_finance_snapshot; no los inventes.`)
    if (out.includes(rule)) return fail(`El id "${id}" está repetido.`)
    out.push(rule)
  }
  return ok(out)
}

// ---------- propose_fixed_income ----------

// Crear (name + amount + day) o cambiar (id + day y/o amount) un ingreso fijo. Nada retroactivo:
// start_date y payment_date (un cobro suelto que solo se agenda) no pueden ser pasados.
// value: { rule|null, name, amount (centavos), day, startDate, payment }
export function validateFixedIncome(input, rules, todayKey) {
  if (!isObj(input)) return fail('Faltan los datos del ingreso fijo.')
  const id = typeof input.id === 'string' ? input.id.trim().slice(0, 80) : ''
  const rule = id ? rules.find((r) => r.id === id) : null
  if (id && !rule) return fail(`No existe ningún ingreso fijo con id "${id}". Usa los ids de fixed_incomes en get_finance_snapshot; no los inventes.`)
  const has = (k) => input[k] != null && input[k] !== ''
  if (has('day') ? !isDay(input.day) : !rule) return fail('"day" debe ser un entero del 1 al 31 (31 = último día del mes). Si el usuario no lo dijo, pregúntale.')
  const amount = has('amount') ? toCents(input.amount) : rule?.amount
  if (!amount || amount > MAX_CENTS) return fail('"amount" debe ser un monto positivo en unidades de la moneda. Si el usuario no lo dijo, pregúntale de cuánto es.')
  const name = rule ? rule.name : cleanText(input.name, MAX_TITLE)
  if (!name) return fail('Falta "name": pregunta cómo se llama el ingreso (p. ej. "Sueldo").')
  const twin = !rule && input.separate !== true && rules.find((r) => normName(r.name) === normName(name))
  if (twin) return fail(`Ya existe el ingreso fijo «${twin.name}» (id "${twin.id}", día ${twin.day}). Para cambiarlo usa su id; solo si el usuario quiere OTRO aparte, repite con separate: true.`)
  for (const [k, label] of [['start_date', 'La fecha de inicio'], ['payment_date', 'La fecha del pago']]) {
    if (!has(k)) continue
    const err = checkDate(input[k], todayKey, label)
    if (err) return fail(err)
    if (input[k] < todayKey) return fail(`${label} ${input[k]} ya pasó: aquí no se registran abonos atrasados. Si ya lo cobró, usa propose_extra_income.`)
  }
  if (has('payment_date') && input.stated_weekday != null && weekdayIndex(fromKey(input.payment_date)) !== input.stated_weekday) return fail(`${input.payment_date} cae en ${DAY_NAMES[weekdayIndex(fromKey(input.payment_date))].toLowerCase()}, no en el día que dijo el usuario. No propongas nada: pregunta qué fecha es.`)
  const day = has('day') ? input.day : rule.day
  if (rule && day === rule.day && amount === rule.amount && !has('start_date')) return fail(`«${rule.name}» ya se abona el día ${rule.day} con ese monto: no hay nada que cambiar.`)
  return ok({ rule: rule || null, name, amount, day, startDate: has('start_date') ? input.start_date : '', payment: has('payment_date') ? input.payment_date : '' })
}

// ---------- propose_loan ----------

// value: { amount, addMoney, addReminder, addDebt (sustituye al recordatorio), received, due, repay, lender } (montos en centavos)
export function validateLoan(input, todayKey) {
  if (!isObj(input)) return fail('Faltan los datos del préstamo.')
  const addMoney = input.add_money === true
  const addDebt = input.add_debt === true
  const addReminder = input.add_reminder === true && !addDebt
  if (!addMoney && !addReminder && !addDebt) return fail('Indica qué eligió el usuario: add_money, add_reminder, add_debt o una combinación. Si aún no eligió, pregúntale.')
  const money = validateExtraIncome({ amount: input.amount, date: addMoney ? input.received_date : '' }, todayKey)
  if (!money.ok) return fail(money.error)
  const repay = input.repay_amount == null ? money.value.amount : toCents(input.repay_amount)
  if (!repay || repay > MAX_CENTS) return fail('"repay_amount" debe ser un monto positivo.')
  let due = ''
  if (addReminder || addDebt) {
    if (!input.due_date) return fail('Falta "due_date": pregunta al usuario qué día tiene que devolverlo.')
    const err = checkDate(input.due_date, todayKey, 'La fecha de devolución')
    if (err) return fail(err)
    if (input.due_date < todayKey) return fail('La fecha de devolución ya pasó: pregunta al usuario cuál es.')
    if (input.stated_weekday != null && weekdayIndex(fromKey(input.due_date)) !== input.stated_weekday) return fail(`${input.due_date} cae en ${DAY_NAMES[weekdayIndex(fromKey(input.due_date))].toLowerCase()}, no en el día que dijo el usuario. No propongas nada: pregunta qué fecha es.`)
    due = input.due_date
  }
  return ok({ amount: money.value.amount, addMoney, addReminder, addDebt, received: money.value.date, due, repay, lender: cleanText(input.lender, 30) })
}

// ---------- check_purchase ----------

const BLOCK_ALIASES = {
  needs: 'needs', necesidades: 'needs', necesidad: 'needs',
  wants: 'wants', gustos: 'wants', gusto: 'wants', deseos: 'wants',
  savings: 'savings', ahorro: 'savings', inversion: 'savings', 'ahorro / inversion': 'savings', 'ahorro/inversion': 'savings', 'ahorro e inversion': 'savings',
}

function readBlock(raw) {
  if (raw == null || raw === '') return { block: null }
  const block = BLOCK_ALIASES[normName(String(raw))]
  return block ? { block } : { block: null, error: `"block" debe ser uno de: ${BLOCKS.map((b) => `${b.id} (${b.label})`).join(', ')}.` }
}

// tags: las del usuario. Con "tag" y sin "block", cuenta el bloque donde usa esa etiqueta.
export function validatePurchase(input, tags = []) {
  if (!isObj(input)) return fail('Falta "amount".')
  const amount = toCents(input.amount)
  if (amount == null || amount <= 0) return fail('"amount" debe ser un monto positivo en unidades de la moneda (p. ej. 400 o 399.90).')
  if (amount > MAX_CENTS) return fail('"amount" es demasiado grande.')
  let { block, error } = readBlock(input.block)
  if (error) return fail(error)
  let tag = ''
  if (input.tag != null && input.tag !== '') {
    const known = tags.find((t) => tagKey(t.name) === tagKey(input.tag))
    if (!known && !block) return fail(`El usuario no tiene la etiqueta "${cleanText(String(input.tag), MAX_TAG)}": indica block. Etiquetas: ${tags.slice(0, 40).map((t) => t.name).join(', ') || '(ninguna)'}.`)
    if (known) { tag = known.name; block = block || known.block }
  }
  return ok({ amount, block, tag, description: cleanText(input.description, 120) })
}

// ---------- Estadísticas ----------

// '' = el que toque (el periodo en curso al consultar, el pendiente al cerrar).
export function validateMonth(input) {
  const month = isObj(input) && input.month != null ? String(input.month).trim() : ''
  return !month || isMonth(month) ? ok(month) : fail('"month" debe tener el formato YYYY-MM.')
}

export function validateClosingDay(input) {
  const raw = isObj(input) ? input.day : null
  const day = typeof raw === 'string' && /^\d+$/.test(raw.trim()) ? Number(raw) : raw
  return isClosingDay(day) ? ok(day) : fail(`"day" debe ser un entero del 1 al 28 o "${LAST}" (último día del mes). Si dijo 29, 30 o 31, ofrécele el último día.`)
}

// ---------- propose_folders ----------

export const MAX_FOLDERS = 14

const weekdayError = (date, stated) => (stated != null && weekdayIndex(fromKey(date)) !== stated ? `${date} cae en ${DAY_NAMES[weekdayIndex(fromKey(date))].toLowerCase()}, no en el día que dijo el usuario. No propongas nada: pregunta qué fecha quiere.` : '')

// value: [{ name, color, freq, time?, items: [{ name, time? }] }]. Mismo nombre y mismos días: se unen.
// Cada subtarea llega como texto («Cálculo 8:00») o como { name, time }.
export function validateFolders(input, todayKey) {
  if (!isObj(input) || !Array.isArray(input.folders) || !input.folders.length) return fail('Falta la lista "folders".')
  if (input.folders.length > MAX_FOLDERS) return fail(`Máximo ${MAX_FOLDERS} carpetas por propuesta.`)
  const out = []
  for (const [i, f] of input.folders.entries()) {
    const n = `Carpeta ${i + 1}`
    if (!isObj(f)) return fail(`${n}: formato inválido.`)
    const name = cleanText(f.name, MAX_TITLE)
    if (!name) return fail(`${n}: falta el nombre.`)
    let freq
    if (f.date != null && f.date !== '') {
      if (f.daily === true || (Array.isArray(f.days) && f.days.length)) return fail(`${n} ("${name}"): usa "date" (un solo día) o "days"/"daily", no ambos.`)
      const err = checkOpenDate(f.date, todayKey, `${n}: la fecha`) || weekdayError(f.date, f.stated_weekday)
      if (err) return fail(err)
      freq = { type: 'once', date: f.date }
    } else {
      const v = validateHabits({ habits: [{ name, days: f.days, daily: f.daily }] })
      if (!v.ok) return fail(`${n} ("${name}"): indica qué días le tocan ("days", 0 = lunes … 6 = domingo; "daily"; o "date" si es un solo día). Si el usuario no lo dijo, pregúntale.`)
      freq = v.value[0].freq
    }
    const at = readTime(f.time, `${n} ("${name}"): `)
    if (at.error) return fail(at.error)
    const read = (Array.isArray(f.items) ? f.items : []).map(readItem)
    const wrong = read.find((x) => x.error)
    if (wrong) return fail(`${n} ("${name}"): ${wrong.error}`)
    const items = uniqItems(read)
    if (!items.length) return fail(`${n} ("${name}"): falta "items" con al menos una subtarea.`)
    const twin = out.find((x) => normName(x.name) === normName(name) && JSON.stringify(x.freq) === JSON.stringify(freq))
    const all = twin ? uniqItems([...twin.items, ...items]) : items
    if (all.length > MAX_SUBTASKS) return fail(`${n} ("${name}"): máximo ${MAX_SUBTASKS} subtareas.`)
    if (twin) twin.items = all
    else out.push({ name, color: COLOR_NAMES.includes(f.color) ? f.color : COLOR_NAMES[i % COLOR_NAMES.length], freq, ...(at.time ? { time: at.time } : {}), items })
  }
  return ok(out)
}

// Lo que no se leyó con seguridad en una foto (media/schedule.js): solo para avisar en la tarjeta, no se guarda en la carpeta.
const unsure = (x) => ({ ...(x?.assumed === true ? { assumed: true } : {}), ...(x?.doubt === true ? { doubt: true } : {}) })

function readItem(x) {
  const obj = isObj(x)
  const s = splitItem(cleanText(obj ? x.name : x, 120))
  const at = readTime(obj ? x.time : '', `la subtarea "${s.name}": `)
  if (at.error) return at
  const time = at.time || s.time
  return { name: (at.time && s.time && at.time !== s.time ? cleanText(x.name, 120) : s.name).slice(0, MAX_SUBTASK_NAME).trim(), ...(time ? { time } : {}), ...unsure(x) }
}

// Sin repetidas. El mismo curso a dos horas son dos subtareas: la segunda lleva su hora en el nombre.
function uniqItems(list) {
  const out = []
  for (const x of list) {
    if (!x.name) continue
    const same = out.filter((y) => y.base === normName(x.name))
    if (!same.length) out.push({ ...x, base: normName(x.name) })
    else if (x.time && same.every((y) => y.time && y.time !== x.time)) out.push({ ...x, base: normName(x.name), name: `${x.name.slice(0, MAX_SUBTASK_NAME - 8)} (${fmtTime(x.time)})` })
    else if (x.time && same.length === 1 && !same[0].time) same[0].time = x.time
  }
  return out.map(({ base: _b, ...x }) => x)
}

// ---------- propose_timer ----------

// Horas, minutos y segundos -> segundos, o null si no es una duración válida.
export function toSeconds({ hours, minutes, seconds }) {
  const parts = [hours, minutes, seconds].map((x) => (x == null ? 0 : x))
  if (!parts.every((x) => typeof x === 'number' && Number.isFinite(x) && x >= 0)) return null
  const total = Math.round(parts[0] * 3600 + parts[1] * 60 + parts[2])
  return isDuration(total) ? total : null
}
export const TIMER_LIMIT = `El temporizador va de 1 segundo a ${fmtDuration(MAX_TIMER)}.`

// value: { habit|null, name, seconds, date }
export function validateTimer(input, habits, todayKey) {
  if (!isObj(input)) return fail('Faltan los datos del temporizador.')
  const seconds = toSeconds(input)
  if (!seconds) return fail(`Indica la duración con "hours", "minutes" o "seconds". ${TIMER_LIMIT} Si el usuario no la dijo, pregúntale.`)
  let date = todayKey
  if (input.date != null && input.date !== '') {
    const err = checkDate(input.date, todayKey, '"date"') || weekdayError(input.date, input.stated_weekday)
    if (err) return fail(err)
    if (input.date < todayKey) return fail('"date" no puede ser pasada.')
    date = input.date
  }
  if (input.id != null && input.id !== '') {
    const { habit, error } = findById(input, habits)
    if (error) return fail(error)
    if (isQuit(habit)) return fail(`«${habit.name}» es un hábito a dejar o moderar: no lleva temporizador.`)
    if (isFolder(habit)) return fail(`«${habit.name}» es una carpeta: el temporizador es solo para hábitos y eventos.`)
    return ok({ habit, name: habit.name, seconds, date })
  }
  const name = cleanText(input.name, MAX_TITLE)
  if (!name) return fail('Falta "name": la actividad, p. ej. "Leer un libro".')
  return ok({ habit: null, name, seconds, date })
}
