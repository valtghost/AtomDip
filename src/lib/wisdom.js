// Modos de conciencia y sabiduría diaria de «Hoy» (lógica pura): qué entrada toca y por qué. El contenido está en wisdomBank.js y las señales, en signals.js.
//
// CUÁNDO CAMBIA: solo con la fecha, la franja del día (mañana, tarde, noche), el modo o el detonante; también al pulsar «Ver otra». Entre medias queda fijada en
// `pick`, aunque cambien las señales (marcar un hábito no mueve la frase).
// CÓMO SE ELIGE: con los mismos datos sale siempre la misma. Puntúa el detonante anotado hoy, el modo elegido, una señal que rota (la «principal» de esa franja), las demás señales
// y la franja; empata una mezcla de fecha y entrada. Sin nada de eso también funciona.
// SIN REPETIR: lo ya visto queda fuera hasta que pase medio banco.
// VERSÍCULOS: con ctx.verses en false (interruptor «Versículos bíblicos») no sale ninguno, y el que estuviera fijado se cambia.
// TODO LOCAL: modo, detonante, historial y motivo viven en DAILY_KEY. No van a la nube, a los respaldos, al perfil público ni a Dipas.
import { WISDOM } from './wisdomBank.js'
import { DAILY_KEY, held } from './daily.js'
import { TRIGGER_IDS, triggerOf } from '../awareness/triggers.js'
import { isValidKey } from './dates.js'
import { m, opts } from './i18n.js'

export { DAILY_KEY, resetDaily } from './daily.js'
// 'auto' no se llama «Automático»: junto a «Piloto automático» no se distinguirían.
export const MODES = opts([['auto', m('Según tu día')], ['piloto_automatico', m('Piloto automático')], ['reactivo_tenso', m('Reactivo o tenso')], ['enfocado_operativo', m('Enfocado, operativo')], ['reflexivo_revision', m('Reflexivo, en revisión')]])
export const MODE_IDS = ['auto', 'piloto_automatico', 'reactivo_tenso', 'enfocado_operativo', 'reflexivo_revision']
// Los modos de antes. «Calma» pasa a reflexivo y no a tenso: era lo que se buscaba, no cómo se sentía.
const OLD_MODES = { calm: 'reflexivo_revision', clarity: 'reflexivo_revision', focus: 'enfocado_operativo', discipline: 'enfocado_operativo' }

