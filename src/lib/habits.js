import { fromKey, toKey, weekdayIndex } from './dates.js'

export const COLORS = {
  emerald: '#10b981',
  sky: '#38bdf8',
  violet: '#a78bfa',
  rose: '#fb7185',
  amber: '#fbbf24',
  orange: '#fb923c',
  teal: '#2dd4bf',
  slate: '#94a3b8',
}

export const colorOf = (name) => COLORS[name] || COLORS.emerald

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()))

// freq: { type: 'daily' } | { type: 'weekly', days: [0..6] }  (0 = lunes)
//     | { type: 'once', date: 'YYYY-MM-DD' }  (evento de un solo día)
// Un evento 'once' aparece SOLO en su fecha, nunca antes ni repetido. No depende de createdAt:
// se puede agendar algo para el futuro (o anotar algo pasado) y se ve en su día.
export const isScheduled = (habit, date) => {
  const k = toKey(date)
  if (habit.freq.type === 'once') return k === habit.freq.date
  if (k < habit.createdAt) return false
  if (habit.freq.type === 'daily') return true
  return habit.freq.days.includes(weekdayIndex(date))
}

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

export const seedHabits = () => {
  const created = '2000-01-01'
  return [
    { id: uid(), name: 'Tomar 3L de agua', goal: '3L', color: 'sky', freq: { type: 'daily' }, createdAt: created },
    { id: uid(), name: 'Dibujar', goal: '', color: 'violet', freq: { type: 'weekly', days: [4] }, createdAt: created },
    { id: uid(), name: 'Jugar básquet', goal: '', color: 'orange', freq: { type: 'weekly', days: [5] }, createdAt: created },
  ]
}
