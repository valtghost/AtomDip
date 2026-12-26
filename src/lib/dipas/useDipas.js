import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { defaultDipas, DIPAS_KEY, isLimit, keyHint, MAX_MESSAGES, sanitizeDipas, UNDO_KEY, validateApiKey } from './history.js'
import { resolveEngine } from './engine.js'
import { AI_PROVIDERS, isProvider, mediaSupport, PROVIDERS, validateModel, webSupport } from './providers/config.js'
import { markSuspect } from '../cloud/suspect.js'
import { tr } from '../i18n.js'

const caf = (id) => (typeof cancelAnimationFrame === 'function' ? cancelAnimationFrame(id) : clearTimeout(id))

function readStorage() {
  let raw = null
  try {
    raw = localStorage.getItem(DIPAS_KEY)
  } catch {
    return { state: defaultDipas(), error: tr('No se puede acceder al almacenamiento del navegador. Dipas no guardará las claves ni la conversación.') }
  }
  if (!raw) return { state: defaultDipas(), error: null }
  try {
    return { state: sanitizeDipas(JSON.parse(raw)), error: null }
  } catch {
    markSuspect()
    // Datos dañados: se empieza de cero (no se guarda copia: podría contener claves).
    return { state: defaultDipas(), error: tr('Los datos de Dipas estaban dañados y se reiniciaron (vuelve a guardar tus claves si usabas un proveedor de IA).') }
  }
}

// El resto de Dipas (turns.js), que se descarga aparte: con el panel, o al estimar una comida.
let createTurns = null
export const loadTurns = () => import('./turns.js').then((m) => { createTurns = m.createTurns })

