import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toKey } from '../dates.js'
import { uid } from '../habits.js'
import { resumeState, runToolLoop } from './client.js'
import { buildSystemPrompt } from './prompt.js'
import { createToolRunner, proposalOps, TOOL_DEFS } from './tools.js'
import { buildContext, defaultDipas, DIPAS_KEY, keyHint, looksLikeKey, MAX_INPUT, MAX_MESSAGES, sanitizeDipas, validateApiKey } from './history.js'
import { adapterFor, AI_PROVIDERS, DipasError, isProvider, PROVIDERS, RETRY_LOCAL_KINDS, validateModel } from './providers/index.js'

function readStorage() {
  let raw = null
  try {
    raw = localStorage.getItem(DIPAS_KEY)
  } catch {
    return { state: defaultDipas(), error: 'No se puede acceder al almacenamiento del navegador. Dipas no guardará las claves ni la conversación.' }
  }
  if (!raw) return { state: defaultDipas(), error: null }
  try {
    return { state: sanitizeDipas(JSON.parse(raw)), error: null }
  } catch {
    // Datos dañados: se empieza de cero (no se guarda copia: podría contener claves).
    return { state: defaultDipas(), error: 'Los datos de Dipas estaban dañados y se reiniciaron (vuelve a guardar tus claves si usabas un proveedor de IA).' }
  }
}

const newMsg = (role, fields) => ({ id: uid(), role, ts: Date.now(), ...fields })

