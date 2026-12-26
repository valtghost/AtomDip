// Perfil guardado (lógica pura): la foto y lo YA GANADO. El nivel y las insignias se calculan del historial (progress.js); aquí queda
// una copia para que eliminar hábitos, borrar un año, importar un respaldo o cambiar de dispositivo no quite nada.
//
//   { badges: { id: 'YYYY-MM-DD' }                    cuándo se ganó cada insignia
//     xp: { 'YYYY-MM': { d?, c? } }                   XP consolidada: d, la de los días ya terminados de ese mes; c, la de sus cierres
//     goals: { idDeMeta: 'YYYY-MM-DD' }               metas a tiempo que ya dieron su XP
//     focus: [ 'YYYY-MM-DD']                          días con un temporizador terminado (los últimos MAX_TIMER_DAYS)
//     photo?: { data, at }                            data '' = se quitó
//     name?: { text, at }                             cómo quiere que lo llamen; text '' = se quitó
//     region?: { country, zone, at }                país ('PE' o '') y zona horaria IANA ('' = la del dispositivo). Privado: nunca en el perfil público
//     reset?: { n, day, at, notes, kept } }           marca de corte de «Empezar de 0» (epoch.js)
//
// SIN DOBLE CONTEO. Nada se suma al guardar: cada mes se queda con el MAYOR valor entre lo guardado y lo recalculado, cada insignia y
// cada meta con su fecha más antigua, y los días son un conjunto. Unir dos dispositivos es la misma operación, así que repetirla, o
// hacerla en otro orden, da lo mismo. Entre dos épocas distintas manda la mayor: de la otra solo quedan insignias (sin XP), foto, nombre y región.
import { isValidKey } from './dates.js'
import { BADGE_IDS } from './badges.js'
import { epochOf, mergeReset, validateReset } from './epoch.js'
import { fixedOf } from './goals.js'
import { GOALS_PER_MONTH, MAX_CLOSING_XP, MAX_DAY_XP } from './level.js'
import { isMonth } from './periods.js'
import { redactKeys } from './dipas/providers/config.js'
import { isZoneName } from '../sleep/zone.js'
import { tr } from './i18n.js'

export const MAX_TIMER_DAYS = 60
const MAX_MONTHS = 1200
const MONTH_CAP = { d: 31 * MAX_DAY_XP, c: MAX_CLOSING_XP }

export const defaultProfile = () => ({ badges: {}, xp: {}, goals: {}, focus: [] })

// ---------- Foto ----------

export const MAX_PHOTO_CHARS = 60_000 // del data URL entero: unos 45 KB de imagen
// Solo un WebP o JPEG en base64, comprobado por sus primeros bytes. Nunca una dirección, un SVG ni otro tipo.
export function isPhoto(s) {
  if (typeof s !== 'string' || s.length > MAX_PHOTO_CHARS) return false
  const m = /^data:image\/(webp|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/.exec(s)
  if (!m || m[2].length < 32 || m[2].length % 4) return false
  const head = atob(m[2].slice(0, 16))
  return m[1] === 'jpeg' ? head.startsWith('\xff\xd8\xff') : head.startsWith('RIFF') && head.slice(8, 12) === 'WEBP'
}

// ---------- Nombre ----------

export const MAX_ALIAS = 40
// Una línea, sin caracteres de control ni invisibles (los que cambian el sentido del texto incluidos) y con tope. Una clave de IA pegada
// aquí por error no se guarda.
export function cleanName(raw) {
  if (typeof raw !== 'string') return ''
  const s = raw.slice(0, 400).normalize('NFC').replace(/\s+/g, ' ').replace(/[\p{C}\u2028\u2029]/gu, '').trim()
  return redactKeys(s) === s ? [...s].slice(0, MAX_ALIAS).join('').trim() : ''
}

// ---------- Región ----------

const cleanRegion = (r) => ({ country: /^[A-Z]{2}$/.test(r?.country) ? r.country : '', zone: isZoneName(r?.zone) ? r.zone : '' })

// ---------- Validación ----------

const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {})
const cap = (n, max) => (Number.isSafeInteger(n) && n > 0 ? Math.min(n, max) : 0)

// Solo cuentan las primeras GOALS_PER_MONTH de cada mes: las demás no se guardan.
function firstGoals(map) {
  const per = {}
  return Object.fromEntries(Object.entries(map).sort(([a, x], [b, y]) => (x + a < y + b ? -1 : 1)).filter(([, on]) => (per[on.slice(0, 7)] = (per[on.slice(0, 7)] || 0) + 1) <= GOALS_PER_MONTH))
}

