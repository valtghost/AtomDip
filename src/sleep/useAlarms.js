import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { audioReady, playAlarm, stopAlarm } from '../lib/alarm.js'
import { leaveAudio, openAudio, watchAudio } from '../audio/context.js'
import { createWaker } from '../lib/useTimers.js'
import { fmtTime, readFormat } from '../lib/times.js'
import { activeAlarms, cleanRun, labelOf, nextCheck, ringsOf, RUN_KEY, settle, snoozeRing, stopRing } from './alarms.js'
import { alarmPref, closeNotice, notify } from './alarmPref.js'

const TAB = Math.random().toString(36).slice(2, 10)
const shown = (run) => JSON.stringify([run.rings, Object.keys(run.done)])

// Alarmas en este navegador: mira el reloj, hace sonar la que toca en UNA pestaña y avisa de las perdidas. Lo que garantiza y lo que no: alarms.js.
// alarms: sleep.alarms · zone: la de la región · onWake(ring): se apagó el despertador · hold: modo mesita (mantiene el audio listo)
export function useAlarms({ alarms, habits, zone, onWake, hold = false }) {
  const pref = alarmPref.use()
  const list = useMemo(() => (pref.ring ? activeAlarms(alarms, habits) : []), [alarms, habits, pref.ring])
  const memory = useRef(cleanRun(null)) // si no hay localStorage, solo en esta pestaña
  const now = useRef({ list, zone })
  const waker = useRef(null)
  const wakeRef = useRef(onWake)
  wakeRef.current = onWake
  const [muted, setMuted] = useState(false) // le toca sonar aquí y el navegador no deja

  const read = useCallback(() => { try { return cleanRun(JSON.parse(localStorage.getItem(RUN_KEY))) } catch { return memory.current } }, [])
  const write = useCallback((run) => { memory.current = run; try { localStorage.setItem(RUN_KEY, JSON.stringify(run)) } catch {} return run }, [])
  const [run, setRun] = useState(read)
  const paint = useCallback((next) => setRun((old) => (shown(old) === shown(next) ? old : next)), [])
  const locked = useCallback((fn) => (navigator.locks ? navigator.locks.request(RUN_KEY, fn) : Promise.resolve(fn())), [])
  const arm = useCallback((r) => { const { list: l, zone: z } = now.current; waker.current?.at(l.length || Object.keys(r.rings).length ? nextCheck(r, l, Date.now(), z) : Infinity) }, [])

  const check = useCallback(async () => {
    // Con varias pestañas abiertas, tiene preferencia la que se ve y puede sonar.
    if (nextCheck(read(), now.current.list, Date.now() - 1000, now.current.zone) <= Date.now() && !(audioReady() && document.visibilityState === 'visible')) await new Promise((r) => setTimeout(r, 300))
    const r = await locked(() => { const x = settle(read(), now.current.list, Date.now(), now.current.zone, TAB); write(x.run); return x })
    paint(r.run)
    arm(r.run)
    for (const x of ringsOf(r.run, 'ringing')) if (r.started.includes(x.key)) notify(x, labelOf(x), fmtTime(x.time, readFormat()))
  }, [read, write, paint, locked, arm])

  useEffect(() => {
    waker.current = createWaker(() => check())
    check()
    const onStorage = (e) => { if (e.key === RUN_KEY || e.key === null) { const r = read(); paint(r); arm(r) } }
    const onBack = () => { if (document.visibilityState === 'visible') check() }
    window.addEventListener('storage', onStorage)
    window.addEventListener('focus', onBack)
    window.addEventListener('pageshow', onBack)
    document.addEventListener('visibilitychange', onBack)
    return () => {
      waker.current.close()
      waker.current = null
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('focus', onBack)
      window.removeEventListener('pageshow', onBack)
      document.removeEventListener('visibilitychange', onBack)
    }
  }, [check, read, paint, arm])

  // Cambió una alarma, un hábito o la zona: hasta ahora valía lo de antes, y desde ahora lo nuevo. Así una hora que con el cambio queda atrás no
  // sale como perdida.
  useEffect(() => {
    const old = now.current
    if (old.list === list && old.zone === zone) return
    now.current = { list, zone }
    locked(() => {
      const at = Date.now()
      const before = settle(read(), old.list, at, old.zone, TAB).run
      return write(settle({ ...before, checked: at }, list, at, zone, TAB).run)
    }).then((r) => { paint(r); arm(r) })
  }, [list, zone, read, write, paint, locked, arm])

  const ringing = useMemo(() => ringsOf(run, 'ringing'), [run])
  const missed = useMemo(() => ringsOf(run, 'missed'), [run])
  const snoozed = useMemo(() => ringsOf(run, 'snoozed'), [run])
  const mine = ringing.find((r) => r.by === TAB)
  const play = mine ? `${mine.key}|${mine.n}|${mine.tone}` : ''
  useEffect(() => {
    if (!play) { stopAlarm('clock'); setMuted(false); return }
    let on = true
    const go = () => playAlarm({ owner: 'clock', tone: play.split('|').at(-1) }).then((ok) => { if (on) setMuted(!ok); else stopAlarm('clock') })
    go()
    // Si el sistema corta el audio (una llamada), la pantalla lo dice.
    const off = watchAudio(() => { if (on) setMuted(!audioReady()) })
    return () => { on = false; off(); stopAlarm('clock') }
  }, [play])

  useEffect(() => {
    if (!hold && !snoozed.length) return
    openAudio('clock')
    return () => leaveAudio('clock')
  }, [hold, snoozed.length > 0]) // eslint-disable-line react-hooks/exhaustive-deps

  const update = useCallback((fn) => locked(() => write(fn(read()))).then((r) => { paint(r); arm(r) }), [locked, read, write, paint, arm])
  const stop = useCallback((ring) => {
    closeNotice(ring.key)
    update((r) => stopRing(r, ring.key))
    if (ring.kind === 'wake' && ring.status !== 'missed') wakeRef.current?.(ring)
  }, [update])
  const snooze = useCallback((ring) => { closeNotice(ring.key); update((r) => snoozeRing(r, ring.key, Date.now())) }, [update])
  // Desde un toque: vuelve a intentar el sonido, y lo trae aquí si sonaba en otra pestaña o la página se recargó.
  const sound = useCallback(() => {
    openAudio('ring')
    if (mine) playAlarm({ owner: 'clock', tone: mine.tone }).then((ok) => setMuted(!ok))
    else update((r) => ({ ...r, rings: Object.fromEntries(Object.entries(r.rings).map(([k, x]) => [k, x.status === 'ringing' ? { ...x, by: TAB } : x])) }))
  }, [mine, update])

  return { list, zone, done: run.done, ringing, snoozed, missed, here: !!mine, muted, stop, snooze, sound }
}
