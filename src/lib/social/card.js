// Ficha pública (lógica pura): lo ÚNICO que se publica y lo único que se lee de otra persona. Lista blanca en los dos sentidos.
//   { username, level, streak, badges: [ids desbloqueados], avatar, banner }   avatar y banner: 'carpeta/archivo' en Storage, o ''
//
// Lo de otra persona no es de fiar: lo declara su propio navegador. Aquí se descarta lo que no tenga el formato o no esté en el catálogo, pero
// un nivel o una insignia inventados con formato válido no se pueden detectar.
import { BADGE_IDS } from '../badges.js'
import { MAX_LEVEL } from '../level.js'
import { isUsername } from './username.js'

export const MAX_STREAK = 36500
const FILE = /^[0-9a-f]{32}\.(?:webp|jpg|gif)$/
const PATH = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\/[0-9a-f]{32}\.(?:webp|jpg|gif)$/
export const isFileName = (s) => typeof s === 'string' && FILE.test(s)
export const isMediaPath = (s) => typeof s === 'string' && PATH.test(s)
const int = (n, min, max) => (Number.isFinite(n) ? Math.min(max, Math.max(min, Math.floor(n))) : min)
const known = (list) => BADGE_IDS.filter((id) => Array.isArray(list) && list.includes(id))

// Fila recibida -> ficha, o null si no sirve.
export function readCard(row) {
  if (!row || typeof row !== 'object' || !isUsername(row.username)) return null
  return {
    username: row.username, level: int(row.level, 1, MAX_LEVEL), streak: int(row.streak, 0, MAX_STREAK), badges: known(row.badges),
    avatar: isMediaPath(row.avatar) ? row.avatar : '', banner: isMediaPath(row.banner) ? row.banner : '',
  }
}

// Lo que se publica de este perfil. level: totalXp · streak: la racha global · badges: { id: fecha } (sin las fechas; las de hoy aún se
// pueden deshacer).
export const statsForCard = ({ level, streak, badges, today }) => ({ level: int(level.level, 1, MAX_LEVEL), streak: int(streak, 0, MAX_STREAK), badges: BADGE_IDS.filter((id) => badges[id] < today) })
// Lo mismo solo con las insignias que admite una base de datos con un schema.sql anterior (remote.js). ids: uno de SQL_TIERS.
export const trimStats = (s, ids) => ({ ...s, badges: s.badges.filter((id) => ids.includes(id)) })
export const sameStats = (a, b) => a.level === b.level && a.streak === b.streak && a.badges.join() === b.badges.join()
