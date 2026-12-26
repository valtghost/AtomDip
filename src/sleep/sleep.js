// Sueño y alarmas (lógica pura): qué se guarda, qué se puede cambiar y cómo se unen dos dispositivos. Contrato: docs/contratos.md, sección 26.
//
//   { goal: null | { hours, at },
//     bed: null | { start: ms (0 = nada en curso), at },
//     alarms: [ { id, kind: 'wake' | 'reminder', label, time: 'HH:MM', days: [0-6] | date: 'YYYY-MM-DD', tone, snooze, on, at }
//             | { id: 'habit.<id>', kind: 'habit', habitId, tone, snooze, on, at } ],      la hora, los días y el nombre son los del hábito
//     nights: { 'YYYY-MM-DD': { sleepStart: ms, wakeTime: ms, durationHours, goal, zone, broken?, at } } }
//
// SOLO HOY. Cada noche se guarda en el día en que se despertó, uno por día, y solo mientras ese día sea hoy según el dispositivo (dates.js).
// La zona se guarda con la noche para enseñar sus horas como fueron; el día no depende de ella, así que cambiarla no mueve ni repite nada.
//
// PRIVADO. Nunca va al perfil público, a Socios ni a la IA. No da XP, insignias ni racha: dormir no es una nota que perseguir.
import { isValidKey, toKey } from '../lib/dates.js'
import { uid } from '../lib/habits.js'
import { padTime } from '../lib/times.js'
import { mergeById, stampsOf } from '../lib/merge.js'
import { m, opts, tr } from '../lib/i18n.js'
import { deviceZone, isZoneName, lastAt } from './zone.js'

const HOUR = 3600000
const DEFAULT_GOAL = 8
export const GOAL_LIMITS = [4, 12]
export const NIGHT_LIMITS = [0.5, 18] // horas: fuera de esto casi seguro es una hora mal escrita
export const MAX_ALARMS = 30
const HARD_ALARMS = 200 // al unir dispositivos no se pierde nada
const STAMP_DAYS = 14
export const SNOOZES = [0, 5, 10, 15] // minutos; 0 = sin posponer
export const TONES = opts([['bells', m('Campanas')], ['dawn', m('Amanecer')], ['pulse', m('Pulso')], ['beep', m('Digital')]])
export const KINDS = opts([['wake', m('Despertar')], ['reminder', m('Recordatorio')]])
export const habitAlarmId = (id) => `habit.${id}`

export const defaultSleep = () => ({ goal: null, bed: null, alarms: [], nights: {} })
// Sin objetivo propio, el centro del rango habitual de su edad (insight.js).
export const goalOf = (sleep, [min, max] = [7, 9]) => sleep.goal?.hours || Math.floor((min + max) / 2)

// ---------- Validar ----------

const obj = (x) => x && typeof x === 'object' && !Array.isArray(x)
const time = (n) => (Number.isSafeInteger(n) && n > 0 ? n : 0)
const inside = (n, [min, max]) => typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max
const quarter = (n) => Math.round(n * 4) / 4
const line = (s) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, 40).trim() : '')
export const hoursOf = (start, end) => Math.round(((end - start) / HOUR) * 100) / 100

