// Validación de las entradas de herramientas de Dipas (lógica pura, sin React).
//
// Todo lo que llega del modelo (y, a través de él, del texto que pegó el usuario) se trata como
// DATO NO CONFIABLE: se valida aquí antes de mostrarse en una tarjeta o de aplicarse al store.
// Cada validador devuelve { ok: true, value } o { ok: false, error } (error legible, en español,
// que se devuelve al modelo como tool_result con is_error para que corrija o pregunte).
import { addDays, fromKey, isValidKey, toKey, weekdayIndex, DAY_NAMES } from '../dates.js'
import { COLORS } from '../habits.js'
import { BLOCKS, MAX_CENTS, parseAmount } from '../finance.js'

export const MAX_ITEMS = 60 // máximo de eventos/hábitos por propuesta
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

// ---------- propose_events ----------

export function validateEvents(input, todayKey) {
  if (!isObj(input) || !Array.isArray(input.events)) return fail('Falta la lista "events".')
  if (!input.events.length) return fail('La lista "events" está vacía.')
  if (input.events.length > MAX_ITEMS) return fail(`Máximo ${MAX_ITEMS} eventos por propuesta.`)
  const out = []
  for (const [i, e] of input.events.entries()) {
    const n = `Evento ${i + 1}`
    if (!isObj(e)) return fail(`${n}: formato inválido.`)
    const title = cleanText(e.title, MAX_TITLE)
    if (!title) return fail(`${n}: falta el título.`)
    const dateErr = checkDate(e.date, todayKey, `${n}: la fecha`)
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
    const note = cleanText(e.note, MAX_NOTE)
    const color = COLOR_NAMES.includes(e.color) ? e.color : 'amber'
    out.push({ title, date: e.date, note, color })
  }
  return ok(out)
}

// ---------- propose_habits ----------

export function validateHabits(input) {
  if (!isObj(input) || !Array.isArray(input.habits)) return fail('Falta la lista "habits".')
  if (!input.habits.length) return fail('La lista "habits" está vacía.')
  if (input.habits.length > MAX_ITEMS) return fail(`Máximo ${MAX_ITEMS} hábitos por propuesta.`)
  const out = []
  for (const [i, h] of input.habits.entries()) {
    const n = `Hábito ${i + 1}`
    if (!isObj(h)) return fail(`${n}: formato inválido.`)
    const name = cleanText(h.name, MAX_TITLE)
    if (!name) return fail(`${n}: falta el nombre.`)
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
    const goal = cleanText(h.goal, MAX_NOTE)
    const color = COLOR_NAMES.includes(h.color) ? h.color : 'emerald'
    out.push({ name, goal, color, freq })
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

// ---------- check_purchase ----------

const BLOCK_ALIASES = {
  needs: 'needs', necesidades: 'needs', necesidad: 'needs',
  wants: 'wants', gustos: 'wants', gusto: 'wants', deseos: 'wants',
  savings: 'savings', ahorro: 'savings', inversion: 'savings', 'ahorro / inversion': 'savings', 'ahorro/inversion': 'savings', 'ahorro e inversion': 'savings',
}

// categories: lista de Finanzas (para resolver "category" a su bloque).
export function validatePurchase(input, categories = []) {
  if (!isObj(input)) return fail('Falta "amount".')
  const amount = toCents(input.amount)
  if (amount == null || amount <= 0) return fail('"amount" debe ser un monto positivo en unidades de la moneda (p. ej. 400 o 399.90).')
  if (amount > MAX_CENTS) return fail('"amount" es demasiado grande.')
  let block = null
  let category = null
  if (input.block != null && input.block !== '') {
    block = BLOCK_ALIASES[normName(String(input.block))] || null
    if (!block) return fail(`"block" debe ser uno de: ${BLOCKS.map((b) => `${b.id} (${b.label})`).join(', ')}.`)
  }
  if (input.category != null && input.category !== '') {
    const wanted = normName(String(input.category))
    const cat = categories.find((c) => normName(c.name) === wanted)
    if (!cat) return fail(`No existe la categoría "${cleanText(String(input.category), 40)}". Categorías: ${categories.map((c) => c.name).join(', ') || '(ninguna)'}.`)
    category = cat
    if (block && block !== cat.block) return fail(`La categoría "${cat.name}" pertenece a otro bloque; indica solo uno de los dos.`)
    block = cat.block
  }
  return ok({ amount, block, category, description: cleanText(input.description, 120) })
}
