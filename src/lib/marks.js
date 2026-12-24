// Marca de un historial archivado (`purged`), en Hábitos y en Finanzas: hasta qué día ya no hay detalle y lo que
// hace falta para que nada cambie por ello. La pone purge.js; aquí solo se valida. Mientras exista, validateData y
// validateFinance descartan todo lo de esa fecha o anterior: un dato archivado no reaparece por otra vía.
//   { to: 'YYYY-MM-DD' (incluido), at, digest: huella de lo que se quitó, prev?: marca del archivo anterior,
//     solo Hábitos: streak y best (racha general al final de `to` y la máxima hasta ahí), quits: { id: { from, best } } (racha limpia de cada uno) }
import { isValidKey } from './dates.js'

const count = (n) => (Number.isInteger(n) && n >= 0 && n <= 1e6 ? n : 0)

export function cleanMark(m, depth = 0) {
  if (!m || typeof m !== 'object' || !isValidKey(m.to) || depth > 30) return undefined
  const prev = cleanMark(m.prev, depth + 1)
  const quits = m.quits && typeof m.quits === 'object' ? Object.fromEntries(Object.entries(m.quits).filter(([, q]) => isValidKey(q?.from)).map(([id, q]) => [id, { from: q.from, best: count(q.best) }])) : null
  return {
    to: m.to, at: Number.isSafeInteger(m.at) && m.at > 0 ? m.at : 0, digest: typeof m.digest === 'string' ? m.digest.slice(0, 40) : '',
    ...(m.streak != null ? { streak: count(m.streak), best: Math.max(count(m.best), count(m.streak)) } : {}), ...(quits && Object.keys(quits).length ? { quits } : {}),
    ...(prev && prev.to < m.to ? { prev } : {}),
  }
}
