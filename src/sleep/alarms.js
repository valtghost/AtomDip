// Alarmas (lógica pura): cuándo toca cada una, qué suena ahora y qué se perdió.
//
// UNA WEB NO PUEDE GARANTIZAR UNA ALARMA. Con la app cerrada no se ejecuta nada; con la pestaña oculta el navegador frena los temporizadores
// (Chrome, hasta uno por minuto) o congela la página, y con el teléfono bloqueado suele pararla. Lo dice LIMIT, siempre a la vista. Dentro de
// eso: se decide por reloj y no por cuenta atrás, y al volver se avisa de lo que se perdió en vez de callarlo.
//
// Lo que está en curso es de este navegador (RUN_KEY), compartido entre pestañas:
//   { checked: ms, done: { clave: ms }, rings: { clave: { id, kind, habitId?, label, time, at, tone, snooze, n, status, since, next, by } } }
//     checked  hasta cuándo se miró el reloj     clave  alarma|fecha|hora: la misma no suena dos veces, ni al cambiar de zona ni si el reloj retrocede
//     status   'ringing' | 'snoozed' (vuelve en next) | 'missed'     n  veces pospuesta     by  pestaña que la hace sonar
import { timeOf } from '../lib/times.js'
import { isQuit } from '../lib/quit.js'
import { m, tr } from '../lib/i18n.js'
import { instantOf, shiftKey, wallOf, weekdayOf } from './zone.js'

export const RUN_KEY = 'atomdip:alarm-run:v1'
export const GRACE = 2 * 60000 // más tarde que esto ya no suena: se avisa como perdida
export const RING_MAX = 5 * 60000 // sin respuesta, calla
export const LOOK_BACK = 12 * 3600000 // una alarma de hace más no interesa
export const MAX_SNOOZES = 3
const KEEP = 3 * 86400000
const TICK = 60000 // se mira el reloj cada minuto como mucho: así importa poco que el equipo se suspenda o cambie la hora

export const LIMIT = m('No sustituye al despertador de tu teléfono. Solo suena con AtomDip abierta y a la vista: cerrada, en segundo plano o con el teléfono bloqueado, puede no sonar. Para algo importante, pon también la del teléfono.')

// Las alarmas encendidas con su hora, días y nombre. Las de un hábito siguen lo que diga el hábito: sin hora, o eliminado, no hay alarma.
export function activeAlarms(alarms, habits) {
  const out = []
  for (const a of alarms) {
    if (!a.on) continue
    const base = { id: a.id, kind: a.kind, tone: a.tone, snooze: a.snooze, since: a.at }
    if (a.kind !== 'habit') { out.push({ ...base, label: a.label, time: a.time, ...(a.date ? { date: a.date } : { days: a.days }) }); continue }
    const h = habits.find((x) => x.id === a.habitId)
    const time = h && !isQuit(h) ? timeOf(h) : ''
    if (time) out.push({ ...base, habitId: h.id, label: h.name, time, ...(h.freq.type === 'once' ? { date: h.freq.date } : { days: h.freq.type === 'daily' ? [0, 1, 2, 3, 4, 5, 6] : h.freq.days }) })
  }
  return out
}

export const ringKey = (a, key) => `${a.id}|${key}|${a.time}`
const falls = (a, key) => (a.date ? key === a.date : a.days.includes(weekdayOf(key)))

// La próxima vez que toca después de `now`. -> { at, key } o null
export function nextRing(a, now, zone, done = {}) {
  const today = wallOf(now, zone).key
  const keys = a.date ? [a.date] : Array.from({ length: 15 }, (_, i) => shiftKey(today, i))
  for (const key of keys) {
    if (!falls(a, key) || done[ringKey(a, key)]) continue
    const at = instantOf(key, a.time, zone)
    if (at > now) return { at, key }
  }
  return null
}
// La última vez que tocó, hasta `now`.
export function lastRing(a, now, zone) {
  const today = wallOf(now, zone).key
  const keys = a.date ? [a.date] : Array.from({ length: 3 }, (_, i) => shiftKey(today, -i))
  for (const key of keys) {
    const at = falls(a, key) ? instantOf(key, a.time, zone) : Infinity
    if (at <= now) return { at, key }
  }
  return null
}
// Para una alarma de una sola vez: hoy si esa hora aún no pasó; si no, mañana.
export function onceDate(time, now, zone) {
  const { key } = wallOf(now, zone)
  return instantOf(key, time, zone) > now ? key : shiftKey(key, 1)
}

