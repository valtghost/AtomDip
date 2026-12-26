// Modos de conciencia y sabiduría diaria de «Hoy» (lógica pura): qué entrada toca y por qué. El contenido está en wisdomBank.js y las señales, en signals.js.
//
// CUÁNDO CAMBIA: solo con la fecha, la franja del día (mañana, tarde, noche) o el modo; también al pulsar «Ver otra». Entre medias queda fijada en
// `pick`, aunque cambien las señales (marcar un hábito no mueve la frase).
// CÓMO SE ELIGE: con los mismos datos sale siempre la misma. Puntúa el modo elegido, una señal que rota (la «principal» de esa franja), las demás señales
// y la franja; empata una mezcla de fecha y entrada. Sin señales ni modo también funciona.
// SIN REPETIR: lo ya visto queda fuera hasta que pase medio banco.
// TODO LOCAL: modo, historial y motivo viven en DAILY_KEY. No van a la nube, a los respaldos, al perfil público ni a Dipas.
import { WISDOM } from './wisdomBank.js'
import { isValidKey } from './dates.js'
import { m, opts } from './i18n.js'

export const DAILY_KEY = 'atomdip:daily' // { mode, read: día en que se leyó, pick: { key, id, why }, seen: [id], lo último primero }
export const MODES = opts([['auto', m('Automático')], ['calm', m('Calma')], ['focus', m('Enfoque')], ['discipline', m('Disciplina')], ['clarity', m('Claridad')]])
export const MODE_IDS = ['auto', 'calm', 'focus', 'discipline', 'clarity']

// Motivo breve: sereno, sin cifras y sin culpa.
export const WHY = {
  over: m('Para mirar tu mes con perspectiva.'), onplan: m('Porque tu reparto del mes va en orden.'),
  base: m('Porque estás construyendo tu base.'), baseDone: m('Porque tu base ya está firme.'),
  streak: m('Porque llevas una buena racha.'), restart: m('Para retomar con calma.'),
  proteinLeft: m('Para acompañar tu proteína de hoy.'), proteinMet: m('Porque ya cubriste tu proteína de hoy.'),
  calm: m('Para tu modo Calma.'), focus: m('Para tu modo Enfoque.'), discipline: m('Para tu modo Disciplina.'), clarity: m('Para tu modo Claridad.'),
  morning: m('Para empezar el día.'), afternoon: m('Para la mitad del día.'), night: m('Para cerrar el día.'),
}

export const slotOf = (date) => { const h = date.getHours(); return h >= 5 && h < 12 ? 'morning' : h >= 12 && h < 19 ? 'afternoon' : 'night' }

// FNV-1a: mezcla estable, igual en todos los navegadores.
function hash(s) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  h = Math.imul(h ^ (h >>> 15), 2246822507)
  return (h ^ (h >>> 13)) >>> 0
}
export const recentOf = (bank = WISDOM) => Math.floor(bank.length / 2)
const POINTS = { mode: 4, lead: 3, other: 1, slot: 1, sameAuthor: -2 }

// signals: ids de signals.js · seen: ids vistos, lo último primero -> { id, why }
export function pickWisdom({ day, slot, mode = 'auto', signals = [], seen = [] }, bank = WISDOM) {
  const lead = signals.length ? signals[hash(`${day}|${slot}`) % signals.length] : ''
  const recent = new Set(seen.slice(0, recentOf(bank)))
  const allowed = bank.filter((w) => !w.avoid.some((s) => signals.includes(s)) && (!w.needs || w.needs.some((s) => signals.includes(s))))
  const fresh = allowed.filter((w) => !recent.has(w.id))
  const last = bank.find((w) => w.id === seen[0])?.es.by
  let best = null
  for (const w of fresh.length ? fresh : allowed) {
    const has = (t) => w.tags.includes(t)
    const points = (has(mode) ? POINTS.mode : 0) + signals.reduce((a, s) => a + (has(s) ? (s === lead ? POINTS.lead : POINTS.other) : 0), 0) + (has(slot) ? POINTS.slot : 0) + (w.es.by === last ? POINTS.sameAuthor : 0)
    const tie = hash(`${day}|${slot}|${mode}|${w.id}`)
    if (!best || points > best.points || (points === best.points && tie > best.tie)) best = { w, points, tie }
  }
  return { id: best.w.id, why: [lead, ...signals, mode, slot].find((t) => t && best.w.tags.includes(t)) || '' }
}

// ---------- Lo guardado en este navegador ----------

const known = new Set(WISDOM.map((w) => w.id))
export const entryOf = (id) => WISDOM.find((w) => w.id === id)
const clean = (raw) => {
  const p = raw?.pick
  return {
    mode: MODE_IDS.includes(raw?.mode) ? raw.mode : 'auto',
    read: raw?.read === true && isValidKey(raw.day) ? raw.day : isValidKey(raw?.read) ? raw.read : '', // antes: { day, skip, read: true }
    pick: p && typeof p.key === 'string' && known.has(p.id) ? { key: p.key, id: p.id, why: Object.hasOwn(WHY, p.why) ? p.why : '' } : null,
    seen: Array.isArray(raw?.seen) ? [...new Set(raw.seen.filter((id) => known.has(id)))].slice(0, recentOf()) : [],
  }
}
let unsaved = null // sin sitio en localStorage: vale mientras la app siga abierta
export function readDaily(store = globalThis.localStorage) {
  if (unsaved) return unsaved
  try { return clean(JSON.parse(store.getItem(DAILY_KEY))) } catch { return clean(null) }
}
export function saveDaily(state, store = globalThis.localStorage) {
  try { store.setItem(DAILY_KEY, JSON.stringify(state)); unsaved = null } catch { unsaved = state }
}
// «Empezar de 0»: el modo es una preferencia y se queda; lo visto y el motivo son historial y se van.
export function resetDaily(store) {
  unsaved = null
  if (store.getItem(DAILY_KEY)) store.setItem(DAILY_KEY, JSON.stringify({ mode: readDaily(store).mode }))
}

// ctx: { day, slot, signals: () => [ids] }. Las señales solo se calculan cuando toca elegir.
export function nextDaily(state, { day, slot, signals }) {
  const pick = pickWisdom({ day, slot, mode: state.mode, signals: signals(), seen: state.seen })
  return { ...state, pick: { key: `${day}|${slot}|${state.mode}`, ...pick }, seen: [pick.id, ...state.seen.filter((id) => id !== pick.id)].slice(0, recentOf()) }
}
export const openDaily = (state, ctx) => (state.pick?.key === `${ctx.day}|${ctx.slot}|${state.mode}` ? state : nextDaily(state, ctx))

// Lo que se pinta. Solo una cita comprobada lleva comillas; el autor o la fuente va siempre con guion delante.
export function cardOf(entry, lang) {
  const x = entry[lang] || entry.es
  const quoted = entry.kind === 'quote' ? (lang === 'en' ? `“${x.text}”` : `«${x.text}»`) : x.text
  return { text: quoted, source: `— ${x.by}`, ref: x.ref, act: x.act || '' }
}
