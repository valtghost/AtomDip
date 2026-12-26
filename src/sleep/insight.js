// Lectura del sueño (lógica pura): porcentaje, textos por tramo, franja de bajón y calificación de la semana.
//
// ES ORIENTACIÓN, NO MEDICINA. De dónde sale cada cosa (enlaces en docs/contratos.md, sección 26):
//   - Adultos: 7 horas o más con regularidad (consenso AASM/SRS, 2015, de 18 a 60 años). Más de 9 puede ser adecuado en jóvenes, al recuperar sueño o
//     con una enfermedad; en los demás no está claro. Por eso «muy alta» solo invita a mirar la calidad.
//   - Menores: 8 a 10 horas de los 13 a los 18 y 9 a 12 de los 6 a los 12 (AASM, 2016).
//   - Dormir poco: atención, tiempo de reacción, decisiones y emociones (NHLBI/NICHD); se acumula, y muchas veces sin notarlo (Van Dongen, 2003).
//   - Fin de semana: puede ayudar (National Sleep Foundation, 2023), pero no evitó los efectos de una semana corta (Depner, 2019).
//   - Al despertar, torpeza de unos 30 a 60 minutos, más si falta sueño (NIOSH). Bajón de media tarde, también sin comer (Monk, 2005).
//   - Regularidad: horarios constantes se asocian con mejor salud y rendimiento (National Sleep Foundation, 2023).
// Los cortes de la calificación y las fórmulas de la franja son decisiones de esta app, y la pantalla lo dice.
//
// CUIDADO: el objetivo es del usuario, pero el tramo y la calificación usan siempre la BASE de su edad. Bajar el objetivo no convierte una noche
// corta en una buena, y dormir de más tampoco suma.
import { shiftKey, instantOf, wallOf, zoneOf } from './zone.js'
import { nightsSince } from './sleep.js'
import { tr } from '../lib/i18n.js'

const HOUR = 3600000
const MIN = 60000
const ADULT = 18

// age: la declarada en Alimentación, o undefined. -> [mínimo, máximo] habitual
export const rangeOf = (age) => (age != null && age < 13 ? [9, 12] : age != null && age < ADULT ? [8, 10] : [7, 9])
export const isMinor = (age) => age != null && age < ADULT

// Del objetivo de esa noche, hasta 100: pasarse no es hacerlo mejor.
export const pctOf = (night) => Math.min(100, Math.round((night.durationHours / night.goal) * 100))
// 'short' | 'ok' | 'long', y 'broken' si la noche fue suficiente pero se despertó varias veces
export function bandOf(night, [min, max]) {
  if (night.durationHours < min) return 'short'
  return night.durationHours > max ? 'long' : night.broken ? 'broken' : 'ok'
}

// 7.33 -> «7 h 20 min»
export const hoursText = (h) => { const t = Math.round(h * 60); return t < 60 ? tr('{m} min', { m: t }) : `${Math.floor(t / 60)} h${t % 60 ? ` ${tr('{m} min', { m: t % 60 })}` : ''}` }

// -> { title, lines }
export function bandText(band, [min]) {
  if (band === 'short') return {
    title: tr('Sueño insuficiente'),
    lines: [
      tr('Por debajo de {min} h es más probable la somnolencia, reaccionar más lento y distraerte.', { min }),
      tr('También puede costar más frenar un impulso o decidir con calma: si puedes, deja las compras y las decisiones grandes para otro momento.'),
      tr('Dormir más el fin de semana puede ayudar, pero no compensa del todo una semana corta.'),
      tr('Si tienes sueño, no conduzcas ni uses maquinaria.'),
    ],
  }
  if (band === 'ok') return {
    title: tr('Sueño adecuado'),
    lines: [
      tr('Dormir lo suficiente ayuda a consolidar lo que aprendiste.'),
      tr('Es más fácil sostener la atención y reaccionar a tiempo.'),
      tr('Hay más margen para el autocontrol y para manejar las emociones.'),
    ],
  }
  return {
    title: band === 'long' ? tr('Más horas de lo habitual') : tr('Suficientes horas, con interrupciones'),
    lines: [
      band === 'long' ? tr('Puede ser normal si eres joven, vienes de dormir poco o estás recuperándote de algo.') : tr('Despertarse varias veces puede dejarte con menos descanso del que dicen las horas.'),
      tr('Si se repite y aun así despiertas sin descansar, revisa ruido, luz, horarios y cafeína, y coméntalo con un profesional de salud.'),
    ],
  }
}

// ---------- La semana ----------

export const WEEK = 7
export const MIN_NIGHTS = 4 // con menos no hay calificación
export const STEADY = 30 // minutos de variación al despertar: hasta aquí, constante
export const UNEVEN = 60 // más que esto, irregular
const wrap = (m) => ((((m + 720) % 1440) + 1440) % 1440) - 720 // de -720 a 719: las 23:50 y las 0:10 están a 20 minutos

