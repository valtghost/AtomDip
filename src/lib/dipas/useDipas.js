import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toKey } from '../dates.js'
import { uid } from '../habits.js'
import { callClaude, DipasError, MODELS, resumeState, runToolLoop } from './client.js'
import { buildSystemPrompt } from './prompt.js'
import { createToolRunner, proposalOps, TOOL_DEFS } from './tools.js'
import { buildContext, defaultDipas, DIPAS_KEY, keyHint, looksLikeKey, MAX_INPUT, MAX_MESSAGES, sanitizeDipas, validateApiKey } from './history.js'

function readStorage() {
  let raw = null
  try {
    raw = localStorage.getItem(DIPAS_KEY)
  } catch {
    return { state: defaultDipas(), error: 'No se puede acceder al almacenamiento del navegador. Dipas no guardará la clave ni la conversación.' }
  }
  if (!raw) return { state: defaultDipas(), error: null }
  try {
    return { state: sanitizeDipas(JSON.parse(raw)), error: null }
  } catch {
    // Datos dañados: se empieza de cero (no se guarda copia: podría contener la clave).
    return { state: defaultDipas(), error: 'Los datos de Dipas estaban dañados y se reiniciaron (vuelve a guardar tu clave).' }
  }
}

const newMsg = (role, fields) => ({ id: uid(), role, ts: Date.now(), ...fields })