// Estado del chat, ajustes (proveedor, claves, modelos) y bucle de herramientas de Dipas.
// store: { habits, archive, completions, isDone, saveHabits, deleteHabit, finance, saveExtra, saveExpense, deleteFixedExpense, saveFixedIncome, saveFixedExpense, setFixedExpenseActive, startTimer, timerRuns, release: (ids quitados al deshacer, temporizador), stats: useStats(),
// investments: useInvestments(), debts: useDebts(), goals: useGoals(), food: useFood(), archivedYear: (sección, fecha) -> año archivado o 0, diary: recentDiary(notas, hoy), name: cómo quiere que lo llamen } (datos y acciones actuales de la
// app; las de Finanzas son las mismas que usan sus modales). Nunca recibe las notas, solo ese extracto del diario.
export function useDipas(store) {
  const initial = useRef(null)
  if (!initial.current) initial.current = readStorage()
  const [settings, setSettings] = useState(initial.current.state.settings)
  const [messages, setMessages] = useState(initial.current.state.messages)
  const [storageError, setStorageError] = useState(initial.current.error)
  const [busy, setBusy] = useState(false)
  const skipWrite = useRef(true) // no reescribir al montar

  const storeRef = useRef(store)
  storeRef.current = store
  const settingsRef = useRef(settings)
  settingsRef.current = settings
  const messagesRef = useRef(messages)
  messagesRef.current = messages
  const controllerRef = useRef(null)
  const loopRef = useRef(null) // { awaiting, results: Map(toolUseId -> content | null), run }
  const resolvedRef = useRef(new Set())
  const dialogRef = useRef({ state: null }) // memoria del modo Local (dato pendiente); solo en la sesión
  const liveRef = useRef(null) // { id, buf, frame } mensaje que se está recibiendo

  useEffect(() => {
    if (skipWrite.current) { skipWrite.current = false; return }
    if (messages.some((m) => m.streaming)) return // se guarda al terminar el stream
    try {
      localStorage.setItem(DIPAS_KEY, JSON.stringify({ settings, messages: messages.slice(-MAX_MESSAGES) }))
    } catch (e) {
      const full = e && (e.name === 'QuotaExceededError' || e.code === 22)
      setStorageError(full ? tr('El almacenamiento del navegador está lleno; la conversación de Dipas no se guardó.') : tr('No se pudo guardar la conversación de Dipas en este navegador.'))
    }
  }, [settings, messages])

  useEffect(() => {
    const onStorage = (e) => {
      if (e.key !== DIPAS_KEY || controllerRef.current || loopRef.current) return
      try {
        const next = e.newValue ? sanitizeDipas(JSON.parse(e.newValue)) : defaultDipas()
        skipWrite.current = true
        setSettings(next.settings)
        setMessages(next.messages)
      } catch {}
    }
    // La sincronización cambió lo guardado (nunca con Dipas respondiendo). Como al recargar la página,
    // una tarjeta pendiente se puede resolver, pero el turno que la creó ya no continúa.
    const onReload = () => {
      loopRef.current = null
      dialogRef.current = { state: null }
      const next = readStorage().state
      skipWrite.current = true
      setSettings(next.settings)
      setMessages(next.messages)
    }
    window.addEventListener('storage', onStorage)
    window.addEventListener('atomdip:reload', onReload)
    return () => {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('atomdip:reload', onReload)
    }
  }, [])

  useEffect(() => () => controllerRef.current?.abort(), [])

  const push = useCallback((...msgs) => setMessages((list) => [...list, ...msgs].slice(-MAX_MESSAGES)), [])
  const patchMsg = useCallback((id, patch) => setMessages((list) => list.map((m) => (m.id === id ? { ...m, ...patch } : m))), [])

  const made = useRef(null)
  const turns = () => (made.current ||= createTurns?.({ storeRef, settingsRef, messagesRef, controllerRef, loopRef, resolvedRef, dialogRef, liveRef, setMessages, setBusy, push, patchMsg }))
  // El panel solo se monta con turns.js ya cargado; si aun así faltara, no se envía ni se aplica nada.
  const ask = useCallback((name) => (...args) => turns()?.[name](...args) ?? { ok: false }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const actions = useMemo(() => ({
    ...Object.fromEntries(['send', 'sendAudio', 'sendImage', 'retryLocal', 'resolveProposal', 'undo'].map((name) => [name, ask(name)])),
    undoable: (id) => turns()?.undoable(id) ?? false,
    preview: (item, kind) => turns()?.preview(item, kind) ?? null,
    // Desde Alimentación, sin haber abierto el chat.
    estimateFood: async (...args) => {
      if (!createTurns) try { await loadTurns() } catch { return { ok: false, error: tr('No se pudo cargar. Revisa tu conexión.') } }
      return turns().estimateFood(...args)
    },
  }), [ask]) // eslint-disable-line react-hooks/exhaustive-deps

  const hasPending = messages.some((m) => m.role === 'proposal' && m.status === 'pending')
  // Un error de esta sesión que el usuario aún no ha visto: la esfera también avisa. Se da por visto al cerrar el chat o al seguir la conversación.
  const born = useRef(Date.now())
  const [seen, setSeen] = useState('')
  const last = messages.at(-1)
  const failed = last?.role === 'notice' && last.tone === 'error' && last.ts >= born.current && last.id !== seen
  const seeError = useCallback(() => setSeen(messagesRef.current.at(-1)?.id || ''), [])
  const engine = resolveEngine(settings)

  const stop = useCallback(() => controllerRef.current?.abort(), [])

  // Cambios hechos en la propia tarjeta (casillas, nombre, monto): solo mientras está pendiente.
  const editProposal = useCallback((id, items) => {
    setMessages((list) => list.map((m) => (m.id === id && m.role === 'proposal' && m.status === 'pending' ? { ...m, items } : m)))
  }, [])

  const clear = useCallback(() => {
    controllerRef.current?.abort()
    loopRef.current = null
    dialogRef.current = { state: null }
    if (liveRef.current?.frame != null) caf(liveRef.current.frame)
    liveRef.current = null
    try { localStorage.removeItem(UNDO_KEY) } catch {}
    setMessages([])
  }, [])

  const saveKey = useCallback((provider, raw) => {
    if (!AI_PROVIDERS.includes(provider)) return { ok: false, error: tr('Proveedor no válido.') }
    const v = validateApiKey(raw, provider)
    if (!v.ok) return v
    setSettings((s) => ({ ...s, keys: { ...s.keys, [provider]: v.value } }))
    return v
  }, [])
  const clearKey = useCallback((provider) => {
    if (!AI_PROVIDERS.includes(provider)) return
    if (resolveEngine(settingsRef.current).provider === provider) controllerRef.current?.abort()
    setSettings((s) => ({ ...s, keys: { ...s.keys, [provider]: '' } }))
  }, [])
  // Elección explícita del usuario; null vuelve a la selección automática.
  const setProvider = useCallback((provider) => {
    if ((provider !== null && !isProvider(provider)) || controllerRef.current) return
    setSettings((s) => ({ ...s, provider }))
  }, [])
  // Aceptó el aviso de privacidad del Gemini compartido (proxy).
  const acceptProxy = useCallback(() => setSettings((s) => ({ ...s, proxyOk: true })), [])
  // Aceptó el aviso previo a enviar voz ('audio'), fotos de horarios ('image') o de comida ('food').
  const acceptMedia = useCallback((kind) => setSettings((s) => ({ ...s, [`${kind}Ok`]: true })), [])
  // Monto alto, en centavos: desde ahí se pide confirmar. 0: confirmar todo.
  const setLimit = useCallback((limit) => { if (isLimit(limit)) setSettings((s) => ({ ...s, limit })) }, [])
  const setModel = useCallback((provider, model) => {
    const v = validateModel(provider, model)
    if (!v.ok) return v
    setSettings((s) => ({ ...s, models: { ...s.models, [provider]: v.value } }))
    return v
  }, [])

  return {
    provider: engine.provider,
    auto: engine.auto, // sin elección explícita
    viaProxy: engine.via === 'proxy',
    needsNotice: engine.needsNotice, // falta aceptar el aviso de privacidad: no se envía nada
    providerInfo: PROVIDERS[engine.provider],
    web: webSupport(engine.provider, settings.models[engine.provider], engine.via),
    media: mediaSupport(engine.provider),
    mediaOk: { audio: settings.audioOk, image: settings.imageOk, food: settings.foodOk },
    streaming: messages.some((m) => m.streaming),
    ready: engine.ready,
    models: settings.models,
    hasKeyFor: (p) => !!settings.keys[p],
    keyHints: Object.fromEntries(AI_PROVIDERS.map((p) => [p, keyHint(settings.keys[p])])), // nunca la clave completa
    messages,
    busy,
    hasPending,
    failed,
    seeError,
    limit: settings.limit,
    setLimit,
    ...actions,
    acceptMedia,
    stop,
    editProposal,
    finance: store.finance,
    clear,
    saveKey,
    clearKey,
    setProvider,
    acceptProxy,
    setModel,
    storageError,
    dismissStorageError: () => setStorageError(null),
  }
}
