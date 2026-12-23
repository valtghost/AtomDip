import { useCallback, useEffect, useRef, useState } from 'react'
import { uid } from './habits.js'
import { isToday, isValidKey, toKey } from './dates.js'
import { idsOf, normalizeItems, syncFolders, toggleDone } from './folders.js'
import { changesHistory, closedError, pastVersion, startOf } from './timeline.js'
import { isDuration } from './timers.js'
import { markSuspect } from './cloud/suspect.js'

export const HABITS_KEY = 'atomdip:v1'
const KEY = HABITS_KEY
const EXPORT_APP = 'atomdip'
const EXPORT_VERSION = 1
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

// ---------- Validación ----------

// `taken`: ids ya usados por otras subtareas o hábitos.
function normalizeHabit(h, taken) {
  if (!h || typeof h !== 'object') throw new Error('Hábito con formato inválido.')
  const id = typeof h.id === 'string' && h.id.trim() ? h.id : null
  const name = typeof h.name === 'string' ? h.name.trim() : ''
  if (!id) throw new Error('Hay un hábito sin identificador.')
  if (!name) throw new Error('Hay un hábito sin nombre.')

  let freq
  if (h.freq?.type === 'daily') freq = { type: 'daily' }
  else if (h.freq?.type === 'once') {
    // Evento de un solo día (versiones nuevas). Los respaldos antiguos no lo traen: nada que migrar.
    if (!isValidKey(h.freq.date)) throw new Error(`"${name}" no tiene una fecha válida.`)
    freq = { type: 'once', date: h.freq.date }
  } else if (h.freq?.type === 'weekly' && Array.isArray(h.freq.days)) {
    const days = [...new Set(h.freq.days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b)
    if (!days.length) throw new Error(`"${name}" no tiene días válidos.`)
    freq = { type: 'weekly', days }
  } else throw new Error(`"${name}" tiene una frecuencia inválida.`)

  // Campos opcionales (los datos antiguos no los traen): `items` = carpeta con subtareas; `timer` =
  // duración en segundos. Lo que no valga se omite sin perder el hábito.
  const items = normalizeItems(h.items, taken)
  const createdAt = typeof h.createdAt === 'string' && DATE_RE.test(h.createdAt) ? h.createdAt : '2000-01-01'
  return {
    id,
    name: name.slice(0, 120),
    goal: typeof h.goal === 'string' ? h.goal.slice(0, 60) : '',
    color: typeof h.color === 'string' ? h.color : 'emerald',
    freq,
    createdAt,
    ...(isValidKey(h.since) && h.since > createdAt ? { since: h.since } : {}), // desde cuándo es así (timeline.js)
    ...(items.length ? { items } : isDuration(h.timer) ? { timer: h.timer } : {}),
  }
}

// Versiones anteriores de hábitos editados o eliminados (timeline.js). Las que no valgan se descartan.
function normalizeArchive(list) {
  const out = []
  for (const a of Array.isArray(list) ? list : []) {
    if (!isValidKey(a?.to)) continue
    try { out.push({ ...normalizeHabit(a, new Set()), to: a.to }) } catch {}
  }
  return out
}
const withArchive = (archive) => (archive?.length ? { archive } : {})

// Valida y normaliza { habits, completions, archive? }. Lanza Error con mensaje legible si no es válido.
export function validateData(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('El archivo no contiene datos de AtomDip.')
  if (data.app && data.app !== EXPORT_APP) throw new Error('El archivo no es un respaldo de AtomDip.')
  if (!Array.isArray(data.habits)) throw new Error('Falta la lista de hábitos.')

  const taken = new Set(data.habits.map((h) => h?.id))
  const habits = data.habits.map((h) => normalizeHabit(h, taken))
  const ids = new Set()
  for (const h of habits) {
    if (ids.has(h.id)) throw new Error('Hay hábitos con identificador repetido.')
    ids.add(h.id)
  }
  const archive = normalizeArchive(data.archive)
  for (const id of idsOf([...habits, ...archive])) ids.add(id)

  const src = data.completions ?? {}
  if (typeof src !== 'object' || Array.isArray(src)) throw new Error('El historial de completados es inválido.')
  const completions = {}
  for (const [k, list] of Object.entries(src)) {
    if (!DATE_RE.test(k) || !Array.isArray(list)) continue
    const valid = [...new Set(list.filter((x) => typeof x === 'string' && ids.has(x)))]
    if (valid.length) completions[k] = valid
  }
  return { habits, completions, ...withArchive(archive) }
}

// ---------- Cambios ----------

// Marca o desmarca, SOLO si `key` es hoy. Pasado, futuro o algo que ya no existe: el mismo estado, sin tocar.
export function applyToggle(state, id, key, today) {
  if (key !== today || !idsOf(state.habits).includes(id)) return state
  return { ...state, completions: toggleDone(state.completions, state.habits, key, id) }
}

// Elimina desde hoy. Los días pasados conservan el hábito y sus marcas.
export function applyDelete(state, id, today) {
  const old = state.habits.find((h) => h.id === id)
  if (!old) return state
  const habits = state.habits.filter((h) => h.id !== id)
  const past = pastVersion(old, today)
  return { ...state, habits, completions: syncFolders(state.completions, habits, [], today), ...withArchive([...(state.archive || []), ...(past ? [past] : [])]) }
}

// Aplica una lista de altas y cambios, que valen desde hoy: si cambia el nombre, la meta, los días o las
// subtareas, la versión anterior se archiva para los días pasados. Lanza Error si alguno es inválido.
export function applySave(state, list, today) {
  let { habits, completions } = state
  let archive = state.archive || []
  const touched = []
  const open = (prev, next) => { const e = closedError(prev, next, today); if (e) throw new Error(e); return next }
  const update = (old, patch) => {
    const next = open(old, normalizeHabit({ ...old, ...patch, createdAt: old.createdAt, since: old.since }))
    if (!changesHistory(old, next)) return next
    const past = pastVersion(old, today)
    if (past) archive = [...archive, past]
    // Un evento solo sale en su fecha; lo que se repite, además, solo desde que es así.
    return next.freq.type !== 'once' && startOf(old) < today ? normalizeHabit({ ...next, since: today }) : next
  }
  for (const { newId, ...habit } of list) {
    if (habit.id) habits = habits.map((h) => (h.id === habit.id ? update(h, habit) : h))
    else habits = [...habits, open(undefined, normalizeHabit({ ...habit, id: newId || uid(), createdAt: today, since: undefined }))]
    if (habit.items) touched.push(habit.id)
  }
  if (touched.some(Boolean)) completions = syncFolders(completions, habits, touched, today)
  return { ...state, habits, completions, ...withArchive(archive) }
}

// ---------- Respaldo ----------

// Contenido del respaldo exportado: hábitos, completados y las secciones extra (p. ej. finance).
// Dipas (claves de proveedores y conversación) NUNCA entra: vive en otra clave de localStorage y,
// por si acaso, se descarta cualquier sección `dipas` o con claves que llegue en `extra`.
export function buildBackup(state, extra = {}, now = new Date()) {
  const { dipas: _d, settings: _s, keys: _k, apiKey: _a, ...safeExtra } = extra || {}
  return { app: EXPORT_APP, version: EXPORT_VERSION, exportedAt: now.toISOString(), ...safeExtra, habits: state.habits, completions: state.completions, ...withArchive(state.archive) }
}

export function downloadJson(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// ---------- Persistencia ----------

const empty = () => ({ habits: [], completions: {} })
const NONE = []

// Sin datos previos: lista vacía. Quien ya tiene la clave conserva lo suyo tal cual (también los
// hábitos de ejemplo que creaban las versiones anteriores). Datos dañados: copia aparte y aviso.
export function readStorage() {
  let raw = null
  try {
    raw = localStorage.getItem(KEY)
  } catch {
    return { state: empty(), error: 'No se puede acceder al almacenamiento del navegador. Los cambios no se guardarán.' }
  }
  if (raw) {
    try {
      return { state: validateData(JSON.parse(raw)), error: null }
    } catch {
      // Datos dañados: se guarda una copia antes de reemplazarlos, para no perderlos.
      let copied = true
      markSuspect()
      try { localStorage.setItem(`${KEY}:corrupt-${Date.now()}`, raw) } catch { copied = false }
      return { state: empty(), error: `Los datos guardados estaban dañados; ${copied ? 'se guardó una copia en este navegador y' : 'no se pudo guardar una copia y'} la lista de hábitos empieza vacía. Si tienes un respaldo, impórtalo desde Hábitos.` }
    }
  }
  return { state: empty(), error: null }
}

// completions: { 'YYYY-MM-DD': [habitId, ...] } · archive: ver timeline.js
export function useStore() {
  const initial = useRef(null)
  if (!initial.current) initial.current = readStorage()
  const [state, setState] = useState(initial.current.state)
  const [storageError, setStorageError] = useState(initial.current.error)
  const skipWrite = useRef(false)

  useEffect(() => {
    if (skipWrite.current) { skipWrite.current = false; return }
    try {
      localStorage.setItem(KEY, JSON.stringify(state))
    } catch (e) {
      const full = e && (e.name === 'QuotaExceededError' || e.code === 22)
      setStorageError(full ? 'El almacenamiento del navegador está lleno; los últimos cambios no se guardaron.' : 'No se pudieron guardar los cambios en este navegador.')
    }
  }, [state])

  // Sincroniza entre pestañas abiertas de la app.
  useEffect(() => {
    const onStorage = (e) => {
      if (e.key !== KEY || !e.newValue) return
      try {
        const next = validateData(JSON.parse(e.newValue))
        skipWrite.current = true
        setState(next)
      } catch {}
    }
    // La sincronización cambió lo guardado: se vuelve a leer sin recargar la página.
    const onReload = () => { skipWrite.current = true; setState(readStorage().state) }
    window.addEventListener('storage', onStorage)
    window.addEventListener('atomdip:reload', onReload)
    return () => {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('atomdip:reload', onReload)
    }
  }, [])

  const isDone = useCallback((habitId, date) => (state.completions[toKey(date)] || []).includes(habitId), [state.completions])

  // habitId: también el id de una carpeta (todas sus subtareas) o de una subtarea. Solo hoy: cualquier otro
  // día se rechaza (false) sin tocar nada.
  const toggle = useCallback((habitId, date) => {
    const k = toKey(date)
    if (!isToday(k)) return false
    setState((s) => applyToggle(s, habitId, k, k))
    return true
  }, [])

  // Uno o varios: crea los que no traen id (`newId`: id que tendrá el nuevo) y actualiza los que sí, en
  // una sola escritura.
  // Cada resultado se valida como cualquier hábito; si alguno es inválido no se aplica nada.
  const saveHabits = useCallback((list) => {
    const today = toKey(new Date())
    setState((s) => {
      try {
        return applySave(s, list, today)
      } catch {
        return s // quien llama ya validó; esto es solo una red de seguridad
      }
    })
  }, [])

  const deleteHabit = useCallback((id) => {
    const today = toKey(new Date())
    setState((s) => applyDelete(s, id, today))
  }, [])

  // Descarga un respaldo JSON de todos los datos. `extra` añade secciones adicionales
  // (p. ej. { finance }); los respaldos sin ellas siguen siendo válidos al importar.
  const exportData = useCallback((extra = {}) => {
    downloadJson(`atomdip-respaldo-${toKey(new Date())}.json`, JSON.stringify(buildBackup(state, extra), null, 2))
  }, [state])

  // Lee y valida un respaldo (texto JSON). Devuelve los datos normalizados o lanza Error.
  const parseBackup = useCallback((text) => {
    let data
    try { data = JSON.parse(text) } catch { throw new Error('El archivo no es un JSON válido.') }
    return validateData(data)
  }, [])

  // Reemplaza todos los datos por unos ya validados (de parseBackup).
  const replaceData = useCallback((data) => {
    setStorageError(null)
    setState(validateData(data))
  }, [])

  const dismissStorageError = useCallback(() => setStorageError(null), [])

  return {
    habits: state.habits,
    completions: state.completions, // solo lectura
    archive: state.archive || NONE, // cómo eran los hábitos en días pasados (timeline.js)
    isDone,
    toggle,
    saveHabits,
    deleteHabit,
    exportData,
    parseBackup,
    replaceData,
    storageError,
    dismissStorageError,
  }
}
