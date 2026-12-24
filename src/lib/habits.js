import { fromKey, toKey, weekdayIndex } from './dates.js'
import { isQuit } from './quit.js'

// Colores de hábitos y carpetas. Se guarda la CLAVE, nunca el tono: las claves son las de siempre (datos,
// respaldos, nube y versiones anteriores siguen valiendo) y cada una se ve con el neón de su mismo matiz.
// Aquí está el tono del tema oscuro; lo que se pinta sale de --hue-* en index.css (el claro usa variantes
// más oscuras). El orden es el del selector.
export const COLORS = {
  teal: '#00F0FF',
  emerald: '#00FFC8',
  violet: '#9D4EDD',
  rose: '#FF2E63',
  amber: '#FFB800',
  orange: '#FF6B00',
  sky: '#3A86FF',
  slate: '#94A3B8',
}
export const COLOR_LABELS = {
  teal: 'Cian eléctrico', emerald: 'Menta neón', violet: 'Violeta neón', rose: 'Magenta coral',
  amber: 'Ámbar neón', orange: 'Naranja pulso', sky: 'Azul láser', slate: 'Acero frío',
}
export const DEFAULT_COLOR = 'teal'

const known = (name) => (Object.hasOwn(COLORS, name) ? name : DEFAULT_COLOR)
// Relleno o borde (alpha opcional) y su variante legible como texto pequeño.
export const colorOf = (name, alpha = 1) => `rgb(var(--hue-${known(name)}) / ${alpha})`
export const colorText = (name) => `rgb(var(--hue-${known(name)}-text))`

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()))

// freq: { type: 'daily' } | { type: 'weekly', days: [0..6] }  (0 = lunes)
//     | { type: 'once', date: 'YYYY-MM-DD' }  (evento de un solo día)
// Un evento 'once' aparece SOLO en su fecha, nunca antes ni repetido. No depende de createdAt:
// se puede agendar algo para el futuro (o anotar algo pasado) y se ve en su día.
// Los hábitos a dejar o moderar (quit.js) no son algo por cumplir: nunca están programados.
export const isScheduled = (habit, date) => {
  const k = toKey(date)
  return !isQuit(habit) && (habit.freq.type === 'once' || k >= habit.createdAt) && fallsOn(habit.freq, k, weekdayIndex(date))
}
// ¿La frecuencia cae en ese día? (k: 'YYYY-MM-DD', weekday: 0 = lunes)
export const fallsOn = (freq, k, weekday) => (freq.type === 'once' ? k === freq.date : freq.type === 'daily' || freq.days.includes(weekday))

// "jue, 21 ene 2027"
export const fmtOnce = (key) => fromKey(key).toLocaleDateString('es', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
// "jueves, 21 de enero de 2027"
export const fmtOnceLong = (key) => fromKey(key).toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

export const freqLabel = (freq) => {
  if (freq.type === 'once') return `Un solo día · ${fmtOnce(freq.date)}`
  if (freq.type === 'daily') return 'Todos los días'
  const names = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
  const d = [...freq.days].sort((a, b) => a - b)
  if (d.length === 7) return 'Todos los días'
  return d.map((i) => names[i]).join(' · ')
}

// Lista sin hábitos (primer inicio o todos borrados).
export const NO_HABITS = 'Todo empieza con un hábito pequeño. Crea el primero o cuéntale tu meta a Dipas.'
