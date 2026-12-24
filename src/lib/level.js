// Nivel, XP y rangos del perfil (lógica pura). La XP SALE del historial (progress.js): no hay ningún contador que se sume al pulsar.
//
// CURVA. xpForLevel(n) = XP TOTAL con la que se completa el nivel n y se pasa al n + 1. Es acumulada, no el costo de cada nivel:
// el nivel n va de xpForLevel(n − 1) a xpForLevel(n), y se empieza en el nivel 1 con 0 XP.
//
// DE DÓNDE SALE (y cuánto como mucho)
//   día:     20 × parte cumplida de lo programado. Crear más hábitos no da más: lo máximo es 20.
//            + racha global, solo si el día está completo: +2 desde 7 días, +4 desde 30, +6 desde 90, +8 desde 180
//            + 3 si hay hábitos a dejar o moderar y el día terminó limpio (uno o diez: 3)
//   mes:     cierre de Hábitos 150 (85 % o más) o 75 (70 % o más); el de Finanzas, 100 o 50
//   metas:   los 100 puntos que ya daba cumplirla a tiempo; 3 al mes como mucho y con 7 días o más desde que se creó
//   insignias: lo que diga cada una en badges.js (500, 250, 50 o 0: las que cuentan algo que ya da XP no suman otra vez)
import { tr } from './i18n.js'
export const DAY_XP = 20
export const CLEAN_XP = 3
export const STREAK_XP = [[180, 8], [90, 6], [30, 4], [7, 2]]
export const MAX_DAY_XP = DAY_XP + CLEAN_XP + STREAK_XP[0][1]
export const CLOSING_XP = { habits: [[85, 150], [70, 75]], finance: [[85, 100], [70, 50]] }
export const MAX_CLOSING_XP = 250
export const GOALS_PER_MONTH = 3
export const GOAL_DAYS = 7 // días entre crear una meta y cumplirla para que dé XP o cuente para su insignia
export const MIN_ACTIVITIES = 15 // actividades (o días de un hábito a dejar) que debe tener un cierre para dar XP

export const xpForLevel = (n) => (n <= 0 ? 0 : Math.round(150 * Math.pow(n, 1.35)))
export const MAX_LEVEL = 999

// XP total -> { level, xp, from, to, into, need, pct }
export function levelOf(total) {
  const xp = Number.isFinite(total) && total > 0 ? Math.floor(total) : 0
  let level = Math.max(1, Math.min(MAX_LEVEL, Math.floor(Math.pow(xp / 150, 1 / 1.35)))) // cerca; se ajusta por el redondeo
  while (level > 1 && xp < xpForLevel(level - 1)) level--
  while (level < MAX_LEVEL && xp >= xpForLevel(level)) level++
  const [from, to] = [xpForLevel(level - 1), xpForLevel(level)]
  return { level, xp, from, to, into: xp - from, need: Math.max(0, to - xp), pct: Math.min(100, Math.floor(((xp - from) / (to - from)) * 100)) }
}

// Rango según el nivel. `id` da los colores (--rank-* en index.css) y el dibujo del marco (ProfileFrame.jsx).
// Nombres propios de AtomDip: algo que germina, echa plumas y despega. No usar metales ni piedras: son los rangos de otros juegos.
export const RANKS = [
  { id: 1, min: 1, get name() { return tr('Germen') } }, { id: 2, min: 5, get name() { return tr('Brote') } }, { id: 3, min: 10, get name() { return tr('Pluma') } },
  { id: 4, min: 20, get name() { return tr('Vuelo') } }, { id: 5, min: 35, get name() { return tr('Órbita') } }, { id: 6, min: 50, get name() { return tr('Aurora') } }, { id: 7, min: 75, get name() { return tr('Cenit') } },
]
export const rankOf = (level) => RANKS.findLast((r) => level >= r.min) || RANKS[0]

// streak: racha global contando ese día. clean: el día terminó limpio.
export function dayXp({ done = 0, total = 0, streak = 0, clean = false }) {
  const full = total > 0 && done >= total
  const base = total > 0 ? Math.round((DAY_XP * Math.min(done, total)) / total) : 0
  return base + (full ? STREAK_XP.find(([min]) => streak >= min)?.[1] || 0 : 0) + (clean ? CLEAN_XP : 0)
}
export const closingXp = (kind, pct) => CLOSING_XP[kind].find(([min]) => pct >= min)?.[1] || 0

// ---------- Tramos de una racha ----------

// `id` da el color (--tier-* en index.css) y el dibujo del emblema (StreakEmblem.jsx). Los nombres se muestran siempre: el tramo no
// depende solo del color.
export const TIERS = [
  { id: 1, min: 1, get name() { return tr('Inicio') } }, { id: 2, min: 7, get name() { return tr('Constancia') } }, { id: 3, min: 30, get name() { return tr('Élite') } }, { id: 4, min: 180, get name() { return tr('Leyenda') } },
]
// -> { id, name, min } (id 0: sin racha) + next: { name, days: los que faltan } o null + grow: cuánto se avanzó dentro del tramo (0 a 1)
export function tierOf(days) {
  const n = Math.max(0, Math.floor(days) || 0)
  const tier = TIERS.findLast((t) => n >= t.min) || { id: 0, min: 0, name: tr('Sin racha') }
  const next = TIERS[tier.id]
  return { ...tier, next: next ? { name: next.name, days: next.min - n } : null, grow: next ? (n - tier.min) / (next.min - tier.min) : 1 }
}
