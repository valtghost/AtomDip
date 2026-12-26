// Cuándo una acción de Dipas se hace directa y cuándo espera Confirmar. Lógica pura: lo decide la app con los datos ya validados de la tarjeta y
// con lo que ella misma sabe del turno. Nada de lo que escriba un modelo (texto, argumentos de más) cambia el resultado.
//
// Se pide confirmar si pasa cualquiera de estas cosas (en `why`, la primera):
//   source  el turno, o lo que el modelo tiene a la vista, lleva algo que no escribió el usuario: foto, voz, web o texto pegado
//   all     el usuario eligió «confirmar todo»
//   danger  borra, quita, abandona o cierra algo, o es un tipo que esta lista no conoce
//   rate    otra moneda sin un tipo de cambio guardado
//   doubt   hay algo supuesto, sugerido, por elegir o que parece repetido
//   amount  llega al monto alto, sumando todo lo que mueve el mismo mensaje
import { CONTEXT_ENTRIES } from './history.js'

export const PHOTO_ID = 'foto' // toolUseId de la tarjeta que sale de leer una foto

const RUNS = new Set(['events', 'habits', 'rename', 'move', 'folders', 'timer', 'expense', 'income', 'finance', 'debt', 'goal', 'food', 'foodbase', 'invest', 'sub', 'goalset'])
const SAFE = { invest: ['create', 'edit'], sub: ['create', 'edit', 'pause', 'resume'], goalset: ['complete', 'reopen', 'edit'] }

// ¿Escribió el usuario todo esto? opts: los del envío. entries: mensajes anteriores (de ellos, los que verá el modelo).
const alien = (m) => !!(m.web || m.attach || m.pasted || m.toolUseId === PHOTO_ID)
export function trustedTurn(entries = [], opts = {}) {
  if (alien(opts)) return false
  const seen = entries.filter((m) => m.role !== 'notice')
  // Si el corte cae a mitad de un turno, cuenta también el mensaje que lo empezó: de él salió la respuesta.
  let from = Math.max(0, seen.length - CONTEXT_ENTRIES)
  while (from > 0 && seen[from].role !== 'user') from--
  return !seen.slice(from).some(alien)
}

// Lo que mueve una tarjeta, en centavos de la moneda principal. null: no se puede saber (otra moneda sin tipo de cambio).
export function amountOf({ kind, items }) {
  let sum = 0
  for (const i of items) {
    if (i.include === false) continue
    if (['invest', 'sub'].includes(kind)) { if (i.type === 'pause' || i.type === 'remove') continue; if (i.amount && !i.base) return null; sum += i.base || 0 }
    else if (kind === 'investment') sum += i.proceeds || 0
    else if (kind === 'finance' && i.type === 'debt' && items.some((x) => x.type === 'extra' && x.include !== false)) continue // el mismo préstamo
    else sum += Number.isFinite(i.amount) ? i.amount : 0
  }
  return sum
}

const unsure = (kind, i) => !!(i.warning || i.assumed || i.suggested || i.est || i.doubt || i.include === false || (i.action && i.action !== 'create')
  || (['expense', 'sub'].includes(kind) && i.block === '') || i.subs?.some((s) => s.assumed || s.doubt || s.include === false))
const danger = ({ kind, items }) => !RUNS.has(kind) || !items.length || (SAFE[kind] ? items.some((i) => !SAFE[kind].includes(i.type)) : false)

// Lo que hace una tarjeta, sin las claves de sus filas: dos iguales son la misma acción.
export const signature = ({ kind, items }) => JSON.stringify([kind, items.map(({ key: _k, subs, ...i }) => (subs ? { ...i, subs: subs.map(({ key: _s, ...s }) => s) } : i))])

// Lo que recibe el modelo.
export const REPEATED = { estado: 'repetido', mensaje: 'La app ya tramitó esta misma petición: no se hizo dos veces.' }
export const DONE_NOW = 'Hecho al momento; el usuario ve «Deshacer» en el chat.'

export const newMeter = () => ({ cents: 0, done: new Set() })

// proposals: [{ toolUseId, proposal }] de UNA respuesta. meter: lo que llevan las respuestas anteriores del mismo mensaje (se actualiza).
// doubtful(proposal): dudas que dependen de los datos guardados. -> [{ direct, why, repeated }]
export function decide(proposals, { trusted = false, limit = 0, meter = newMeter(), doubtful = () => false } = {}) {
  const amounts = proposals.map((p) => amountOf(p.proposal))
  meter.cents += amounts.reduce((a, n) => a + (n || 0), 0)
  return proposals.map(({ toolUseId, proposal }, n) => {
    const sign = signature(proposal)
    const id = `${toolUseId}|${sign}`
    if (meter.done.has(id)) return { direct: false, repeated: true, why: '' } // la misma llamada, otra vez
    const again = meter.done.has(sign)
    meter.done.add(id).add(sign)
    const why = !trusted ? 'source' : !(limit > 0) ? 'all' : danger(proposal) ? 'danger' : amounts[n] === null ? 'rate'
      : again || proposal.items.some((i) => unsure(proposal.kind, i)) || doubtful(proposal) ? 'doubt' : amounts[n] > 0 && meter.cents >= limit ? 'amount' : ''
    return { direct: !why, why, repeated: false }
  })
}
