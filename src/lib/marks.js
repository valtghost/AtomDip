// Marca de un historial borrado (`purged`), en Hábitos y en Finanzas: hasta qué día ya no hay detalle y lo que
// hace falta para que nada cambie por ello. La pone purge.js; aquí solo se valida. Mientras exista, validateData y
// validateFinance descartan todo lo de esa fecha o anterior: un dato borrado no reaparece por otra vía.
//   { to: 'YYYY-MM-DD' (incluido), at, digest: huella de lo que se quitó, prev?: marca del borrado anterior,
//     solo Hábitos: streak y best (racha general al final de `to` y la máxima hasta ahí), quits: { id: { from, best } } (racha limpia de cada uno),
//       runs: { id: { streak, best } } (racha de cada hábito) y clean: { streak, best } (racha limpia general),
//     solo Finanzas: run: { streak, best } (racha financiera), saved: [{ date, tag, amount, subtype?, goalId? }], lo apartado en Ahorro que aún cuenta para una meta (goals.js), y
//     returns: [{ id, date, amount, sale? }], lo que devolvió cada inversión (investments.js)
//     payments: [{ id, date, amount, fx? }], lo que se abonó a cada deuda (debts.js) }
import { isValidKey } from './dates.js'
import { cleanTag } from './tags.js'
import { m, opts } from './i18n.js'

// Id de la inversión a la que apunta un ingreso extra (investmentId).
export const isLink = (x) => typeof x === 'string' && /^[\w.-]{1,80}$/.test(x)

// Dentro del bloque Ahorro / Inversión, un gasto puede decir qué fue (subtype) y a qué se vincula: una meta de ahorro (goalId) o
// una inversión (investmentId). Las dos cosas son opcionales: lo que no trae subtipo se queda sin él, no se adivina. Fuera del
// bloque, o si es el abono a una deuda, no hay ninguna. -> { subtype?, goalId?, investmentId? }, solo lo válido.
export const SUBTYPES = opts([['savings', m('Ahorro')], ['investment', m('Inversión')]])
const isGoalId = (x) => typeof x === 'string' && /^meta\.[\w.-]{1,95}$/.test(x)
export function savingLink({ block, debtId, subtype, goalId, investmentId }) {
  if (block !== 'savings' || isLink(debtId)) return {}
  if (subtype === 'savings') return { subtype, ...(isGoalId(goalId) ? { goalId } : {}) }
  return subtype === 'investment' ? { subtype, ...(isLink(investmentId) ? { investmentId } : {}) } : {}
}

const count = (n) => (Number.isInteger(n) && n >= 0 && n <= 1e6 ? n : 0)

const cleanRun = (r) => { const [streak, best] = [count(r?.streak), count(r?.best)]; return best || streak ? { streak, best: Math.max(best, streak) } : null }

export function cleanMark(m, depth = 0) {
  if (!m || typeof m !== 'object' || !isValidKey(m.to) || depth > 30) return undefined
  const prev = cleanMark(m.prev, depth + 1)
  const saved = (Array.isArray(m.saved) ? m.saved : []).filter((s) => isValidKey(s?.date) && s.date <= m.to && Number.isSafeInteger(s.amount) && s.amount > 0).map((s) => {
    const { subtype, goalId } = savingLink({ ...s, block: 'savings', debtId: undefined })
    return { date: s.date, tag: cleanTag(s.tag), amount: s.amount, ...(subtype ? { subtype } : {}), ...(goalId ? { goalId } : {}) }
  })
  const payments = (Array.isArray(m.payments) ? m.payments : []).filter((r) => isLink(r?.id) && isValidKey(r.date) && r.date <= m.to && Number.isSafeInteger(r.amount) && r.amount > 0)
    .map((r) => ({ id: r.id, date: r.date, amount: r.amount, ...(/^[A-Z]{3}$/.test(r.fx?.currency) && Number.isSafeInteger(r.fx.amount) && r.fx.amount > 0 ? { fx: { currency: r.fx.currency, amount: r.fx.amount } } : {}) }))
  const returns = (Array.isArray(m.returns) ? m.returns : []).filter((r) => isLink(r?.id) && isValidKey(r.date) && r.date <= m.to && Number.isSafeInteger(r.amount) && r.amount > 0).map((r) => ({ id: r.id, date: r.date, amount: r.amount, ...(r.sale === true ? { sale: true } : {}) }))
  const quits = m.quits && typeof m.quits === 'object' ? Object.fromEntries(Object.entries(m.quits).filter(([, q]) => isValidKey(q?.from)).map(([id, q]) => [id, { from: q.from, best: count(q.best) }])) : null
  const runs = m.runs && typeof m.runs === 'object' ? Object.fromEntries(Object.entries(m.runs).map(([id, r]) => [id, cleanRun(r)]).filter(([, r]) => r)) : {}
  const [clean, run] = [cleanRun(m.clean), cleanRun(m.run)]
  return {
    to: m.to, at: Number.isSafeInteger(m.at) && m.at > 0 ? m.at : 0, digest: typeof m.digest === 'string' ? m.digest.slice(0, 40) : '',
    ...(m.streak != null ? { streak: count(m.streak), best: Math.max(count(m.best), count(m.streak)) } : {}), ...(quits && Object.keys(quits).length ? { quits } : {}),
    ...(Object.keys(runs).length ? { runs } : {}), ...(clean ? { clean } : {}), ...(run ? { run } : {}),
    ...(saved.length ? { saved } : {}), ...(returns.length ? { returns } : {}), ...(payments.length ? { payments } : {}), ...(prev && prev.to < m.to ? { prev } : {}),
  }
}
