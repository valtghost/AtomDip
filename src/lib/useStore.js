import { useCallback, useEffect, useRef, useState } from 'react'
import { uid } from './habits.js'
import { isValidKey, toKey } from './dates.js'

const KEY = 'atomdip:v1'
const EXPORT_APP = 'atomdip'
const EXPORT_VERSION = 1
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

// ---------- Validación ----------

function normalizeHabit(h) {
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

  return {
    id,
    name: name.slice(0, 120),
    goal: typeof h.goal === 'string' ? h.goal.slice(0, 60) : '',
    color: typeof h.color === 'string' ? h.color : 'emerald',
    freq,
    createdAt: typeof h.createdAt === 'string' && DATE_RE.test(h.createdAt) ? h.createdAt : '2000-01-01',
  }
}

// Valida y normaliza { habits, completions }. Lanza Error con mensaje legible si no es válido.
export function validateData(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('El archivo no contiene datos de AtomDip.')
  if (data.app && data.app !== EXPORT_APP) throw new Error('El archivo no es un respaldo de AtomDip.')
  if (!Array.isArray(data.habits)) throw new Error('Falta la lista de hábitos.')

  const habits = data.habits.map(normalizeHabit)
  const ids = new Set()
  for (const h of habits) {
    if (ids.has(h.id)) throw new Error('Hay hábitos con identificador repetido.')
    ids.add(h.id)
  }

  const src = data.completions ?? {}
  if (typeof src !== 'object' || Array.isArray(src)) throw new Error('El historial de completados es inválido.')
  const completions = {}
  for (const [k, list] of Object.entries(src)) {
    if (!DATE_RE.test(k) || !Array.isArray(list)) continue
    const valid = [...new Set(list.filter((x) => typeof x === 'string' && ids.has(x)))]
    if (valid.length) completions[k] = valid
  }
  return { habits, completions }
}

// ---------- Respaldo ----------

// Contenido del respaldo exportado: hábitos, completados y las secciones extra (p. ej. finance).
// Dipas (claves de proveedores y conversación) NUNCA entra: vive en otra clave de localStorage y,
// por si acaso, se descarta cualquier sección `dipas` o con claves que llegue en `extra`.
export function buildBackup(state, extra = {}, now = new Date()) {
  const { dipas: _d, settings: _s, keys: _k, apiKey: _a, ...safeExtra } = extra || {}
  return { app: EXPORT_APP, version: EXPORT_VERSION, exportedAt: now.toISOString(), ...safeExtra, habits: state.habits, completions: state.completions }
}

// ---------- Persistencia ----------

const empty = () => ({ habits: [], completions: {} })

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
      try { localStorage.setItem(`${KEY}:corrupt-${Date.now()}`, raw) } catch { copied = false }
      return { state: empty(), error: `Los datos guardados estaban dañados; ${copied ? 'se guardó una copia en este navegador y' : 'no se pudo guardar una copia y'} la lista de hábitos empieza vacía. Si tienes un respaldo, impórtalo desde Hábitos.` }
    }
  }
  return { state: empty(), error: null }
}

// completions: { 'YYYY-MM-DD': [habitId, ...] }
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
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  const isDone = useCallback((habitId, date) => (state.completions[toKey(date)] || []).includes(habitId), [state.completions])

  const toggle = useCallback((habitId, date) => {
    const k = toKey(date)
    setState((s) => {
      const cur = s.completions[k] || []
      const next = cur.includes(habitId) ? cur.filter((x) => x !== habitId) : [...cur, habitId]
      const completions = { ...s.completions, [k]: next }
      if (!next.length) delete completions[k]
      return { ...s, completions }
    })
  }, [])

  const saveHabit = useCallback((habit) => {
    setState((s) => {
      if (habit.id) return { ...s, habits: s.habits.map((h) => (h.id === habit.id ? { ...h, ...habit } : h)) }
      return { ...s, habits: [...s.habits, { ...habit, id: uid(), createdAt: toKey(new Date()) }] }
    })
  }, [])

  // Varios a la vez (Dipas): crea los que no traen id y actualiza los que sí, en una sola escritura.
  // Cada resultado se valida como cualquier hábito; si alguno es inválido no se aplica nada.
  const saveHabits = useCallback((list) => {
    const today = toKey(new Date())
    setState((s) => {
      let habits = s.habits
      try {
        for (const habit of list) {
          if (habit.id) habits = habits.map((h) => (h.id === habit.id ? normalizeHabit({ ...h, ...habit }) : h))
          else habits = [...habits, normalizeHabit({ ...habit, id: uid(), createdAt: today })]
        }
      } catch {
        return s // quien llama ya validó; esto es solo una red de seguridad
      }
      return { ...s, habits }
    })
  }, [])

  const deleteHabit = useCallback((id) => {
    setState((s) => {
      const completions = {}
      for (const [k, ids] of Object.entries(s.completions)) {
        const f = ids.filter((x) => x !== id)
        if (f.length) completions[k] = f
      }
      return { habits: s.habits.filter((h) => h.id !== id), completions }
    })
  }, [])

  // Descarga un respaldo JSON de todos los datos. `extra` añade secciones adicionales
  // (p. ej. { finance }); los respaldos sin ellas siguen siendo válidos al importar.
  const exportData = useCallback((extra = {}) => {
    const payload = buildBackup(state, extra)
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `atomdip-respaldo-${toKey(new Date())}.json`
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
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
    completions: state.completions, // solo lectura (Dipas cuenta el historial que se borraría)
    isDone,
    toggle,
    saveHabit,
    saveHabits,
    deleteHabit,
    exportData,
    parseBackup,
    replaceData,
    storageError,
    dismissStorageError,
  }
}
