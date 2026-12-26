// Tarjeta diaria de «Hoy» (lógica pura): qué entrada toca. El contenido está en wisdomBank.js.
// La elección sale solo de la fecha local: es la misma para todos y no se repite hasta recorrer el banco entero.
import { fromKey } from './dates.js'
import { WISDOM } from './wisdomBank.js'

export const DAILY_KEY = 'atomdip:daily' // { day, skip, read }: solo de hoy y de este navegador

const gcd = (a, b) => (b ? gcd(b, a % b) : a)
// Paso coprimo con el tamaño: visita todas una vez por vuelta y, como el banco va por grupos, dos días seguidos caen lejos.
export function strideOf(n) {
  let s = Math.max(1, Math.round(n * 0.382))
  while (gcd(s, n) !== 1) s++
  return s
}
const dayNumber = (key) => { const d = fromKey(key); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5) }
const mod = (a, n) => ((a % n) + n) % n

// skip: cuántas veces se pidió otra hoy. Las de repuesto salen de la otra mitad de la vuelta: no son la de ayer ni la de mañana.
export function wisdomFor(day, skip = 0, bank = WISDOM) {
  const n = bank.length
  const turn = mod(skip, n)
  return bank[mod((dayNumber(day) + (turn ? Math.floor(n / 2) + turn - 1 : 0)) * strideOf(n), n)]
}

// Lo que se pinta. Solo una cita comprobada lleva comillas; el autor o la fuente va siempre con guion delante.
export function cardOf(entry, lang) {
  const x = entry[lang] || entry.es
  const quoted = entry.kind === 'quote' ? (lang === 'en' ? `“${x.text}”` : `«${x.text}»`) : x.text
  return { text: quoted, source: `— ${x.by}`, ref: x.ref, act: x.act || '' }
}

export function readDaily(day, store = globalThis.localStorage) {
  let raw = null
  try { raw = JSON.parse(store.getItem(DAILY_KEY)) } catch {}
  return raw?.day === day ? { day, skip: Number.isSafeInteger(raw.skip) && raw.skip > 0 ? raw.skip % WISDOM.length : 0, read: raw.read === true } : { day, skip: 0, read: false }
}
export function saveDaily(state, store = globalThis.localStorage) {
  try { store.setItem(DAILY_KEY, JSON.stringify(state)) } catch {} // sin sitio: vale mientras la app siga abierta
}
