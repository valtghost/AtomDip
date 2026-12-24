import { dayName, locale, langOf } from './i18n.js'
export const DAY_NAMES = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'] // 0 = lunes; en español, para comparar o guardar
// Días de la semana (0 = lunes): la inicial y el nombre, en el idioma elegido.
export const dayLetter = (i) => (langOf() === 'es' ? 'LMXJVSD'[i] : dayName(i, 'narrow'))

export const toKey = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export const fromKey = (k) => {
  const [y, m, d] = k.split('-').map(Number)
  return new Date(y, m - 1, d)
}

// true si `k` es una fecha real 'YYYY-MM-DD' (rechaza 2027-02-30, 2027-13-01...).
export const isValidKey = (k) => {
  if (typeof k !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(k)) return false
  const d = fromKey(k)
  return !Number.isNaN(d.getTime()) && toKey(d) === k
}

// 0 = lunes ... 6 = domingo
export const weekdayIndex = (d) => (d.getDay() + 6) % 7

export const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
export const startOfWeek = (d) => addDays(d, -weekdayIndex(d))
// Hoy, según la fecha local del dispositivo. Es la única puerta para marcar o desmarcar.
export const isToday = (key, now = new Date()) => key === toKey(now)
export const dayState = (key, today) => (key === today ? 'today' : key < today ? 'past' : 'future')
export const isSameDay = (a, b) => toKey(a) === toKey(b)

export const monthGrid = (year, month) => {
  const first = new Date(year, month, 1)
  const start = startOfWeek(first)
  const last = new Date(year, month + 1, 0)
  const total = Math.ceil((weekdayIndex(first) + last.getDate()) / 7) * 7
  return Array.from({ length: total }, (_, i) => addDays(start, i))
}

export const weekDays = (d) => {
  const s = startOfWeek(d)
  return Array.from({ length: 7 }, (_, i) => addDays(s, i))
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1)
export const fmtLong = (d) => cap(d.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' }))
export const fmtMonth = (d) => cap(d.toLocaleDateString(locale(), { month: 'long', year: 'numeric' }))
export const fmtShort = (d) => d.toLocaleDateString(locale(), { day: 'numeric', month: 'short' })
