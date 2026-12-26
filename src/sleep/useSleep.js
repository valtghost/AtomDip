import { useMemo } from 'react'
import { toKey } from '../lib/dates.js'
import { SLEEP_KEY, useSection } from '../lib/section.js'
import { isMinor, rangeOf } from './insight.js'
import { goalOf, linkHabit, mergeSleep, patchAlarm, removeAlarm, removeNight, saveAlarm, saveNight, setBed, setGoal, unlinkHabits, validateSleep } from './sleep.js'
import { zoneOf } from './zone.js'

const today = () => toKey(new Date())

// Sueño y alarmas. region: profile.region · age: la edad declarada en Alimentación, si la hay (cambia el rango habitual). Cada acción devuelve { ok, error? }. Las noches solo se escriben hoy (sleep.js).
export function useSleep(region, age) {
  const [sleep, update, status] = useSection(SLEEP_KEY, validateSleep)
  const zone = zoneOf(region)
  const range = useMemo(() => rangeOf(age), [age])
  const actions = useMemo(() => ({
    setGoal: (hours) => update((s) => setGoal(s, hours)),
    setBed: (on) => update((s) => setBed(s, on)),
    saveNight: (key, draft) => update((s) => saveNight(s, key, draft, { today: today(), zone, range })),
    removeNight: (key) => update((s) => removeNight(s, key, today())),
    saveAlarm: (draft) => update((s) => saveAlarm(s, draft)),
    patchAlarm: (id, patch) => update((s) => patchAlarm(s, id, patch)),
    removeAlarm: (id) => update((s) => removeAlarm(s, id)),
    linkHabit: (id, on) => update((s) => linkHabit(s, id, on)),
    unlinkHabits: (ids) => update((s) => unlinkHabits(s, ids)),
    merge: (incoming) => update((s) => mergeSleep(s, validateSleep(incoming))), // respaldo
  }), [update, zone, range])
  return { sleep, zone, range, minor: isMinor(age), goal: goalOf(sleep, range), ...actions, storageError: status.error, dismissStorageError: status.dismiss }
}
