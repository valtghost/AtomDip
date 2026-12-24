// Temporizadores (lógica pura). La duración vive en el hábito (`timer`, en segundos) y entra en los
// respaldos. La cuenta en curso es de este navegador ('atomdip:timers:v1') y se basa en la hora de fin,
// no en contar segundos: sobrevive a cambiar de pestaña, recargar o suspender el equipo.
//
// runs: { [habitId]: run }   run.day: día del hábito para el que se inició
//   { status: 'running', duration, day, endsAt }        endsAt y endedAt en ms
//   { status: 'paused',  duration, day, left }          left: ms que faltan
//   { status: 'done',    duration, day, endedAt, late, ack }   late: venció sin que la app pudiera avisar
import { isValidKey, toKey } from './dates.js'
import { tr } from './i18n.js'

export const TIMERS_KEY = 'atomdip:timers:v1'
export const MAX_TIMER = 24 * 3600 - 1 // 23 h 59 min 59 s
export const LATE_MS = 75_000 // más tarde que esto (equipo suspendido) ya no suena

export const isDuration = (s) => Number.isInteger(s) && s >= 1 && s <= MAX_TIMER
export const splitTime = (s) => ({ h: Math.floor(s / 3600), m: Math.floor((s % 3600) / 60), s: s % 60 })
const pad = (n) => String(n).padStart(2, '0')

// 5400 -> «1:30:00» · 90 -> «1:30»
export function fmtClock(total) {
  const { h, m, s } = splitTime(total)
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`
}
// 5400 -> «1 h 30 min» · 90 -> «1 min 30 s»
export function fmtDuration(total) {
  const { h, m, s } = splitTime(total)
  return [h && `${h} h`, m && tr('{m} min', { m }), s && `${s} s`].filter(Boolean).join(' ') || '0 s'
}

export const leftMs = (run, now) => (run.status === 'running' ? Math.min(run.duration * 1000, Math.max(0, run.endsAt - now)) : run.status === 'paused' ? run.left : 0)

// Inicia, o reanuda si estaba en pausa con la misma duración.
export function startRun(run, duration, day, now) {
  const paused = run?.status === 'paused' && run.duration === duration
  return { status: 'running', duration, day: paused ? run.day : day, endsAt: now + (paused ? run.left : duration * 1000) }
}
export function pauseRun(run, now) {
  const left = run?.status === 'running' ? run.endsAt - now : 0
  return left > 0 ? { status: 'paused', duration: run.duration, day: run.day, left } : run
}

// Termina las cuentas vencidas. exists(id): ¿sigue el hábito con temporizador? closed: primera lectura al
// abrir la app (lo vencido no suena y lo de otros días se descarta).
// ended: las que llegaron a cero desde la última vez, también con la app cerrada: [{ duration, day del fin }]. Pausar, descartar o
// apagar el temporizador nunca pasa por aquí.
// -> { runs, fired: [ids que terminan ahora], changed, ended }
export function settle(runs, exists, now, { closed = false } = {}) {
  const today = toKey(new Date(now))
  const out = {}
  const fired = []
  const over = []
  let changed = false
  for (const [id, run] of Object.entries(runs)) {
    const ended = run.status === 'running' && run.endsAt <= now ? run.endsAt : run.status === 'done' ? run.endedAt : 0
    if (run.status === 'running' && ended && exists(id)) over.push({ duration: run.duration, day: toKey(new Date(ended)) })
    const old = ended ? toKey(new Date(ended)) !== today && (closed || run.ack) : run.status === 'paused' && run.day !== today
    if (old || (run.status === 'running' && ended && !exists(id))) { changed = true; continue }
    if (run.status !== 'running' || !ended) { out[id] = run; continue }
    changed = true
    const late = closed || now - ended > LATE_MS
    out[id] = { status: 'done', duration: run.duration, day: run.day, endedAt: ended, late, ack: false }
    if (!late) fired.push(id)
  }
  return { runs: out, fired, changed, ended: over }
}

export const nextEnd = (runs) => Object.values(runs).reduce((min, r) => (r.status === 'running' ? Math.min(min, r.endsAt) : min), Infinity)

// Lo guardado puede estar dañado: se descarta lo que no valga.
export function sanitizeRuns(data) {
  const out = {}
  if (!data || typeof data !== 'object' || Array.isArray(data)) return out
  for (const [id, r] of Object.entries(data)) {
    if (!r || !isDuration(r.duration) || !isValidKey(r.day)) continue
    const base = { status: r.status, duration: r.duration, day: r.day }
    if (r.status === 'running' && Number.isFinite(r.endsAt)) out[id] = { ...base, endsAt: r.endsAt }
    else if (r.status === 'paused' && r.left > 0 && r.left <= r.duration * 1000) out[id] = { ...base, left: r.left }
    else if (r.status === 'done' && Number.isFinite(r.endedAt)) out[id] = { ...base, endedAt: r.endedAt, late: r.late === true, ack: r.ack === true }
  }
  return out
}
