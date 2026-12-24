import { useCallback, useEffect, useMemo, useRef } from 'react'
import { focusBadges, MIN_FOCUS } from './badges.js'
import { addTimerDays, consolidate, mergeProfile, nameOf, setName, setPhoto, validateProfile } from './profile.js'
import { earnedOf, habitHistory, moneyHistory, pastOf, todayXp, totalXp } from './progress.js'
import { PROFILE_KEY, useSection } from './section.js'

const SAVE_AFTER = 800 // ms: deja terminar de leer lo que cambió otra pestaña o la sincronización

// Nivel, insignias y foto. stats: lo que devuelve useStats (metas resueltas incluidas).
//   view: el perfil con todo lo ganado hasta ayer (se ve aunque aún no se haya guardado) · level: totalXp
export function useProfile({ habits, completions, archive, slips, purged, stats: { stats, goals, metrics }, finance, investments }) {
  const { today } = metrics
  const [profile, update, status] = useSection(PROFILE_KEY, validateProfile)
  const past = useRef(null)
  past.current ||= [pastOf(), pastOf()]
  const [done, slipped] = [past.current[0](completions, today), past.current[1](slips, today)]
  // Marcar algo hoy no cambia ninguna de estas dependencias.
  const history = useMemo(() => habitHistory({ habits, completions: done, archive, slips: slipped, purged, stats, today }), [habits, done, archive, slipped, purged, stats, today])
  const money = useMemo(() => moneyHistory({ finance, investments, goals, stats, today }), [finance, investments, goals, stats, today])
  const focus = useMemo(() => ({ badges: focusBadges({ timers: profile.focus, today }) }), [profile.focus, today])
  const earned = useMemo(() => earnedOf(history, money, focus), [history, money, focus])
  const view = useMemo(() => consolidate(profile, earned), [profile, earned])
  const live = todayXp({ habits, completions, today, streak: history.streak, failed: slips[today] ? metrics.streak === 0 : false })
  const level = useMemo(() => totalXp(view, live, today), [view, live, today])

  // Guardar lo ganado: sin prisa, cuando el navegador esté libre. Parte de lo guardado en ese momento.
  useEffect(() => {
    if (view === profile) return
    let idle = 0
    const save = () => update((p) => consolidate(p, earned))
    const t = setTimeout(() => { if (window.requestIdleCallback) idle = requestIdleCallback(save, { timeout: 2000 }); else save() }, SAVE_AFTER)
    return () => { clearTimeout(t); if (idle) cancelIdleCallback(idle) }
  }, [view, profile, earned, update])

  return {
    profile, view, level, clean: history.clean,
    photo: profile.photo?.data || '',
    name: nameOf(profile),
    // -> { ok, error? }
    savePhoto: useCallback((data) => update((p) => setPhoto(p, data)), [update]),
    saveName: useCallback((text) => update((p) => setName(p, text)), [update]),
    recordTimers: useCallback((ended) => { const days = ended.filter((e) => e.duration >= MIN_FOCUS).map((e) => e.day); if (days.length) update((p) => addTimerDays(p, days)) }, [update]),
    merge: useCallback((incoming) => update((p) => mergeProfile(p, validateProfile(incoming))), [update]),
    storageError: status.error, dismissStorageError: status.dismiss,
  }
}