// Motivo breve: sereno, sin cifras y sin culpa.
export const WHY = {
  over: m('Para mirar tu mes con perspectiva.'), onplan: m('Porque tu reparto del mes va en orden.'),
  base: m('Porque estás construyendo tu base.'), baseDone: m('Porque tu base ya está firme.'),
  streak: m('Porque llevas una buena racha.'), restart: m('Para retomar con calma.'),
  proteinLeft: m('Para acompañar tu proteína de hoy.'), proteinMet: m('Porque ya cubriste tu proteína de hoy.'),
  trigger: m('Por lo que notaste hoy.'),
  piloto_automatico: m('Para salir un momento del piloto automático.'), reactivo_tenso: m('Para bajar un poco el ritmo.'), enfocado_operativo: m('Para sostener el foco.'), reflexivo_revision: m('Para mirar con calma.'),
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
const NO_VERSES = WISDOM.filter((w) => !w.verse)
const authorOf = (w) => (w?.verse ? 'verse' : w?.es.by) // dos versículos seguidos cuentan como el mismo autor
const POINTS = { trigger: 5, mode: 4, lead: 3, other: 1, slot: 1, sameAuthor: -2 }

// signals: ids de signals.js · trigger: detonante de hoy o '' · seen: ids vistos, lo último primero -> { id, why }
export function pickWisdom({ day, slot, mode = 'auto', trigger = '', signals = [], seen = [] }, bank = WISDOM) {
  const lead = signals.length ? signals[hash(`${day}|${slot}`) % signals.length] : ''
  const themes = triggerOf(trigger)?.tags || []
  const fits = (w) => themes.some((t) => w.themes.includes(t))
  const recent = new Set(seen.slice(0, recentOf(bank)))
  const allowed = bank.filter((w) => !w.avoid.some((s) => s === mode || s === trigger || signals.includes(s)) && (!w.needs || w.needs.some((s) => signals.includes(s))))
  const fresh = allowed.filter((w) => !recent.has(w.id))
  const last = authorOf(bank.find((w) => w.id === seen[0]))
  let best = null
  for (const w of fresh.length ? fresh : allowed) {
    const has = (t) => w.tags.includes(t)
    const points = (fits(w) ? POINTS.trigger : 0) + (has(mode) ? POINTS.mode : 0) + signals.reduce((a, s) => a + (has(s) ? (s === lead ? POINTS.lead : POINTS.other) : 0), 0) + (has(slot) ? POINTS.slot : 0) + (authorOf(w) === last ? POINTS.sameAuthor : 0)
    const tie = hash(`${day}|${slot}|${mode}|${w.id}`)
    if (!best || points > best.points || (points === best.points && tie > best.tie)) best = { w, points, tie }
  }
  return { id: best.w.id, why: fits(best.w) ? 'trigger' : [lead, ...signals, mode, slot].find((t) => t && best.w.tags.includes(t)) || '' }
}

// ---------- Lo guardado en este navegador ----------

const known = new Set(WISDOM.map((w) => w.id))
export const entryOf = (id) => WISDOM.find((w) => w.id === id)
const clean = (raw) => {
  const p = raw?.pick
  return {
    mode: MODE_IDS.includes(raw?.mode) ? raw.mode : Object.hasOwn(OLD_MODES, raw?.mode) ? OLD_MODES[raw.mode] : 'auto',
    trigger: TRIGGER_IDS.includes(raw?.trigger?.id) && isValidKey(raw.trigger.day) ? { id: raw.trigger.id, day: raw.trigger.day } : null,
    read: raw?.read === true && isValidKey(raw.day) ? raw.day : isValidKey(raw?.read) ? raw.read : '', // antes: { day, skip, read: true }
    pick: p && typeof p.key === 'string' && known.has(p.id) ? { key: p.key, id: p.id, why: Object.hasOwn(WHY, p.why) ? p.why : '' } : null,
    seen: Array.isArray(raw?.seen) ? [...new Set(raw.seen.filter((id) => known.has(id)))].slice(0, recentOf()) : [],
  }
}
export function readDaily(store = globalThis.localStorage) {
  if (held.state) return held.state
  try { return clean(JSON.parse(store.getItem(DAILY_KEY))) } catch { return clean(null) }
}
export function saveDaily(state, store = globalThis.localStorage) {
  try { store.setItem(DAILY_KEY, JSON.stringify(state)); held.state = null } catch { held.state = state }
}
export const triggerToday = (state, day) => (state.trigger?.day === day ? state.trigger.id : '')

// ctx: { day, slot, signals: () => [ids], verses?: false para no mostrar versículos }. Las señales solo se calculan cuando toca elegir.
const keyOf = (state, { day, slot }) => [day, slot, state.mode, triggerToday(state, day)].filter(Boolean).join('|')
export function nextDaily(state, { day, slot, signals, verses }) {
  const pick = pickWisdom({ day, slot, mode: state.mode, trigger: triggerToday(state, day), signals: signals(), seen: state.seen }, verses === false ? NO_VERSES : WISDOM)
  return { ...state, trigger: triggerToday(state, day) ? state.trigger : null, pick: { key: keyOf(state, { day, slot }), ...pick }, seen: [pick.id, ...state.seen.filter((id) => id !== pick.id)].slice(0, recentOf()) }
}
export const openDaily = (state, ctx) => (state.pick?.key === keyOf(state, ctx) && !(ctx.verses === false && entryOf(state.pick.id).verse) ? state : nextDaily(state, ctx))

// Lo que se pinta. Solo una cita comprobada lleva comillas; el autor o la fuente va siempre con guion delante; en un versículo, su referencia exacta.
export function cardOf(entry, lang) {
  const x = entry[lang] || entry.es
  const quoted = entry.kind === 'quote' ? (lang === 'en' ? `“${x.text}”` : `«${x.text}»`) : x.text
  return { text: quoted, source: `— ${x.by}`, ref: x.ref, act: x.act || '' }
}
