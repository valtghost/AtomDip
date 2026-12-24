import { useCallback, useEffect, useRef, useState } from 'react'
import { uid } from './habits.js'
import { isToday, isValidKey, toKey } from './dates.js'
import { idsOf, normalizeItems, syncFolders, toggleDone } from './folders.js'
import { changesHistory, closedError, pastVersion, startOf } from './timeline.js'
import { isDuration } from './timers.js'
import { liftTime, padTime } from './times.js'
import { DEFAULT_LIMIT, DEFAULT_MAX, isQuit, limitError, MAX_SLIPS, normalizeSlips, quitFields, slipsOn, withSlip } from './quit.js'
import { markSuspect } from './cloud/suspect.js'
import { cleanMark } from './marks.js'
import { tr } from './i18n.js'

export const HABITS_KEY = 'atomdip:v1'
const KEY = HABITS_KEY
const EXPORT_APP = 'atomdip'
const EXPORT_VERSION = 1
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

// ---------- Validación ----------

// `taken`: ids ya usados por otras subtareas o hábitos.
function normalizeHabit(h, taken) {
  if (!h || typeof h !== 'object') throw new Error(tr('Hábito con formato inválido.'))
  const id = typeof h.id === 'string' && h.id.trim() ? h.id : null
  const name = typeof h.name === 'string' ? h.name.trim() : ''
  if (!id) throw new Error(tr('Hay un hábito sin identificador.'))
  if (!name) throw new Error(tr('Hay un hábito sin nombre.'))

  const quit = quitFields(h) // hábito a dejar o moderar: cada día, sin subtareas ni temporizador
  let freq
  if (quit.habitKind || h.freq?.type === 'daily') freq = { type: 'daily' }
  else if (h.freq?.type === 'once') {
    // Evento de un solo día (versiones nuevas). Los respaldos antiguos no lo traen: nada que migrar.
    if (!isValidKey(h.freq.date)) throw new Error(tr('"{name}" no tiene una fecha válida.', { name }))
    freq = { type: 'once', date: h.freq.date }
  } else if (h.freq?.type === 'weekly' && Array.isArray(h.freq.days)) {
    const days = [...new Set(h.freq.days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b)
    if (!days.length) throw new Error(tr('"{name}" no tiene días válidos.', { name }))
    freq = { type: 'weekly', days }
  } else throw new Error(tr('"{name}" tiene una frecuencia inválida.', { name }))

  // Campos opcionales (los datos antiguos no los traen): `items` = carpeta con subtareas; `timer` =
  // duración en segundos; `time` = hora 'HH:MM' (times.js). Lo que no valga se omite sin perder el hábito.
  const items = quit.habitKind ? [] : normalizeItems(h.items, taken)
  const time = quit.habitKind ? '' : padTime(h.time)
  const createdAt = typeof h.createdAt === 'string' && DATE_RE.test(h.createdAt) ? h.createdAt : '2000-01-01'
  return {
    id,
    name: name.slice(0, 120),
    goal: typeof h.goal === 'string' ? h.goal.slice(0, 60) : '',
    color: typeof h.color === 'string' ? h.color.slice(0, 20) : 'emerald',
    freq,
    ...(time ? { time } : {}),
    createdAt,
    ...(isValidKey(h.since) && h.since > createdAt ? { since: h.since } : {}), // desde cuándo es así (timeline.js)
    ...(items.length ? { items } : isDuration(h.timer) && !quit.habitKind ? { timer: h.timer } : {}),
    ...quit,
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

const withSlips = (slips) => (slips && Object.keys(slips).length ? { slips } : {})

// Valida y normaliza { habits, completions, archive?, slips?, purged? (año borrado, ver marks.js) }. Lanza Error con mensaje legible si no es válido.
export function validateData(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error(tr('El archivo no contiene datos de AtomDip.'))
  if (data.app && data.app !== EXPORT_APP) throw new Error(tr('El archivo no es un respaldo de AtomDip.'))
  if (!Array.isArray(data.habits)) throw new Error(tr('Falta la lista de hábitos.'))

  const purged = cleanMark(data.purged)
  const kept = (h) => !purged || h.freq.type !== 'once' || h.freq.date > purged.to
  const taken = new Set(data.habits.map((h) => h?.id))
  const habits = data.habits.map((h) => normalizeHabit(h, taken)).filter(kept)
  const ids = new Set()
  for (const h of habits) {
    if (ids.has(h.id)) throw new Error(tr('Hay hábitos con identificador repetido.'))
    ids.add(h.id)
  }
  const archive = normalizeArchive(data.archive).filter((a) => kept(a) && !(purged && a.to <= purged.to))
  for (const id of idsOf([...habits, ...archive])) ids.add(id)

  const src = data.completions ?? {}
  if (typeof src !== 'object' || Array.isArray(src)) throw new Error(tr('El historial de completados es inválido.'))
  const completions = {}
  for (const [k, list] of Object.entries(src)) {
    if (!DATE_RE.test(k) || !Array.isArray(list) || (purged && k <= purged.to)) continue
    const valid = [...new Set(list.filter((x) => typeof x === 'string' && ids.has(x)))]
    if (valid.length) completions[k] = valid
  }
  const slips = normalizeSlips(data.slips, new Set([...habits, ...archive].filter(isQuit).map((h) => h.id)))
  if (purged) for (const k of Object.keys(slips)) if (k <= purged.to) delete slips[k]
  return { habits, completions, ...withArchive(archive), ...withSlips(slips), ...(purged ? { purged } : {}) }
}

// ---------- Cambios ----------

// Marca o desmarca, SOLO si `key` es hoy. Pasado, futuro o algo que ya no existe: el mismo estado, sin tocar.
export function applyToggle(state, id, key, today) {
  if (key !== today || !idsOf(state.habits.filter((h) => !isQuit(h))).includes(id)) return state
  return { ...state, completions: toggleDone(state.completions, state.habits, key, id) }
}

// Anota (+1) o deshace (-1) una recaída u ocurrencia de un hábito a dejar o moderar. Misma regla: SOLO hoy.
export function applySlip(state, id, key, today, delta) {
  const h = state.habits.find((x) => x.id === id)
  if (key !== today || !isQuit(h) || (delta !== 1 && delta !== -1)) return state
  const now = slipsOn(state.slips, key, id)
  const n = Math.max(0, Math.min(h.habitKind === 'quit_strict' ? 1 : MAX_SLIPS, now + delta))
  if (n === now) return state
  const { slips = {}, ...rest } = state
  return { ...rest, ...withSlips(withSlip(slips, key, id, n)) }
}

// Elimina desde hoy. Los días pasados conservan el hábito y sus marcas.
export function applyDelete(state, id, today) {
  const old = state.habits.find((h) => h.id === id)
  if (!old) return state
  const habits = state.habits.filter((h) => h.id !== id)
  const past = pastVersion(old, today)
  const { slips, ...rest } = state
  return { ...rest, ...withSlips(slips && withSlip(slips, today, id, 0)), habits, completions: syncFolders(state.completions, habits, [], today), ...withArchive([...(state.archive || []), ...(past ? [past] : [])]) }
}

// Varios a la vez, cada uno por la misma vía y con el mismo efecto. Los ids que ya no existan se ignoran.
export const applyDeleteMany = (state, ids, today) => [...new Set(ids)].reduce((s, id) => applyDelete(s, id, today), state)

// Aplica una lista de altas y cambios, que valen desde hoy: si cambia el nombre, la meta, la hora, los días o las
// subtareas, la versión anterior se archiva para los días pasados. Lanza Error si alguno es inválido.
export function applySave(state, list, today) {
  let { habits, completions } = state
  let archive = state.archive || []
  const touched = []
  const open = (prev, next) => { const e = closedError(prev, next, today); if (e) throw new Error(e); return next }
  // El tope vigente al empezar el día: subirlo no sirve para subir el límite ese mismo día.
  const capOf = (h) => (startOf(h) < today ? h : state.archive?.filter((v) => v.id === h.id && v.habitKind === 'quit_limit').at(-1))?.maxMonthlyLimit
  const check = (old, raw) => {
    if (old && isQuit(old) !== isQuit(raw)) throw new Error(tr('Un hábito por construir no se convierte en uno a dejar, ni al revés: crea otro.'))
    if (raw.habitKind !== 'quit_limit') return raw
    const [limit, max] = [raw.monthlyLimit ?? DEFAULT_LIMIT, raw.maxMonthlyLimit ?? DEFAULT_MAX]
    const e = limitError(limit, max)
    if (e) throw new Error(e)
    const top = old && capOf(old)
    if (top != null && limit > top) throw new Error(tr('Tu tope era {top}. Si lo subes hoy, podrás subir el límite desde mañana.', { top }))
    return raw
  }
  const update = (old, patch) => {
    const next = open(old, normalizeHabit({ ...check(old, { ...liftTime(old), ...patch }), createdAt: old.createdAt, since: old.since }))
    if (!changesHistory(old, next)) return next
    const past = pastVersion(old, today)
    if (past) archive = [...archive, past]
    // Un evento solo sale en su fecha; lo que se repite, además, solo desde que es así.
    return next.freq.type !== 'once' && startOf(old) < today ? normalizeHabit({ ...next, since: today }) : next
  }
  for (const { newId, ...raw } of list) {
    const habit = 'time' in raw ? raw : liftTime(raw) // hora escrita en la nota: a su campo
    if (habit.id) habits = habits.map((h) => (h.id === habit.id ? update(h, habit) : h))
    else habits = [...habits, open(undefined, normalizeHabit({ ...check(null, habit), id: newId || uid(), createdAt: today, since: undefined }))]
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
  return { app: EXPORT_APP, version: EXPORT_VERSION, exportedAt: now.toISOString(), ...safeExtra, habits: state.habits, completions: state.completions, ...withArchive(state.archive), ...withSlips(state.slips), ...(state.purged ? { purged: state.purged } : {}) }
}

export const downloadJson = (name, text) => downloadFile(name, text, 'application/json')
export function downloadFile(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }))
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
const NO_SLIPS = {}

// Sin datos previos: lista vacía. Quien ya tiene la clave conserva lo suyo tal cual (también los
// hábitos de ejemplo que creaban las versiones anteriores). Datos dañados: copia aparte y aviso.
export function readStorage() {
  let raw = null
  try {
    raw = localStorage.getItem(KEY)
  } catch {
    return { state: empty(), error: tr('No se puede acceder al almacenamiento del navegador. Los cambios no se guardarán.') }
  }
  if (raw) {
    try {
      return { state: validateData(JSON.parse(raw)), error: null }
    } catch {
      // Datos dañados: se guarda una copia antes de reemplazarlos, para no perderlos.
      let copied = true
      markSuspect()
      try { localStorage.setItem(`${KEY}:corrupt-${Date.now()}`, raw) } catch { copied = false }
      return { state: empty(), error: copied ? tr('Los datos guardados estaban dañados; se guardó una copia en este navegador y la lista de hábitos empieza vacía. Si tienes un respaldo, impórtalo desde Hábitos.') : tr('Los datos guardados estaban dañados; no se pudo guardar una copia y la lista de hábitos empieza vacía. Si tienes un respaldo, impórtalo desde Hábitos.') }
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
      setStorageError(full ? tr('El almacenamiento del navegador está lleno; los últimos cambios no se guardaron.') : tr('No se pudieron guardar los cambios en este navegador.'))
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

  // Una recaída u ocurrencia (+1) o deshacerla (-1). También solo hoy.
  const slip = useCallback((habitId, date, delta) => {
    const k = toKey(date)
    if (!isToday(k)) return false
    setState((s) => applySlip(s, habitId, k, k, delta))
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

  // Por qué no se podría guardar, o ''. Para avisar en el formulario antes de cerrarlo.
  const saveError = useCallback((habit) => {
    try { applySave(state, [habit], toKey(new Date())); return '' } catch (e) { return e.message }
  }, [state])

  // ids: uno o varios, en una sola escritura.
  const deleteHabits = useCallback((ids) => {
    const today = toKey(new Date())
    setState((s) => applyDeleteMany(s, ids, today))
  }, [])

  // Descarga un respaldo JSON de todos los datos. `extra` añade secciones adicionales
  // (p. ej. { finance }); los respaldos sin ellas siguen siendo válidos al importar.
  const exportData = useCallback((extra = {}) => {
    downloadJson(`atomdip-respaldo-${toKey(new Date())}.json`, JSON.stringify(buildBackup(state, extra), null, 2))
  }, [state])

  // Lee y valida un respaldo (texto JSON). Devuelve los datos normalizados o lanza Error.
  const parseBackup = useCallback((text) => {
    let data
    try { data = JSON.parse(text) } catch { throw new Error(tr('El archivo no es un JSON válido.')) }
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
    slips: state.slips || NO_SLIPS, // recaídas y ocurrencias (quit.js), solo lectura
    purged: state.purged, // hasta dónde se borró el detalle (marks.js)
    slip,
    isDone,
    toggle,
    saveHabits,
    saveError,
    deleteHabits,
    exportData,
    parseBackup,
    replaceData,
    storageError,
    dismissStorageError,
  }
}