const count = (n) => (Number.isFinite(n) && n > 0 ? n : 0)
export function cleanRun(raw) {
  const out = { checked: count(raw?.checked), done: {}, rings: {} }
  for (const [k, t] of Object.entries(raw?.done || {})) if (count(t)) out.done[k] = t
  for (const [k, r] of Object.entries(raw?.rings || {})) {
    if (!r || typeof r.id !== 'string' || !['ringing', 'snoozed', 'missed'].includes(r.status) || !count(r.at)) continue
    out.rings[k] = { id: r.id, kind: r.kind, ...(r.habitId ? { habitId: String(r.habitId) } : {}), label: String(r.label || ''), time: String(r.time || ''), at: r.at, tone: r.tone, snooze: count(r.snooze), n: count(r.n), status: r.status, since: count(r.since), next: count(r.next), by: String(r.by || '') }
  }
  return out
}

// Pone al día lo que está en curso. list: activeAlarms(...). -> { run, started: [claves que empiezan a sonar], changed }
export function settle(run, list, now, zone, by = '') {
  const first = !run.checked
  const from = first || run.checked > now + TICK ? now : run.checked // primera vez, o el reloj estaba adelantado
  const done = Object.fromEntries(Object.entries(run.done).filter(([, t]) => Math.abs(now - t) < KEEP))
  const rings = {}
  const started = []
  let changed = first || Object.keys(done).length !== Object.keys(run.done).length
  const alive = new Set(list.map((a) => a.id))
  const go = (k, r) => { rings[k] = { ...r, status: 'ringing', since: now, next: 0, by }; started.push(k); changed = true }
  const lose = (k, r) => { rings[k] = { ...r, status: 'missed', next: 0, by: '' }; changed = true }
  for (const [k, r] of Object.entries(run.rings)) {
    if (r.status === 'missed' ? now - r.at > 2 * LOOK_BACK : !alive.has(r.id)) { changed = true; continue } // vieja, o la alarma se apagó o se borró
    if (r.status === 'snoozed' && r.next <= now) { if (now - r.next <= GRACE) go(k, r); else lose(k, r) } else if (r.status === 'ringing' && now - r.since >= RING_MAX) lose(k, r)
    else rings[k] = r
  }
  for (const a of list) {
    const last = lastRing(a, now, zone)
    if (!last || last.at <= Math.max(from, a.since)) continue // ya se miró, o se creó o cambió después de esa hora
    const k = ringKey(a, last.key)
    if (done[k]) continue
    done[k] = now
    changed = true
    const r = { id: a.id, kind: a.kind, ...(a.habitId ? { habitId: a.habitId } : {}), label: a.label, time: a.time, at: last.at, tone: a.tone, snooze: a.snooze, n: 0, since: now, next: 0, by: '' }
    if (now - last.at <= GRACE) go(k, r)
    else if (now - last.at <= LOOK_BACK) lose(k, r)
  }
  return { run: { checked: now, done, rings }, started, changed }
}

// Cuándo hay que volver a mirar, sin pasar de un minuto. Infinity: no hay nada que esperar.
export function nextCheck(run, list, now, zone) {
  const at = [...list.map((a) => nextRing(a, now, zone, run.done)?.at), ...Object.values(run.rings).map((r) => (r.status === 'snoozed' ? r.next : r.status === 'ringing' ? r.since + RING_MAX : null))].filter(Boolean)
  return at.length ? Math.min(...at, now + TICK) : Infinity
}

export const canSnooze = (r) => r.snooze > 0 && r.n < MAX_SNOOZES
const change = (run, k, fn) => { const r = run.rings[k]; if (!r) return run; const { [k]: _r, ...rest } = run.rings; const next = fn(r); return { ...run, rings: next ? { ...rest, [k]: next } : rest } }
export const snoozeRing = (run, k, now) => change(run, k, (r) => (r.status === 'ringing' && canSnooze(r) ? { ...r, status: 'snoozed', n: r.n + 1, next: now + r.snooze * 60000, by: '' } : r))
export const stopRing = (run, k) => change(run, k, () => null)

export const ringsOf = (run, status) => Object.entries(run.rings).filter(([, r]) => r.status === status).map(([key, r]) => ({ key, ...r })).sort((a, b) => a.at - b.at || (a.key < b.key ? -1 : 1))
export const labelOf = (a) => a.label || (a.kind === 'wake' ? tr('Despertar') : tr('Recordatorio'))
