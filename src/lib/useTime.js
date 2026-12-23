import { useEffect, useState, useSyncExternalStore } from 'react'
import { fmtTime, readFormat, TIME_FORMAT_KEY } from './times.js'

// Preferencia 24 h / 12 h: al cambiarla se repintan todas las horas, también en las otras pestañas del navegador.
const subs = new Set()
const subscribe = (fn) => {
  subs.add(fn)
  window.addEventListener('storage', fn)
  return () => { subs.delete(fn); window.removeEventListener('storage', fn) }
}
export function setTimeFormat(f) {
  try { localStorage.setItem(TIME_FORMAT_KEY, f === '12' ? '12' : '24') } catch {}
  subs.forEach((fn) => fn())
}
export const useTimeFormat = () => useSyncExternalStore(subscribe, readFormat, () => '24')
// -> (time) => texto en el formato elegido
export function useFmtTime() {
  const format = useTimeFormat()
  return (time) => fmtTime(time, format)
}

// La hora actual, al minuto. Un solo temporizador, alineado al cambio de minuto; con la pestaña oculta no corre,
// y al volver se pone al día.
export function useNow() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    let timer = 0
    const run = () => {
      clearTimeout(timer)
      if (document.visibilityState !== 'visible') return
      setNow(new Date())
      timer = setTimeout(run, 60000 - (Date.now() % 60000) + 50)
    }
    run()
    document.addEventListener('visibilitychange', run)
    window.addEventListener('focus', run)
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', run); window.removeEventListener('focus', run) }
  }, [])
  return now
}
