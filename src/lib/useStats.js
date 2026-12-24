import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toKey } from './dates.js'
import { useToday } from './useToday.js'
import { resolveGoals } from './goals.js'
import { closeFinanceMonth, financeStats } from './financeStats.js'
import { closeMonth, defaultStats, monthStats, setClosingDay, validateStats } from './stats.js'
import { markSuspect } from './cloud/suspect.js'
import { tr, langOf } from './i18n.js'

// Ajuste del día de cierre, cierres mensuales y racha máxima. Clave aparte de los hábitos.
export const STATS_KEY = 'atomdip:stats:v1'

export function readStats(store = localStorage) {
  let raw = null
  try { raw = store.getItem(STATS_KEY) } catch { return { stats: defaultStats(), error: null } } // useStore ya avisa
  if (!raw) return { stats: defaultStats(), error: null }
  try {
    return { stats: validateStats(JSON.parse(raw)), error: null }
  } catch {
    markSuspect()
    let copied = true
    try { store.setItem(`${STATS_KEY}:corrupt-${Date.now()}`, raw); store.removeItem(STATS_KEY) } catch { copied = false }
    return { stats: defaultStats(), error: copied ? tr('Los cierres mensuales guardados estaban dañados; se guardó una copia en este navegador y empiezan vacíos. Si tienes un respaldo, impórtalo desde Hábitos.') : tr('Los cierres mensuales guardados estaban dañados y empiezan vacíos. Si tienes un respaldo, impórtalo desde Hábitos.') }
  }
}

// goals (en lo que devuelve): las metas ya resueltas con Finanzas; es lo que se pinta y lo que cuenta en las notas.
export function useStats({ habits, completions, archive, slips, purged, goals: saved, finance }) {
  const today = toKey(useToday())
  const goals = useMemo(() => resolveGoals(saved, finance, today), [saved, finance, today])
  const initial = useRef(null)
  if (!initial.current) initial.current = readStats()
  const [stats, setStats] = useState(initial.current.stats)
  const [storageError, setStorageError] = useState(initial.current.error)
  const live = useRef({})
  live.current = { habits, completions, archive, slips, purged, goals, finance, today, stats }

  // Siempre parte de lo guardado, no de lo que hay en pantalla: otra pestaña o la sincronización pueden
  // haberlo cambiado (incluso por los datos de otra cuenta). -> { ok, error? }
  const update = useCallback((fn) => {
    try {
      const now = readStats().stats
      const next = fn(now)
      if (next !== now) {
        try { localStorage.setItem(STATS_KEY, JSON.stringify(next)) } catch { throw new Error(tr('No se pudo guardar: el almacenamiento del navegador está lleno o bloqueado.')) }
      }
      live.current.stats = next
      setStats(next)
      return { ok: true, stats: next }
    } catch (e) {
      return { ok: false, error: e.message }
    }
  }, [])

  useEffect(() => {
    const reload = () => setStats(readStats().stats)
    const onStorage = (e) => { if (e.key === STATS_KEY) reload() }
    window.addEventListener('storage', onStorage)
    window.addEventListener('atomdip:reload', reload)
    return () => {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('atomdip:reload', reload)
    }
  }, [])

  const metrics = useMemo(() => monthStats(habits, completions, stats, today, archive, slips, { goals, purged }), [habits, completions, stats, today, archive, slips, goals, purged, langOf()]) // langOf(): llevan textos
  const money = useMemo(() => financeStats(finance, stats, today, goals), [finance, stats, today, goals, langOf()])

  // La racha máxima solo sube.
  useEffect(() => {
    if (metrics.settled > stats.best) update((s) => (metrics.settled > s.best ? { ...s, best: metrics.settled } : s))
  }, [metrics.settled, stats.best, update])

  return {
    stats, metrics, money, goals, storageError,
    dismissStorageError: useCallback(() => setStorageError(null), []),
    // Datos del momento, también justo después de un cambio y antes de volver a pintar (Dipas).
    current: useCallback(() => live.current, []),
    close: useCallback((month, { force = false } = {}) => {
      const r = update((s) => closeMonth(s, live.current, month, { force }))
      return r.ok ? { ok: true, closing: r.stats.closings[month] } : r
    }, [update]),
    closeFinance: useCallback((month, { force = false } = {}) => {
      const r = update((s) => closeFinanceMonth(s, live.current, month, { force }))
      return r.ok ? { ok: true, closing: r.stats.financeClosings[month] } : r
    }, [update]),
    setDay: useCallback((day) => update((s) => setClosingDay(s, day)), [update]),
    replace: useCallback((next) => update(() => validateStats(next)), [update]),
  }
}