// Estado del chat, ajustes (proveedor, claves, modelos) y bucle de herramientas de Dipas.
// store: { habits, isDone, saveHabits, finance } (datos actuales de la app).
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

  useEffect(() => {
    if (skipWrite.current) { skipWrite.current = false; return }
    try {
      localStorage.setItem(DIPAS_KEY, JSON.stringify({ settings, messages: messages.slice(-MAX_MESSAGES) }))
    } catch (e) {
      const full = e && (e.name === 'QuotaExceededError' || e.code === 22)
      setStorageError(full ? 'El almacenamiento del navegador está lleno; la conversación de Dipas no se guardó.' : 'No se pudo guardar la conversación de Dipas en este navegador.')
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
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  useEffect(() => () => controllerRef.current?.abort(), [])

  const push = useCallback((...msgs) => setMessages((list) => [...list, ...msgs].slice(-MAX_MESSAGES)), [])
  const patchMsg = useCallback((id, patch) => setMessages((list) => list.map((m) => (m.id === id ? { ...m, ...patch } : m))), [])

  const runner = useMemo(() => createToolRunner({
    getHabits: () => storeRef.current.habits,
    isDone: (id, date) => storeRef.current.isDone(id, date),
    getFinance: () => storeRef.current.finance,
    getToday: () => toKey(new Date()),
  }), [])

  // Ejecuta (o reanuda) el bucle con un proveedor concreto. job: { provider, userText, userMsgId }.
  const run = useCallback(async (state, job) => {
    const controller = new AbortController()
    controllerRef.current = controller
    setBusy(true)
    const { provider, userText, userMsgId } = job
    const adapter = adapterFor(provider)
    const s = settingsRef.current
    const apiKey = provider === 'local' ? '' : s.keys[provider]
    const model = provider === 'local' ? '' : s.models[provider]
    let gotText = false
    try {
      const out = await runToolLoop({
        state,
        call: (msgs) => adapter.call({
          apiKey, model, system: buildSystemPrompt(new Date()), messages: msgs, tools: TOOL_DEFS, signal: controller.signal,
          env: { userText, today: toKey(new Date()), categories: (storeRef.current.finance?.categories || []).map((c) => ({ name: c.name, block: c.block })) },
        }),
        execute: runner,
        onText: (text) => { gotText = true; push(newMsg('assistant', { text, provider })) },
      })
      if (out.type === 'await') {
        loopRef.current = { awaiting: out, results: new Map(out.proposals.map((p) => [p.toolUseId, null])), job }
        push(...out.proposals.map((p) => newMsg('proposal', { kind: p.proposal.kind, items: p.proposal.items, toolUseId: p.toolUseId, status: 'pending', resultText: '', provider })))
      } else if (out.type === 'limit') {
        push(newMsg('notice', { tone: 'info', text: 'Dipas alcanzó el máximo de pasos para esta petición. Prueba a pedirlo en partes.', provider }))
      } else if (out.stopReason === 'refusal') {
        push(newMsg('notice', { tone: 'info', text: `${PROVIDERS[provider].short} no puede ayudar con esa solicitud.`, provider }))
      } else if (out.stopReason === 'max_tokens') {
        push(newMsg('notice', { tone: 'info', text: 'La respuesta se cortó por ser demasiado larga.', provider }))
      } else if (!gotText) {
        push(newMsg('notice', { tone: 'info', text: 'Dipas no devolvió texto.', provider }))
      }
    } catch (e) {
      loopRef.current = null
      const err = e instanceof DipasError ? e : new DipasError('bad_response', 'Ocurrió un error inesperado con Dipas.')
      const offerLocal = provider !== 'local' && RETRY_LOCAL_KINDS.has(err.kind) && userMsgId
      push(newMsg('notice', { tone: err.kind === 'aborted' ? 'info' : 'error', text: err.message, provider, ...(offerLocal ? { retryOf: userMsgId } : {}) }))
    } finally {
      if (controllerRef.current === controller) controllerRef.current = null
      setBusy(false)
    }
  }, [push, runner])

  const hasPending = messages.some((m) => m.role === 'proposal' && m.status === 'pending')
  const ready = settings.provider === 'local' || !!settings.keys[settings.provider]

  const send = useCallback((raw) => {
    const text = typeof raw === 'string' ? raw.trim() : ''
    if (!text) return { ok: false }
    const s = settingsRef.current
    if (controllerRef.current) return { ok: false }
    if (looksLikeKey(text)) return { ok: false, error: 'Eso parece una clave API: no la envíes en el chat. Guárdala en Ajustes de Dipas.' }
    if (s.provider !== 'local' && !s.keys[s.provider]) return { ok: false, error: `Primero guarda tu clave de ${PROVIDERS[s.provider].label} en Ajustes o elige el modo Local.` }
    const history = messagesRef.current
    if (history.some((m) => m.role === 'proposal' && m.status === 'pending')) return { ok: false, error: 'Confirma o cancela la propuesta antes de seguir.' }
    const truncated = text.length > MAX_INPUT
    const clean = text.slice(0, MAX_INPUT)
    const context = buildContext(history, clean)
    const userMsg = newMsg('user', { text: clean, ...(truncated ? { truncated: true } : {}) })
    push(userMsg)
    loopRef.current = null
    run({ messages: context, iterations: 0 }, { provider: s.provider, userText: clean, userMsgId: userMsg.id })
    return { ok: true, truncated }
  }, [push, run])

  // «Reintentar en modo local»: SOLO al pulsar el botón; no cambia el proveedor elegido.
  const retryLocal = useCallback((noticeId) => {
    if (controllerRef.current) return { ok: false }
    const list = messagesRef.current
    if (list.some((m) => m.role === 'proposal' && m.status === 'pending')) return { ok: false, error: 'Confirma o cancela la propuesta antes de seguir.' }
    const notice = list.find((m) => m.id === noticeId)
    const user = notice?.retryOf && list.find((m) => m.id === notice.retryOf && m.role === 'user')
    if (!notice || notice.retryUsed || !user) return { ok: false }
    patchMsg(noticeId, { retryUsed: true })
    loopRef.current = null
    run({ messages: [{ role: 'user', text: user.text }], iterations: 0 }, { provider: 'local', userText: user.text, userMsgId: null })
    return { ok: true }
  }, [patchMsg, run])

  const stop = useCallback(() => controllerRef.current?.abort(), [])

  const resolveProposal = useCallback((id, confirm, items) => {
    const msg = messagesRef.current.find((m) => m.id === id)
    if (!msg || msg.role !== 'proposal' || msg.status !== 'pending' || resolvedRef.current.has(id)) return { ok: false }
    let content
    let resultText
    if (confirm) {
      const proposal = { kind: msg.kind, items: items || msg.items }
      let res
      try {
        res = proposalOps(proposal, storeRef.current.habits, toKey(new Date()))
      } catch (e) {
        return { ok: false, error: `No se pudo aplicar: ${e.message}` }
      }
      if (!res.ops.length) return { ok: false, error: 'No hay nada marcado.' }
      resolvedRef.current.add(id)
      storeRef.current.saveHabits(res.ops)
      const s = res.summary
      resultText = msg.kind === 'events'
        ? `Agendado: ${s.scheduled.length} evento(s).`
        : `Hábitos: ${s.created.length} creado(s), ${s.updated.length} actualizado(s)${s.skipped.length ? `, ${s.skipped.length} omitido(s)` : ''}.`
      content = { estado: 'confirmado', ...s }
      patchMsg(id, { status: 'confirmed', items: proposal.items, resultText })
    } else {
      resolvedRef.current.add(id)
      resultText = 'Cancelado: no se guardó nada.'
      content = { estado: 'cancelado', mensaje: 'El usuario canceló la propuesta; no se guardó nada.' }
      patchMsg(id, { status: 'cancelled', resultText })
    }
    const loop = loopRef.current
    if (loop && loop.results.has(msg.toolUseId)) {
      loop.results.set(msg.toolUseId, content)
      if ([...loop.results.values()].every((v) => v !== null)) {
        loopRef.current = null
        const results = [...loop.results.entries()].map(([toolUseId, c]) => ({ toolUseId, content: c }))
        run(resumeState(loop.awaiting, results), loop.job)
      }
    }
    return { ok: true }
  }, [patchMsg, run])

  const clear = useCallback(() => {
    controllerRef.current?.abort()
    loopRef.current = null
    setMessages([])
  }, [])

  const saveKey = useCallback((provider, raw) => {
    if (!AI_PROVIDERS.includes(provider)) return { ok: false, error: 'Proveedor no válido.' }
    const v = validateApiKey(raw, provider)
    if (!v.ok) return v
    setSettings((s) => ({ ...s, keys: { ...s.keys, [provider]: v.value } }))
    return v
  }, [])
  const clearKey = useCallback((provider) => {
    if (!AI_PROVIDERS.includes(provider)) return
    if (settingsRef.current.provider === provider) controllerRef.current?.abort()
    setSettings((s) => ({ ...s, keys: { ...s.keys, [provider]: '' } }))
  }, [])
  const setProvider = useCallback((provider) => {
    if (!isProvider(provider) || controllerRef.current) return
    setSettings((s) => ({ ...s, provider }))
  }, [])
  const setModel = useCallback((provider, model) => {
    const v = validateModel(provider, model)
    if (!v.ok) return v
    setSettings((s) => ({ ...s, models: { ...s.models, [provider]: v.value } }))
    return v
  }, [])

  return {
    provider: settings.provider,
    providerInfo: PROVIDERS[settings.provider],
    ready,
    models: settings.models,
    hasKeyFor: (p) => !!settings.keys[p],
    keyHints: Object.fromEntries(AI_PROVIDERS.map((p) => [p, keyHint(settings.keys[p])])), // nunca la clave completa
    messages,
    busy,
    hasPending,
    send,
    retryLocal,
    stop,
    resolveProposal,
    clear,
    saveKey,
    clearKey,
    setProvider,
    setModel,
    storageError,
    dismissStorageError: () => setStorageError(null),
  }
}