// Estado del chat, ajustes y bucle de herramientas de Dipas.
// store: { habits, isDone, saveHabits, finance } (datos actuales de la app).
export function useDipas(store) {
  const initial = useRef(null)
  if (!initial.current) initial.current = readStorage()
  const [settings, setSettings] = useState(initial.current.state.settings)
  const [messages, setMessages] = useState(initial.current.state.messages)
  const [storageError, setStorageError] = useState(initial.current.error)
  const [busy, setBusy] = useState(false)
  const skipWrite = useRef(true) // no reescribir al montar

  // Datos actuales accesibles desde el bucle asíncrono (sin cierres obsoletos).
  const storeRef = useRef(store)
  storeRef.current = store
  const settingsRef = useRef(settings)
  settingsRef.current = settings
  const messagesRef = useRef(messages)
  messagesRef.current = messages
  const controllerRef = useRef(null)
  const loopRef = useRef(null) // { awaiting, results: Map(toolUseId -> content | null) }
  const resolvedRef = useRef(new Set()) // propuestas ya resueltas (antes de que llegue el re-render)

  useEffect(() => {
    if (skipWrite.current) { skipWrite.current = false; return }
    try {
      localStorage.setItem(DIPAS_KEY, JSON.stringify({ settings, messages: messages.slice(-MAX_MESSAGES) }))
    } catch (e) {
      const full = e && (e.name === 'QuotaExceededError' || e.code === 22)
      setStorageError(full ? 'El almacenamiento del navegador está lleno; la conversación de Dipas no se guardó.' : 'No se pudo guardar la conversación de Dipas en este navegador.')
    }
  }, [settings, messages])

  // Sincroniza ajustes y conversación entre pestañas (si esta no está trabajando).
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

  // Al desmontar, corta cualquier petición en curso.
  useEffect(() => () => controllerRef.current?.abort(), [])

  const push = useCallback((...msgs) => setMessages((list) => [...list, ...msgs].slice(-MAX_MESSAGES)), [])
  const patchMsg = useCallback((id, patch) => setMessages((list) => list.map((m) => (m.id === id ? { ...m, ...patch } : m))), [])

  const runner = useMemo(() => createToolRunner({
    getHabits: () => storeRef.current.habits,
    isDone: (id, date) => storeRef.current.isDone(id, date),
    getFinance: () => storeRef.current.finance,
    getToday: () => toKey(new Date()),
  }), [])

  // Ejecuta (o reanuda) el bucle de herramientas para un estado { messages, iterations }.
  const run = useCallback(async (state) => {
    const controller = new AbortController()
    controllerRef.current = controller
    setBusy(true)
    const { apiKey, model } = settingsRef.current
    let gotText = false
    try {
      const out = await runToolLoop({
        state,
        call: (msgs) => callClaude({ apiKey, model, system: buildSystemPrompt(new Date()), messages: msgs, tools: TOOL_DEFS, signal: controller.signal }),
        execute: runner,
        onText: (text) => { gotText = true; push(newMsg('assistant', { text })) },
      })
      if (out.type === 'await') {
        loopRef.current = { awaiting: out, results: new Map(out.proposals.map((p) => [p.toolUseId, null])) }
        push(...out.proposals.map((p) => newMsg('proposal', { kind: p.proposal.kind, items: p.proposal.items, toolUseId: p.toolUseId, status: 'pending', resultText: '' })))
      } else if (out.type === 'limit') {
        push(newMsg('notice', { tone: 'info', text: 'Dipas alcanzó el máximo de pasos para esta petición. Prueba a pedirlo en partes.' }))
      } else if (out.stopReason === 'refusal') {
        push(newMsg('notice', { tone: 'info', text: 'Dipas no puede ayudar con esa solicitud.' }))
      } else if (out.stopReason === 'max_tokens') {
        push(newMsg('notice', { tone: 'info', text: 'La respuesta se cortó por ser demasiado larga.' }))
      } else if (!gotText) {
        push(newMsg('notice', { tone: 'info', text: 'Dipas no devolvió texto.' }))
      }
    } catch (e) {
      loopRef.current = null
      const err = e instanceof DipasError ? e : new DipasError('bad_response', 'Ocurrió un error inesperado con Dipas.')
      push(newMsg('notice', { tone: err.kind === 'aborted' ? 'info' : 'error', text: err.message }))
    } finally {
      if (controllerRef.current === controller) controllerRef.current = null
      setBusy(false)
    }
  }, [push, runner])

  const hasPending = messages.some((m) => m.role === 'proposal' && m.status === 'pending')

  // Envía un mensaje del usuario. Devuelve { ok, error? } para que la UI conserve el texto si no se envió.
  const send = useCallback((raw) => {
    const text = typeof raw === 'string' ? raw.trim() : ''
    if (!text) return { ok: false }
    if (!settingsRef.current.apiKey) return { ok: false, error: 'Primero guarda tu clave API en Ajustes.' }
    if (controllerRef.current) return { ok: false }
    if (looksLikeKey(text)) return { ok: false, error: 'Eso parece una clave API: no la envíes en el chat. Guárdala en Ajustes de Dipas.' }
    const history = messagesRef.current
    if (history.some((m) => m.role === 'proposal' && m.status === 'pending')) return { ok: false, error: 'Confirma o cancela la propuesta antes de seguir.' }
    const truncated = text.length > MAX_INPUT
    const clean = text.slice(0, MAX_INPUT)
    const context = buildContext(history, clean)
    push(newMsg('user', { text: clean, ...(truncated ? { truncated: true } : {}) }))
    loopRef.current = null
    run({ messages: context, iterations: 0 })
    return { ok: true, truncated }
  }, [push, run])

  const stop = useCallback(() => controllerRef.current?.abort(), [])

  // Confirmar (con los elementos marcados) o cancelar una propuesta. Solo al confirmar se escribe en
  // el store. Si el bucle sigue esperando, el resultado vuelve al modelo para cerrar el turno.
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
      resolvedRef.current.add(id) // evita aplicar dos veces con un doble clic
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
        run(resumeState(loop.awaiting, results))
      }
    }
    return { ok: true }
  }, [patchMsg, run])

  const clear = useCallback(() => {
    controllerRef.current?.abort()
    loopRef.current = null
    setMessages([])
  }, [])

  const saveKey = useCallback((raw) => {
    const v = validateApiKey(raw)
    if (!v.ok) return v
    setSettings((s) => ({ ...s, apiKey: v.value }))
    return v
  }, [])
  const clearKey = useCallback(() => {
    controllerRef.current?.abort()
    setSettings((s) => ({ ...s, apiKey: '' }))
  }, [])
  const setModel = useCallback((model) => {
    if (MODELS.some((m) => m.id === model)) setSettings((s) => ({ ...s, model }))
  }, [])

  return {
    hasKey: !!settings.apiKey,
    keyHint: keyHint(settings.apiKey), // nunca se expone la clave completa a la UI
    model: settings.model,
    messages,
    busy,
    hasPending,
    send,
    stop,
    resolveProposal,
    clear,
    saveKey,
    clearKey,
    setModel,
    storageError,
    dismissStorageError: () => setStorageError(null),
  }
}