function cleanAlarm(a) {
  if (!obj(a) || typeof a.id !== 'string' || !a.id || a.id.length > 140) return null
  const base = { tone: TONES.some(([t]) => t === a.tone) ? a.tone : 'bells', snooze: SNOOZES.includes(a.snooze) ? a.snooze : 10, on: a.on !== false, at: time(a.at) }
  if (a.kind === 'habit') return typeof a.habitId === 'string' && a.id === habitAlarmId(a.habitId) ? { id: a.id, kind: 'habit', habitId: a.habitId, ...base } : null
  const clock = padTime(a.time)
  if (!clock || (a.kind !== 'wake' && a.kind !== 'reminder') || a.id.startsWith('habit.')) return null
  const days = [...new Set((Array.isArray(a.days) ? a.days : []).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort()
  if (!days.length && !isValidKey(a.date)) return null
  return { id: a.id, kind: a.kind, label: line(a.label), time: clock, ...(days.length ? { days } : { date: a.date }), ...base }
}
function cleanNight(key, n) {
  const [start, end] = [time(n?.sleepStart), time(n?.wakeTime)]
  const durationHours = hoursOf(start, end)
  if (!start || !end || !inside(durationHours, NIGHT_LIMITS)) return null
  // La fecha es la del dispositivo ese día: en cualquier zona cae a menos de un día y medio del mediodía UTC.
  if (Math.abs(end - Date.parse(`${key}T12:00:00Z`)) > 36 * HOUR) return null
  return { sleepStart: start, wakeTime: end, durationHours, goal: inside(n.goal, GOAL_LIMITS) ? quarter(n.goal) : DEFAULT_GOAL, zone: isZoneName(n.zone) ? n.zone : 'UTC', ...(n.broken === true ? { broken: true } : {}), at: time(n.at) }
}

// Descarta lo que no sirve. Lanza Error si la forma no es la esperada.
export function validateSleep(raw) {
  if (raw === undefined || raw === null) return defaultSleep()
  if (!obj(raw) || (raw.nights != null && !obj(raw.nights)) || (raw.alarms != null && !Array.isArray(raw.alarms))) throw new Error(tr('El sueño no tiene un formato válido.'))
  const alarms = new Map()
  for (const x of raw.alarms || []) { const a = cleanAlarm(x); if (a && !alarms.has(a.id)) alarms.set(a.id, a) }
  const nights = {}
  for (const k of Object.keys(raw.nights || {}).filter(isValidKey).sort()) { const n = cleanNight(k, raw.nights[k]); if (n) nights[k] = n }
  return {
    goal: inside(raw.goal?.hours, GOAL_LIMITS) ? { hours: quarter(raw.goal.hours), at: time(raw.goal.at) } : null,
    bed: time(raw.bed?.at) ? { start: time(raw.bed.start), at: raw.bed.at } : null,
    alarms: [...alarms.values()].sort((a, b) => (a.id < b.id ? -1 : 1)).slice(0, HARD_ALARMS), nights,
  }
}

// ---------- Cambios (lanzan Error legible) ----------

const next = (now, prev = 0) => Math.max(now, prev + 1)

export function setGoal(sleep, hours, now = Date.now()) {
  if (!inside(hours, GOAL_LIMITS)) throw new Error(tr('El objetivo va de {min} a {max} horas.', { min: GOAL_LIMITS[0], max: GOAL_LIMITS[1] }))
  return { ...sleep, goal: { hours: quarter(hours), at: next(now, sleep.goal?.at) } }
}

// «Me voy a dormir»: solo apunta la hora. on = false lo cancela.
export const setBed = (sleep, on, now = Date.now()) => ({ ...sleep, bed: { start: on ? now : 0, at: next(now, sleep.bed?.at) } })
// La hora de acostarse apuntada, si aún puede ser la de esta noche.
export const bedOf = (sleep, now) => { const s = sleep.bed?.start || 0; return s && s <= now && now - s <= NIGHT_LIMITS[1] * HOUR ? s : 0 }

// De las horas escritas a instantes: el despertar es la última vez que el reloj marcó esa hora, y dormirse, la última antes de él.
export function readNight({ from, to }, now, zone) {
  const wakeTime = padTime(to) ? lastAt(padTime(to), now, zone) : null
  const sleepStart = wakeTime && padTime(from) ? lastAt(padTime(from), wakeTime - 1, zone) : null
  return { sleepStart, wakeTime }
}

// Anota o corrige la noche que terminó hoy. draft: { sleepStart, wakeTime (ms), broken? }
export function saveNight(sleep, key, draft, { today, range, zone = deviceZone(), now = Date.now() }) {
  if (key !== today) throw new Error(tr('Solo se registra el despertar de hoy: los días pasados son de solo lectura.'))
  const { sleepStart, wakeTime } = draft
  if (!time(sleepStart) || !time(wakeTime)) throw new Error(tr('Escribe a qué hora te dormiste y a qué hora despertaste.'))
  if (wakeTime > now) throw new Error(tr('Esa hora de despertar aún no llega.'))
  if (toKey(new Date(wakeTime)) !== today) throw new Error(tr('Ese despertar fue otro día, que ya cerró. Solo se registra el de hoy.'))
  const hours = hoursOf(sleepStart, wakeTime)
  if (!inside(hours, NIGHT_LIMITS)) throw new Error(tr('Revisa las horas: tienen que sumar entre 30 minutos y {max} horas de sueño.', { max: NIGHT_LIMITS[1] }))
  // El mismo sueño no puede contar en dos días (al viajar, la fecha del dispositivo salta).
  if (Object.entries(sleep.nights).some(([k, n]) => k !== key && sleepStart < n.wakeTime && wakeTime > n.sleepStart)) throw new Error(tr('Esas horas ya están en el registro de otro día.'))
  const old = sleep.nights[key]
  const night = cleanNight(key, { sleepStart, wakeTime, goal: goalOf(sleep, range), zone, broken: draft.broken, at: next(now, old?.at) })
  if (!night) throw new Error(tr('No se pudo guardar ese registro. Revisa la fecha de tu dispositivo.'))
  return { ...sleep, bed: sleep.bed?.start ? { start: 0, at: next(now, sleep.bed.at) } : sleep.bed, nights: { ...sleep.nights, [key]: night } }
}
export function removeNight(sleep, key, today) {
  if (key !== today) throw new Error(tr('Solo se registra el despertar de hoy: los días pasados son de solo lectura.'))
  const { [key]: _gone, ...nights } = sleep.nights
  return { ...sleep, nights }
}

// Con id la cambia; sin id la crea.
export function saveAlarm(sleep, draft, now = Date.now()) {
  if (!padTime(draft.time)) throw new Error(tr('Elige la hora de la alarma.'))
  const old = draft.id ? sleep.alarms.find((a) => a.id === draft.id) : null
  if (!old && sleep.alarms.length >= MAX_ALARMS) throw new Error(tr('Puedes tener hasta {max} alarmas.', { max: MAX_ALARMS }))
  const alarm = cleanAlarm({ ...draft, id: old?.id || uid(), at: next(now, old?.at) })
  if (!alarm) throw new Error(tr('Elige al menos un día o una fecha.'))
  return { ...sleep, alarms: [...sleep.alarms.filter((a) => a.id !== alarm.id), alarm] }
}
// patch: { on } y, si es de una sola vez, la fecha en la que tocará.
export const patchAlarm = (sleep, id, patch, now = Date.now()) => ({ ...sleep, alarms: sleep.alarms.map((a) => (a.id === id ? cleanAlarm({ ...a, ...patch, at: next(now, a.at) }) || a : a)) })
export const removeAlarm = (sleep, id) => ({ ...sleep, alarms: sleep.alarms.filter((a) => a.id !== id) })

export const habitAlarm = (sleep, habitId) => sleep.alarms.find((a) => a.habitId === habitId) || null
// Alarma a la hora del hábito, encendida o no. Apagarla conserva su tono.
export function linkHabit(sleep, habitId, on, now = Date.now()) {
  const old = habitAlarm(sleep, habitId)
  if (old) return old.on === on ? sleep : patchAlarm(sleep, old.id, { on }, now)
  return on ? { ...sleep, alarms: [...sleep.alarms, cleanAlarm({ id: habitAlarmId(habitId), kind: 'habit', habitId, at: now })] } : sleep
}
export const unlinkHabits = (sleep, ids) => (sleep.alarms.some((a) => ids.includes(a.habitId)) ? { ...sleep, alarms: sleep.alarms.filter((a) => !ids.includes(a.habitId)) } : sleep)

// ---------- «Empezar de 0» ----------

// Se borran los registros y las alarmas de los hábitos, que ya no existen. Las propias se quedan: que un despertador desaparezca sin querer
// es peor que tener que quitarlo a mano. El objetivo es un ajuste.
export const resetSleep = (sleep) => ({ ...defaultSleep(), goal: sleep.goal, alarms: sleep.alarms.filter((a) => a.kind !== 'habit') })
// Las noches que cuentan: desde el corte. Si hay anteriores (se importó un respaldo viejo), el propio día del corte tampoco.
export function nightsSince(nights, day) {
  if (!day) return nights
  const old = Object.keys(nights).some((k) => k < day)
  return old ? Object.fromEntries(Object.entries(nights).filter(([k]) => k > day)) : nights
}

// ---------- Unión ----------

const latest = (x, y) => (!x || !y ? x || y : x.at !== y.at ? (x.at > y.at ? x : y) : JSON.stringify(x) > JSON.stringify(y) ? x : y) // el mismo en los dos lados
const byId = (list) => Object.fromEntries(list.map((a) => [a.id, a]))
const stampOf = (x) => x.at
// Una noche solo se puede quitar en su propio día: bastan las últimas.
export const sleepStamps = (s) => ({ alarms: stampsOf(byId(s.alarms), stampOf), nights: stampsOf(Object.fromEntries(Object.entries(s.nights).slice(-STAMP_DAYS)), stampOf) })
export function mergeSleep(a, b, base) {
  const join = (x, y, was) => mergeById(x, y, was, stampOf, (p, q, id) => [[id, latest(p, q)]])
  return validateSleep({ goal: latest(a.goal, b.goal), bed: latest(a.bed, b.bed), alarms: Object.values(join(byId(a.alarms), byId(b.alarms), base?.alarms)), nights: join(a.nights, b.nights, base?.nights) })
}