// Lanza Error si no es un objeto; lo que no valga se descarta. undefined: sin datos.
export function validateProfile(raw) {
  if (raw === undefined || raw === null) return defaultProfile()
  if (typeof raw !== 'object' || Array.isArray(raw)) throw new Error(tr('El perfil no tiene un formato válido.'))
  const [badges, xp, goals] = [obj(raw.badges), obj(raw.xp), obj(raw.goals)]
  const months = Object.keys(xp).filter(isMonth).sort().slice(-MAX_MONTHS).map((m) => {
    const [d, c] = [cap(xp[m]?.d, MONTH_CAP.d), cap(xp[m]?.c, MONTH_CAP.c)]
    return [m, { ...(d ? { d } : {}), ...(c ? { c } : {}) }]
  }).filter(([, x]) => x.d || x.c)
  const at = cap(raw.photo?.at, Number.MAX_SAFE_INTEGER)
  const reset = validateReset(raw.reset)
  const nameAt = cap(raw.name?.at, Number.MAX_SAFE_INTEGER)
  const regionAt = cap(raw.region?.at, Number.MAX_SAFE_INTEGER)
  return {
    badges: Object.fromEntries(BADGE_IDS.filter((id) => Object.hasOwn(badges, id) && isValidKey(badges[id])).map((id) => [id, badges[id]])),
    xp: Object.fromEntries(months),
    goals: firstGoals(Object.fromEntries(Object.entries(goals).filter(([id, on]) => isValidKey(on) && fixedOf(id)))),
    focus: [...new Set((Array.isArray(raw.focus) ? raw.focus : []).filter(isValidKey))].sort().slice(-MAX_TIMER_DAYS),
    ...(at ? { photo: { data: isPhoto(raw.photo.data) ? raw.photo.data : '', at } } : {}),
    ...(nameAt ? { name: { text: cleanName(raw.name.text), at: nameAt } } : {}),
    ...(regionAt ? { region: { ...cleanRegion(raw.region), at: regionAt } } : {}),
    ...(reset ? { reset } : {}),
  }
}

// ---------- Unión ----------

const joinMaps = (a, b, pick) => Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map((k) => [k, k in a && k in b ? pick(a[k], b[k]) : a[k] ?? b[k]]))
const earliest = (x, y) => (x < y ? x : y)

const latest = (p, q, k) => (!p || !q ? p || q : p.at !== q.at ? (p.at > q.at ? p : q) : p[k] > q[k] ? p : q)
// Dos perfiles, sin preguntar y en cualquier orden. La foto, el nombre y la región: el último cambio, quitarlos incluido.
export function mergeProfile(a, b) {
  const [photo, name, region] = [latest(a.photo, b.photo, 'data'), latest(a.name, b.name, 'text'), latest(a.region, b.region, 'zone')]
  let reset = mergeReset(a.reset, b.reset)
  if (epochOf(a) !== epochOf(b)) {
    const old = epochOf(a) < epochOf(b) ? a : b
    reset = { ...reset, kept: [...reset.kept, ...Object.keys(old.badges)] }
    const bare = { ...old, xp: {}, goals: {}, focus: [] }
    if (old === a) a = bare; else b = bare
  }
  return validateProfile({
    badges: joinMaps(a.badges, b.badges, earliest), goals: joinMaps(a.goals, b.goals, earliest),
    xp: joinMaps(a.xp, b.xp, (x, y) => ({ d: Math.max(x.d || 0, y.d || 0), c: Math.max(x.c || 0, y.c || 0) })),
    focus: [...a.focus, ...b.focus], ...(photo ? { photo } : {}), ...(name ? { name } : {}), ...(region ? { region } : {}), ...(reset ? { reset } : {}),
  })
}

// Traer un perfil a propósito (respaldo, copia, datos de este navegador a una cuenta): nunca cambia la época de aquí. Si el que llega es de una
// época mayor, sus insignias conservadas siguen sin dar XP, salvo las que aquí ya la daban.
export function importProfile(now, incoming) {
  const n = epochOf(now)
  if (epochOf(incoming) <= n) return mergeProfile(now, incoming)
  const fresh = !Object.keys(now.xp).length && !Object.keys(now.badges).length
  const kept = incoming.reset.kept.filter((id) => !now.badges[id] || now.reset?.kept.includes(id))
  return mergeProfile(now, { ...incoming, reset: { n, day: now.reset?.day || (fresh ? incoming.reset.day : ''), at: now.reset?.at || 0, notes: now.reset?.notes || 0, kept } })
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
// Lo guardado más lo que se acaba de calcular ({ badges, xp, goals }). El mismo objeto si no hay nada nuevo.
export function consolidate(profile, earned) {
  const next = mergeProfile(profile, { ...defaultProfile(), ...earned, ...(profile.reset ? { reset: profile.reset } : {}) })
  return same(next, validateProfile(profile)) ? profile : next
}

// ---------- Cambios ----------

export function setPhoto(profile, data, now = Date.now()) {
  if (data && !isPhoto(data)) throw new Error(tr('Esa foto no se puede usar.'))
  return validateProfile({ ...profile, photo: { data, at: Math.max(now, (profile.photo?.at || 0) + 1) } })
}
export const nameOf = (profile) => profile.name?.text || ''
export function setName(profile, raw, now = Date.now()) {
  const text = cleanName(raw)
  if (!text && String(raw || '').trim()) throw new Error(tr('Ese nombre no se puede usar.'))
  return text === nameOf(profile) ? profile : validateProfile({ ...profile, name: { text, at: Math.max(now, (profile.name?.at || 0) + 1) } })
}
// Cambiarla solo mueve la hora de las alarmas y cómo se ven las horas de sueño: nunca qué día es hoy (sleep/zone.js).
export function setRegion(profile, { country = '', zone = '' }, now = Date.now()) {
  const next = cleanRegion({ country, zone })
  if (next.country !== country || next.zone !== zone) throw new Error(tr('Esa región no se puede usar.'))
  return profile.region && next.country === profile.region.country && next.zone === profile.region.zone ? profile : validateProfile({ ...profile, region: { ...next, at: Math.max(now, (profile.region?.at || 0) + 1) } })
}
export const addTimerDays = (profile, days) => (days.every((d) => profile.focus.includes(d)) ? profile : validateProfile({ ...profile, focus: [...profile.focus, ...days] }))
