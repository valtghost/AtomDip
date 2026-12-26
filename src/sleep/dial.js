// Reloj circular de sueño (lógica pura): 24 horas en una vuelta, con la medianoche arriba. Todo en minutos del día (0-1439).
import { NIGHT_LIMITS } from './sleep.js'
import { padTime } from '../lib/times.js'

export const DAY = 1440
export const SNAP = 15 // minutos
export const CYCLE = 90 // duración media de un ciclo de sueño: solo orienta
const [MIN, MAX] = NIGHT_LIMITS.map((h) => h * 60)

export const wrap = (m) => ((m % DAY) + DAY) % DAY
export const snap = (m) => wrap(Math.round(m / SNAP) * SNAP)
export const minutesOf = (time) => { const t = padTime(time); return t ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) : null }
export const timeOf = (m) => { const x = wrap(Math.round(m)); return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}` }
// Lo que se duerme, cruce o no la medianoche.
export const spanOf = (from, to) => wrap(to - from) || DAY
const fits = (from, to) => { const n = spanOf(from, to); return n >= MIN && n <= MAX }

// Punto del reloj a `r` del centro, y minutos hacia los que apunta un vector.
export const pointAt = (m, r, c = 0) => { const a = (m / DAY) * 2 * Math.PI; return [c + r * Math.sin(a), c - r * Math.cos(a)] }
export const minutesAt = (dx, dy) => wrap((Math.atan2(dx, -dy) / (2 * Math.PI)) * DAY)
export function arc(from, span, r, c) {
  const [x, y] = pointAt(from, r, c)
  const [X, Y] = pointAt(from + span, r, c)
  return `M${x.toFixed(2)} ${y.toFixed(2)}A${r} ${r} 0 ${span > DAY / 2 ? 1 : 0} 1 ${X.toFixed(2)} ${Y.toFixed(2)}`
}

// Arrastrar. part: 'from' | 'to' (un extremo: salta a los cuartos de hora) o 'arc' (los dos a la vez: la duración no cambia).
// start: { from, to } al empezar · at: hacia dónde apunta el dedo · grab: hacia dónde apuntaba al empezar.
// Un extremo no pasa de los límites de una noche: se queda donde estaba (now).
export function dragTo(part, start, at, grab, now = start) {
  if (part === 'arc') { const from = snap(start.from + wrap(at - grab)); return { from, to: wrap(from + spanOf(start.from, start.to)) } }
  const next = { ...now, [part]: snap(start[part] + wrap(at - grab)) }
  return fits(next.from, next.to) ? next : now
}
// Teclado: el cuarto de hora siguiente (dir 1) o anterior (-1).
export function stepTo(part, now, dir) {
  const next = { ...now, [part]: wrap((dir > 0 ? Math.floor(now[part] / SNAP) + 1 : Math.ceil(now[part] / SNAP) - 1) * SNAP) }
  return fits(next.from, next.to) ? next : now
}
// Fines de ciclo dentro de la noche.
export const cyclesOf = (from, to) => Array.from({ length: Math.ceil(spanOf(from, to) / CYCLE) - 1 }, (_, i) => wrap(from + (i + 1) * CYCLE))
// La luna: vacía sin dormir, llena al llegar al objetivo (0-1).
export const moonOf = (hours, goal) => (goal > 0 && hours > 0 ? Math.min(1, hours / goal) : 0)
