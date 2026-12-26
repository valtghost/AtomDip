// De un texto o una nota a un bloque con hora en el Calendario (lógica pura). El bloque es un evento de un día, como los de Hábitos: se marca, suma y
// se borra igual, y respeta las mismas reglas (timeline.js): nunca en un día que ya cerró.
//
// PRIVACIDAD. Solo pasa la primera línea (hasta 60 caracteres). El resto de la nota no sale de Notas: los eventos sí los puede consultar Dipas.
// La nota no se borra ni cambia: programar es copiar.
import { DEFAULT_COLOR } from './habits.js'
import { isValidKey } from './dates.js'
import { isTime, timeOf } from './times.js'
import { tr } from './i18n.js'

export const MAX_BLOCK = 60 // el mismo tope que el nombre de un hábito en su formulario
export function blockName(text) {
  const line = String(text || '').split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).find(Boolean) || ''
  return line.length > MAX_BLOCK ? `${line.slice(0, MAX_BLOCK - 1).trimEnd()}…` : line
}
export const noteText = (n) => (n?.title?.trim() ? n.title : n?.body || '')

// Hora en una fila de una hora: la mitad de arriba es en punto y la de abajo, y media.
export const halfHour = (hour, y, { top, height }) => `${String(hour).padStart(2, '0')}:${y - top >= height / 2 ? '30' : '00'}`

// -> { habit, same } o lanza Error legible. same: ya había uno igual ese día a esa hora (soltar dos veces en el mismo sitio no lo duplica).
export function blockFrom(text, { date, time }, { habits, today, id }) {
  const name = blockName(text)
  if (!name) throw new Error(tr('No hay texto que programar.'))
  if (!isValidKey(date)) throw new Error(tr('Elige el día.'))
  if (!isTime(time)) throw new Error(tr('Elige la hora.'))
  if (date < today) throw new Error(tr('Ese día ya cerró. Elige hoy o una fecha futura.'))
  const same = habits.find((h) => h.freq.type === 'once' && h.freq.date === date && h.name === name && timeOf(h) === time)
  return same ? { habit: same, same: true } : { habit: { newId: id, name, goal: '', color: DEFAULT_COLOR, freq: { type: 'once', date }, time }, same: false }
}
