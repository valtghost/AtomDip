import { toKey, weekdayIndex } from './dates.js'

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
export const isScheduled = (habit, date) => {
  if (toKey(date) < habit.createdAt) return false
  if (habit.freq.type === 'daily') return true
  return habit.freq.days.includes(weekdayIndex(date))
}

export const freqLabel = (freq) => {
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
