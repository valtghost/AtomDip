// Valores inventados con la forma que pintan las partes del perfil (components/ProfileParts.jsx). Usa las reglas reales de src/lib sin
// tocarlas: nada de src/ importa este archivo.
import { BADGE_IDS, BADGES } from '../src/lib/badges.js'
import { levelOf, MAX_LEVEL, rankOf, xpForLevel } from '../src/lib/level.js'

export const STREAKS = [['global', 'Global'], ['habit', 'De hábito'], ['clean', 'Limpia'], ['money', 'Financiera']]
export const MAX_STREAK = 999

export const clamp = (n, min, max) => Math.max(min, Math.min(max, Math.round(n) || 0))
export const streaksAt = (n) => Object.fromEntries(STREAKS.map(([id]) => [id, n]))

// XP total con la que se está en ese nivel, con pct % del camino al siguiente.
export function xpAt(level, pct = 0) {
  const n = clamp(level, 1, MAX_LEVEL)
  const [from, to] = [xpForLevel(n - 1), xpForLevel(n)]
  return from + Math.ceil(((to - from) * clamp(pct, 0, 99)) / 100)
}

const preset = (level, pct, [global, habit, clean, money], badges) => ({ id: level, xp: xpAt(level, pct), streaks: { global, habit, clean, money }, badges })
export const PRESETS = [
  preset(1, 20, [0, 1, 0, 0], []),
  preset(15, 45, [7, 12, 30, 3], ['reader', 'gym', 'unbreakable']),
  preset(40, 60, [90, 120, 45, 30], BADGE_IDS.slice(0, 12)),
  preset(75, 80, [180, 365, 240, 190], BADGE_IDS),
]

// Como totalXp (lib/progress.js): el nivel sale de la XP con la curva real; el reparto por origen es solo de ejemplo.
export function sampleLevel(xp, badges) {
  const level = levelOf(xp)
  const won = Math.min(level.xp, BADGES.filter((b) => badges.includes(b.id)).reduce((a, b) => a + b.xp, 0))
  const closings = Math.floor((level.xp - won) * 0.2)
  const goals = Math.floor((level.xp - won) * 0.1)
  return { ...level, rank: rankOf(level.level), parts: { days: level.xp - won - closings - goals, closings, goals, badges: won } }
}

// Como badgeList: las ganadas primero. on: el día que se enseña en ellas.
export const sampleBadges = (badges, on) => BADGES.map((b) => {
  const won = badges.includes(b.id)
  return { ...b, on: won ? on : '', value: 0, goal: 1, pct: won ? 100 : 35, text: 'Avance de ejemplo.' }
}).sort((a, b) => !!b.on - !!a.on)
