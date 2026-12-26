import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toKey } from './dates.js'
import { audioReady, idleAudio, playAlarm, stopAlarm, unlockAudio } from './alarm.js'
import { nextEnd, pauseRun, sanitizeRuns, settle, startRun, TIMERS_KEY } from './timers.js'

// Despertador: los navegadores frenan los setTimeout de las pestañas ocultas (hasta 1 min); los de un
// worker no. Se usan los dos: `cb` puede llegar repetido.
export function createWaker(cb) {
  let worker = null
  let timer = 0
  try {
    const src = 'let t;onmessage=(e)=>{clearTimeout(t);if(e.data!==null)t=setTimeout(()=>postMessage(0),e.data)}'
    const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }))
    worker = new Worker(url)
    URL.revokeObjectURL(url)
    worker.onmessage = cb
  } catch {}
  return {
    at(ms) {
      clearTimeout(timer)
      const wait = ms === Infinity ? null : Math.max(0, ms - Date.now()) + 20
      if (wait !== null) timer = setTimeout(cb, wait)
      worker?.postMessage(wait)
    },
    close() { clearTimeout(timer); worker?.terminate() },
  }
}

// Cuentas en curso, compartidas entre pestañas por localStorage. Cada cambio parte de lo guardado, y al
// vencer una sola pestaña la da por terminada (y suena); las demás lo ven por el evento `storage`.
// onEnded([{ duration, day }]): cuentas que llegaron a cero (para la insignia del perfil).
export function useTimers(habits, onEnded) {
  const endedRef = useRef(onEnded)
  endedRef.current = onEnded
  const habitsRef = useRef(habits)
  habitsRef.current = habits
  const memory = useRef({}) // si no hay localStorage, solo en esta pestaña
  const waker = useRef(null)
  const [muted, setMuted] = useState(false) // terminó pero el navegador no dejó sonar

  const read = useCallback(() => {
    try { return sanitizeRuns(JSON.parse(localStorage.getItem(TIMERS_KEY) || '{}')) } catch { return memory.current }
  }, [])
  const write = useCallback((runs) => {
    memory.current = runs
    try { localStorage.setItem(TIMERS_KEY, JSON.stringify(runs)) } catch {}
    return runs
  }, [])
  const [runs, setRuns] = useState(read)
  const update = useCallback((fn) => setRuns(write(fn(read()))), [read, write])

  const check = useCallback(async (closed = false) => {
    if (nextEnd(read()) > Date.now() && !closed) return
    const claim = () => {
      const r = settle(read(), (id) => habitsRef.current.some((h) => h.id === id && h.timer), Date.now(), { closed })
      if (r.changed) write(r.runs)
      return r
    }
    // Con varias pestañas abiertas, tiene preferencia la que puede sonar.
    if (!closed && !audioReady()) await new Promise((r) => setTimeout(r, 400))
    const r = navigator.locks ? await navigator.locks.request(TIMERS_KEY, claim) : claim()
    setRuns(r.runs)
    if (r.ended.length) endedRef.current?.(r.ended)
    if (r.fired.length) setMuted(!(await playAlarm()))
  }, [read, write])

  useEffect(() => {
    waker.current = createWaker(() => check())
    check(true)
    const onStorage = (e) => { if (e.key === TIMERS_KEY || e.key === null) setRuns(read()) }
    const onBack = () => { if (document.visibilityState === 'visible') check() }
    window.addEventListener('storage', onStorage)
    window.addEventListener('focus', onBack)
    document.addEventListener('visibilitychange', onBack)
    return () => {
      waker.current.close()
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('focus', onBack)
      document.removeEventListener('visibilitychange', onBack)
    }
  }, [check, read])

  const end = nextEnd(runs)
  useEffect(() => { waker.current?.at(end) }, [end])

  // Tras recargar, el audio sigue bloqueado hasta el primer toque: se aprovecha cualquiera.
  const running = end !== Infinity
  useEffect(() => {
    if (!running) { idleAudio(); return }
    const unlock = () => { if (!audioReady()) unlockAudio() }
    window.addEventListener('pointerdown', unlock, true)
    window.addEventListener('keydown', unlock, true)
    return () => {
      window.removeEventListener('pointerdown', unlock, true)
      window.removeEventListener('keydown', unlock, true)
    }
  }, [running])

  // Terminadas sin cerrar. Al cerrarlas (en cualquier pestaña) la alarma calla.
  const alerts = useMemo(() => Object.entries(runs).filter(([, r]) => r.status === 'done' && !r.ack).map(([id, run]) => ({ run, habit: habits.find((h) => h.id === id) })).filter((a) => a.habit), [runs, habits])
  const ringing = alerts.some((a) => !a.run.late)
  useEffect(() => { if (!ringing) stopAlarm() }, [ringing])

  // start y resume se llaman siempre desde un toque del usuario (desbloquean el audio).
  const start = useCallback((id, seconds, day = toKey(new Date())) => {
    unlockAudio()
    update((r) => ({ ...r, [id]: startRun(r[id], seconds, day, Date.now()) }))
  }, [update])
  const pause = useCallback((id) => update((r) => (r[id] ? { ...r, [id]: pauseRun(r[id], Date.now()) } : r)), [update])
  const clear = useCallback((ids) => update((r) => Object.fromEntries(Object.entries(r).filter(([id]) => !ids.includes(id)))), [update])
  const clearAll = useCallback(() => update(() => ({})), [update])
  const ack = useCallback((id) => update((r) => (r[id]?.status === 'done' ? { ...r, [id]: { ...r[id], ack: true } } : r)), [update])

  return { runs, alerts, muted, start, pause, clear, clearAll, ack }
}