// Cuánto se aparta, de media, la hora de despertar de la más típica (la mediana), en minutos. Cada una, con el reloj de su zona.
export function wakeSpread(nights) {
  if (nights.length < 2) return null
  const at = nights.map((n) => wallOf(n.wakeTime, zoneOf(n)).minutes)
  const rel = at.map((m) => wrap(m - at[0])).sort((a, b) => a - b)
  const mid = rel.length >> 1
  const median = rel.length % 2 ? rel[mid] : (rel[mid - 1] + rel[mid]) / 2
  return Math.round(rel.reduce((s, x) => s + Math.abs(x - median), 0) / rel.length)
}

// nights: sleep.nights · day: corte de «Empezar de 0» ('' = ninguno)
// -> { days: [{ key, night | null, cut }], logged, avg, pct, short, broken, spread, debt, grade: '' | 'best' | 'steady' | 'uneven' | 'deficit' }
export function weekOf(nights, today, range, day = '') {
  const valid = nightsSince(nights, day)
  const days = Array.from({ length: WEEK }, (_, i) => shiftKey(today, i - WEEK + 1)).map((key) => ({ key, night: valid[key] || null, cut: !!day && key < day }))
  const list = days.filter((d) => d.night).map((d) => d.night)
  const sum = (fn) => list.reduce((s, n) => s + fn(n), 0)
  const avg = list.length ? sum((n) => n.durationHours) / list.length : null
  const out = {
    days, logged: list.length, avg, pct: list.length ? Math.round(sum(pctOf) / list.length) : null,
    short: list.filter((n) => n.durationHours < range[0]).length, broken: list.filter((n) => n.broken).length,
    spread: wakeSpread(list), debt: Math.round(sum((n) => Math.max(0, range[0] - n.durationHours)) * 100) / 100,
  }
  return { ...out, grade: gradeOf(out, range) }
}
export function gradeOf({ logged, avg, short, broken, spread }, [min]) {
  if (logged < MIN_NIGHTS) return ''
  if (avg < min || short > logged / 2) return 'deficit'
  if (spread > UNEVEN || short > 2) return 'uneven'
  return spread <= STEADY && short <= 1 && broken <= 1 ? 'best' : 'steady'
}
export const gradeName = (g) => ({ best: tr('Óptima'), steady: tr('Estable'), uneven: tr('Irregular'), deficit: tr('Déficit') })[g] || tr('Sin calificación')
export const gradeText = (g, [min]) => ({
  best: tr('Horas suficientes y un horario constante.'),
  steady: tr('Horas suficientes, con alguna variación.'),
  uneven: tr('El promedio alcanza, pero cambian bastante las horas o el momento de despertar.'),
  deficit: tr('El promedio queda por debajo de {min} h, o la mayoría de las noches fueron cortas.', { min }),
})[g] || tr('Hacen falta al menos {n} noches registradas de las últimas 7.', { n: MIN_NIGHTS })

// ---------- Franja de bajón ----------

// Tres piezas: la torpeza al despertar, el valle de media tarde (punto medio entre las 14:30 y 8 horas después de despertar) y la falta de sueño de
// la semana, que ensancha y adelanta la franja 15 minutos por hora, hasta 60. Sin valle si se despertó fuera de 4:00 a 11:00: con ese horario
// (turnos de noche, viajes) la hora del reloj no dice dónde está el valle.
// -> { inertia: { start, end }, dip: { start, end } | null, level: 'low' | 'mid' | 'high', night }   instantes en ms
export function drowsyOf(night, debt, [min]) {
  const zone = zoneOf(night)
  const wake = wallOf(night.wakeTime, zone)
  const inertia = { start: night.wakeTime, end: night.wakeTime + (night.durationHours < min || night.broken ? 60 : 30) * MIN }
  const out = { inertia, dip: null, level: debt >= 7 ? 'high' : debt >= 2 ? 'mid' : 'low' }
  if (wake.minutes < 240 || wake.minutes > 660) return out
  const clock = instantOf(wake.key, '14:30', zone)
  const center = Math.min(clock + 2 * HOUR, Math.max(clock - 1.5 * HOUR, (clock + night.wakeTime + 8 * HOUR) / 2))
  const step = (t) => Math.round(t / (15 * MIN)) * 15 * MIN
  return { ...out, dip: { start: Math.max(inertia.end, step(center - HOUR - Math.min(60, debt * 15) * MIN)), end: step(center + HOUR) } }
}

// ---------- Bajar la exigencia ----------

// Solo una sugerencia que se lee en Hoy y en Dipas: no cambia metas, hábitos ni rachas. -> null | { why: 'night', hours } | { why: 'week' }
export function lightDay(nights, today, range, day = '') {
  const week = weekOf(nights, today, range, day)
  const night = week.days.at(-1).night
  if (night && night.durationHours < range[0]) return { why: 'night', hours: night.durationHours }
  return week.grade === 'deficit' ? { why: 'week' } : null
}
