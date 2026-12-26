import { useCallback, useEffect, useMemo, useRef } from 'react'
import { focusBadges, foodBadges, MIN_FOCUS } from './badges.js'
import { earnedSince, epochOf, financeSince, foodSince, habitsSince, healReset, moneySince } from './epoch.js'
import { addTimerDays, consolidate, importProfile, nameOf, setName, setPhoto, setRegion, validateProfile } from './profile.js'
import { earnedOf, habitHistory, moneyHistory, pastOf, todayXp, totalXp } from './progress.js'
import { PROFILE_KEY, useSection } from './section.js'

const SAVE_AFTER = 800 // ms: deja terminar de leer lo que cambió otra pestaña o la sincronización

// Nivel, insignias y foto. stats: lo que devuelve useStats (metas resueltas incluidas).
//   view: el perfil con todo lo ganado hasta ayer (se ve aunque aún no se haya guardado) · level: totalXp
export function useProfile({ habits, completions, archive, slips, purged, stats: { stats, goals, metrics }, finance, investments, food }) {
  const { today } = metrics
  const [profile, update, status] = useSection(PROFILE_KEY, validateProfile)
  const past = useRef(null)
  past.current ||= [pastOf(), pastOf()]
  const [done, slipped] = [past.current[0](completions, today), past.current[1](slips, today)]
  // Marcar algo hoy no cambia ninguna de estas dependencias.
  // Tras «Empezar de 0», solo cuenta lo de ese día en adelante (epoch.js).
  const day = profile.reset?.day || ''
  const oldMoney = useMemo(() => !!day && [finance.incomes, finance.extras, finance.expenses].some((l) => l.some((m) => m.date < day)), [finance, day])
  const history = useMemo(() => habitHistory(habitsSince({ habits, completions: done, archive, slips: slipped, purged, stats: financeSince(stats, day, oldMoney), today }, day)), [habits, done, archive, slipped, purged, stats, today, day, oldMoney])
  const money = useMemo(() => moneyHistory(moneySince({ finance, investments, goals, stats, today }, day)), [finance, investments, goals, stats, today, day])
  const focus = useMemo(() => ({ badges: focusBadges({ timers: profile.focus, today }) }), [profile.focus, today])
  const eaten = useMemo(() => ({ badges: foodBadges({ food: foodSince(food, day), today }) }), [food, today, day])
  const earned = useMemo(() => earnedSince(earnedOf(history, money, focus, eaten), day), [history, money, focus, eaten, day])
  const view = useMemo(() => consolidate(profile, earned), [profile, earned])
  const live = todayXp({ habits, completions, today, streak: history.streak, failed: slips[today] ? metrics.streak === 0 : false })
  const level = useMemo(() => totalXp(view, live, today), [view, live, today])

  // Guardar lo ganado: sin prisa, cuando el navegador esté libre. Parte de lo guardado en ese momento.
  useEffect(() => {
    if (view === profile) return
    let idle = 0
    // Si otra pestaña empezó de 0 mientras tanto, esto era de antes: no se guarda.
    const save = () => update((p) => (epochOf(p) === epochOf(profile) ? consolidate(p, earned) : p))
    const t = setTimeout(() => { if (window.requestIdleCallback) idle = requestIdleCallback(save, { timeout: 2000 }); else save() }, SAVE_AFTER)
    return () => { clearTimeout(t); if (idle) cancelIdleCallback(idle) }
  }, [view, profile, earned, update])

  useEffect(() => { if (healReset(profile, today) !== profile) update((p) => validateProfile(healReset(p, today))) }, [profile, today, update])

  return {
    profile, view, level, clean: history.clean,
    photo: profile.photo?.data || '',
    name: nameOf(profile),
    region: profile.region,
    // -> { ok, error? }
    savePhoto: useCallback((data) => update((p) => setPhoto(p, data)), [update]),
    saveName: useCallback((text) => update((p) => setName(p, text)), [update]),
    saveRegion: useCallback((region) => update((p) => setRegion(p, region)), [update]),
    recordTimers: useCallback((ended) => { const days = ended.filter((e) => e.duration >= MIN_FOCUS).map((e) => e.day); if (days.length) update((p) => addTimerDays(p, days)) }, [update]),
    merge: useCallback((incoming) => update((p) => importProfile(p, validateProfile(incoming))), [update]),
    storageError: status.error, dismissStorageError: status.dismiss,
  }
}
