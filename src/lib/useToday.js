import { useEffect, useState } from 'react'
import { toKey } from './dates.js'

// Devuelve la fecha de hoy y se actualiza sola al pasar la medianoche,
// al volver a la pestaña o al recuperar el foco (p. ej. el móvil despierta).
export function useToday() {
  const [today, setToday] = useState(() => new Date())

  useEffect(() => {
    let timer
    const refresh = () => setToday((prev) => (toKey(prev) === toKey(new Date()) ? prev : new Date()))
    const schedule = () => {
      const now = new Date()
      const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1)
      timer = setTimeout(() => { refresh(); schedule() }, next - now)
    }
    const onVisible = () => { if (document.visibilityState === 'visible') refresh() }
    schedule()
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', refresh)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', refresh)
    }
  }, [])

  return today
}
