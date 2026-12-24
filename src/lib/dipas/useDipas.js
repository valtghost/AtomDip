import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toKey } from '../dates.js'
import { uid } from '../habits.js'
import { callStreaming, resumeState, runToolLoop, webStreaming } from './client.js'
import { forRules, toSpanish } from './english.js'
import { nameForTurn } from './name.js'
import { buildSystemPrompt, buildWebPrompt } from './prompt.js'
import { createToolRunner, deleteFixedOps, deleteOps, expenseOps, financeOps, folderOps, incomeOps, incomePreview, moveOps, proposalOps, renameOps, timerOps, TOOL_DEFS } from './tools.js'
import { paymentCard, paymentOps } from './debting.js'
import { goalCard, goalOps, goalText } from './goaling.js'
import { confirmedText, foodCard, foodOps, foodToday } from './feeding.js'
import { goalName } from '../food.js'
import { debtStatus, leftText } from '../debts.js'
import { formatMoney } from '../finance.js'
import { closeCardPreview, closeOps, returnPreview } from './investing.js'
import { resultText as investmentResult } from '../investments.js'
import { loadPrices, quoteFor, withRates } from '../prices.js'
import { fixedPreview } from './fixedIncome.js'
import { planReport, statsPreview, statsSnapshot } from './monthly.js'
import { keepKnownUrls, urlsIn } from './providers/stream.js'
import { GENERAL_NOTE } from '../plans.js'
import { parsePlan } from './local/plan.js'
import { formatPlan } from './local/format.js'
import { closingDayText, monthName, periodAt, rangeOf } from '../stats.js'
import { expensePreview, fixedDeletePreview, recentIncome } from './spending.js'
import { splitOf } from '../budgetSplit.js'
import { fmtOnceLong } from '../habits.js'
import { buildContext, defaultDipas, DIPAS_KEY, keyHint, looksLikeKey, MAX_INPUT, MAX_MESSAGES, sanitizeDipas, validateApiKey } from './history.js'
import { afterFailure, fallbackLine, resolveEngine, routeFor } from './engine.js'
import { adapterFor, AI_PROVIDERS, DipasError, isProvider, mediaSupport, PROVIDERS, validateModel, webFailLine, webSupport } from './providers/index.js'
import { fold } from './local/text.js'
import { wantsRoutine } from './local/routine.js'
import { lastMentioned } from './local/context.js'
import { amendProposal } from './local/amend.js'
import { prepareAudio } from './media/audio.js'
import { readSchedule } from './media/schedule.js'
import { estimateMeal, mediaFailLine, readPhoto, transcribe } from './media/turns.js'
import { MediaError } from './media/files.js'
import { markSuspect } from '../cloud/suspect.js'
import { asIn, fmtDec, langOf, m, tr, trn, quoted } from '../i18n.js'

// Petición inequívoca de buscar en la web dentro del propio mensaje (además del botón Web).
export const WEB_REQUEST = /\b(?:busca(?:me)?|buscar|investiga|consulta)\s+(?:en\s+)?(?:internet|la\s+web|google)\b|\b(?:en|de)\s+internet\b/
export const wantsWeb = (text) => WEB_REQUEST.test(fold(forRules(String(text || ''))))

// Agrupa los trozos que llegan por streaming y los pinta como mucho una vez por fotograma.
const raf = (fn) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(fn) : setTimeout(fn, 16))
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

const PENDING_ERROR = m('Confirma o cancela la propuesta antes de seguir (o corrígela, p. ej. «pásalo para mañana»).')

// Tras presentar una rutina de la web. El «sí» va en un turno normal, sin web y con herramientas.
const WEB_ROUTINE_ASK = m('¿La agrego como carpetas, una por día, con sus ejercicios o pasos dentro? Responde «sí» y te muestro una tarjeta para confirmar.')
const NO_WEB_NOTE = '\n\n[Nota de AtomDip: en este turno no hay búsqueda web.]'

// Consulta web de un plan: temas genéricos escritos en código (lib/plans.js). Nunca lleva el mensaje del usuario,
// nombres de sus hábitos, meses ni cifras.
export const planQuery = (topics) => tr('Consejos prácticos con respaldo de fuentes confiables sobre: {topics}. Indica qué principio de cambio de conducta respalda cada uno.', { topics: topics.join(tr('; y ')) })

const newMsg = (role, fields) => ({ id: uid(), role, ts: Date.now(), ...fields })

// Estado del chat, ajustes (proveedor, claves, modelos) y bucle de herramientas de Dipas.
// store: { habits, archive, completions, isDone, saveHabits, deleteHabit, finance, saveExtra, saveExpense, deleteFixedExpense, saveFixedIncome, startTimer, stats: useStats(),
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
  const streamStateRef = useRef({ disabled: false }) // tras un fallo de streaming del navegador
  const turnTextRef = useRef('') // mensaje del usuario del turno en curso
  const runRef = useRef(null) // `run`, para relanzarlo en Local desde sí mismo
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

  const runner = useMemo(() => createToolRunner({
    getHabits: () => storeRef.current.habits,
    getArchive: () => storeRef.current.archive || [],
    getArchivedYear: (section, date) => storeRef.current.archivedYear?.(section, date) || 0,
    getCompletions: () => storeRef.current.completions || {},
    isDone: (id, date) => storeRef.current.isDone(id, date),
    getFinance: () => storeRef.current.finance,
    getMarketFinance: () => withRates(storeRef.current.finance, loadPrices()), // para el valor de las inversiones
    getInvestments: () => storeRef.current.investments?.investments,
    getDebts: () => storeRef.current.debts?.debts,
    getGoals: () => storeRef.current.goals?.goals,
    getFood: () => storeRef.current.food?.food,
    quoteOf: (inv) => quoteFor(inv, loadPrices()), // lo ya guardado: Dipas no consulta precios
    getToday: () => toKey(new Date()),
    getStats: () => storeRef.current.stats.current(),
    getTurnText: () => forRules(turnTextRef.current),
    getPicked: () => dialogRef.current.picked,
    getRecentIncome: () => recentIncome(messagesRef.current, storeRef.current.finance),
    // Para respetar los títulos que el usuario puso entre comillas (los demás no pueden ser órdenes).
    getUserText: () => messagesRef.current.filter((m) => m.role === 'user').slice(-10).map((m) => forRules(m.text)).join('\n'),
  }), [])

  // ---------- Mensaje en vivo (streaming) ----------
  const flushLive = useCallback(() => {
    const live = liveRef.current
    if (!live) return
    live.frame = null
    patchMsg(live.id, { text: live.buf })
  }, [patchMsg])
  const liveToken = useCallback((delta, fields) => {
    let live = liveRef.current
    if (!live) {
      live = liveRef.current = { id: uid(), buf: '', frame: null }
      push({ id: live.id, role: 'assistant', ts: Date.now(), text: '', streaming: true, ...fields })
    }
    live.buf += delta
    if (live.frame == null) live.frame = raf(flushLive)
  }, [push, flushLive])
  // Cierra el mensaje en vivo. patch: campos finales (text, interrupted, sources…). remove: lo quita.
  const endLive = useCallback((patch = {}, remove = false) => {
    const live = liveRef.current
    if (!live) return null
    liveRef.current = null
    if (live.frame != null) caf(live.frame)
    const text = patch.text ?? live.buf
    if (remove || !text.trim()) setMessages((list) => list.filter((m) => m.id !== live.id))
    else patchMsg(live.id, { ...patch, text, streaming: false })
    return { id: live.id, text }
  }, [patchMsg])

  // Error o Detener con un mensaje a medias: se conserva lo recibido marcado como interrumpido.
  const failLive = useCallback((err, provider, extra = {}) => {
    const kept = endLive({ interrupted: true })
    if (err.kind === 'aborted') {
      if (!kept) push(newMsg('notice', { tone: 'info', text: tr('Detenido.'), provider }))
      return
    }
    push(newMsg('notice', { tone: 'error', text: err.message, provider, ...extra }))
  }, [endLive, push])

  // Ejecuta (o reanuda) el bucle con un proveedor concreto.
  // job: { provider, via, userText, userMsgId, history, resumed }
  // via: 'key' | 'proxy' (fijo todo el turno). resumed: sigue tras resolver una tarjeta.
  // (history: mensajes anteriores a este, para saber a qué se refiere «pásalo…» en modo Local).
  const run = useCallback(async (state, job) => {
    const controller = new AbortController()
    controllerRef.current = controller
    setBusy(true)
    const { provider, userText, userMsgId } = job
    turnTextRef.current = userText
    dialogRef.current.picked = '' // una elección hecha en Local nunca llega a un modelo
    let sawText = false // el usuario ya vio texto de este turno
    let fallback = null
    const adapter = adapterFor(provider)
    const s = settingsRef.current
    const route = routeFor(s, job)
    // Se decide una vez por mensaje; al seguir tras una tarjeta ya no toca.
    const name = nameForTurn(storeRef.current.name, { text: job.resumed ? '' : userText, history: job.resumed ? messagesRef.current : job.history, habits: storeRef.current.habits, today: toKey(new Date()) })
    let gotText = false
    let saidGeneral = false
    let liveIteration = null
    const onNotice = (text) => push(newMsg('notice', { tone: 'info', text, provider }))
    try {
      const out = await runToolLoop({
        state,
        call: (msgs, hooks) => callStreaming({
          adapter,
          streamState: streamStateRef.current,
          onNotice,
          opts: {
            ...route, system: buildSystemPrompt(new Date(), splitOf(storeRef.current.finance), provider === 'local' ? null : statsSnapshot(storeRef.current.stats.current()), provider === 'local' ? null : storeRef.current.diary, provider === 'local' ? null : job.resumed && name ? '' : name), messages: msgs, tools: TOOL_DEFS, signal: controller.signal, onToken: hooks.onToken,
            // env solo lo usa el modo Local (no sale del navegador; los proveedores de red lo ignoran).
            env: {
              userText, name: job.resumed ? '' : name || '', today: toKey(new Date()), dialog: dialogRef.current,
              tags: storeRef.current.finance?.tags || [],
              habits: storeRef.current.habits || [], currency: storeRef.current.finance?.currency,
              fixedIncomes: storeRef.current.finance?.fixedIncomes || [],
              fixedExpenses: storeRef.current.finance?.fixedExpenses || [],
              investments: (storeRef.current.investments?.investments.items || []).filter((i) => i.status === 'active').map((i) => ({ id: i.id, name: i.name })),
              debts: (storeRef.current.debts?.debts.items || []).filter((d) => debtStatus(d, storeRef.current.finance, toKey(new Date())).active).map((d) => ({ id: d.id, name: d.name })),
              recentIncome: recentIncome(job.history, storeRef.current.finance),
              recent: job.history || [],
              month: storeRef.current.stats.metrics.period.month,
              monthDue: storeRef.current.stats.metrics.due?.month || '',
              last: provider === 'local' ? lastMentioned(job.history || [], storeRef.current.habits || []) : [],
            },
          },
        }),
        // Local solo habla español: todo su turno, también los avisos de la tarjeta que prepara, va en español.
        execute: provider === 'local' ? (...a) => asIn('es', () => runner(...a)) : runner,
        onToken: (delta, iteration) => {
          if (liveIteration !== null && liveIteration !== iteration) endLive()
          liveIteration = iteration
          if (delta.trim()) sawText = true
          liveToken(delta, { provider })
        },
        onText: (raw, { streamed }) => {
          // Sin búsqueda en este turno: un enlace que no venga del usuario ni de fuentes ya mostradas no es de fiar.
          const text = provider === 'local' ? raw : keepKnownUrls(raw, [userText, ...(job.history || []).filter((m) => m.role === 'user').map((m) => m.text)].flatMap(urlsIn).concat((job.history || []).flatMap((m) => (m.sources || []).map((x) => x.url))))
          if (/sin fuente web verificada|without a verified web source/i.test(text)) saidGeneral = true
          if (text.trim()) gotText = sawText = true
          if (streamed) endLive({ text })
          else if (text) push(newMsg('assistant', { text, provider }))
          liveIteration = null
        },
      })
      endLive()
      if (out.type === 'await') {
        loopRef.current = { awaiting: out, results: new Map(out.proposals.map((p) => [p.toolUseId, null])), job }
        push(...out.proposals.map((p) => newMsg('proposal', { kind: p.proposal.kind, items: p.proposal.items, toolUseId: p.toolUseId, status: 'pending', resultText: '', provider })))
      } else if (out.type === 'limit') {
        push(newMsg('notice', { tone: 'info', text: tr('Dipas alcanzó el máximo de pasos para esta petición. Prueba a pedirlo en partes.'), provider }))
      } else if (out.stopReason === 'refusal') {
        push(newMsg('notice', { tone: 'info', text: tr('{short} no puede ayudar con esa solicitud.', { short: PROVIDERS[provider].short }), provider }))
      } else if (out.stopReason === 'max_tokens') {
        push(newMsg('notice', { tone: 'info', text: tr('La respuesta se cortó por ser demasiado larga.'), provider }))
      } else if (!gotText) {
        push(newMsg('notice', { tone: 'info', text: tr('Dipas no devolvió texto.'), provider }))
      } else if (job.plan && provider !== 'local' && !saidGeneral) push(newMsg('notice', { tone: 'info', text: tr(GENERAL_NOTE), provider }))
    } catch (e) {
      loopRef.current = null
      const err = e instanceof DipasError ? e : new DipasError('bad_response', tr('Ocurrió un error inesperado con Dipas.'))
      const next = controller.signal.aborted ? 'none' : afterFailure({ provider, kind: err.kind, sawText, resumed: job.resumed })
      if (next === 'local') {
        endLive({}, true)
        push(newMsg('notice', { tone: 'info', text: fallbackLine(err.kind), provider }))
        fallback = { ...job, provider: 'local', via: null, userMsgId: null }
      } else failLive(err, provider, next === 'offer' && userMsgId ? { retryOf: userMsgId } : {})
    } finally {
      if (controllerRef.current === controller) controllerRef.current = null
      setBusy(false)
    }
    // Respaldo solo para este turno: no cambia el motor elegido.
    if (fallback) return runRef.current({ messages: [{ role: 'user', text: userText }], iterations: 0 }, fallback)
  }, [push, runner, liveToken, endLive, failLive])
  runRef.current = run

  // Turno de búsqueda web: SOLO la pregunta del usuario va al proveedor, sin historial, sin datos de
  // la app y sin herramientas de escritura (el contenido web no puede disparar acciones).
  // job.routine: pidió una rutina; se presenta y se pregunta si agregarla. Si la búsqueda no da nada,
  // `job.fallback` sigue con un turno normal.
  // job.query: consulta propia de la app en lugar del mensaje (planes de mejora). Entonces solo valen fuentes
  // comprobadas, no se muestra nada hasta tenerlas y, si no hay, se dice que el plan es general.
  const runWeb = useCallback(async (job) => {
    const controller = new AbortController()
    controllerRef.current = controller
    setBusy(true)
    const { provider, userText } = job
    const s = settingsRef.current
    const fields = { provider, web: true }
    let failed = false
    try {
      const res = await webStreaming({
        adapter: adapterFor(provider),
        streamState: streamStateRef.current,
        onNotice: (text) => push(newMsg('notice', { tone: 'info', text, provider })),
        opts: {
          apiKey: s.keys[provider], model: s.models[provider], system: buildWebPrompt(new Date(), { listSources: provider === 'groq', routine: !!job.routine, plan: !!job.query }),
          query: job.query || userText, signal: controller.signal, onToken: job.query ? () => {} : (d) => liveToken(d, fields),
        },
      })
      const sources = job.query ? res.verified || res.sources : res.sources
      if (!sources.length || !res.text.trim()) {
        endLive({}, true)
        push(newMsg('notice', { tone: 'info', text: res.text.trim() ? tr('La búsqueda web no devolvió fuentes; no muestro contenido sin verificar.') : tr('La búsqueda web no devolvió resultados.'), provider }))
        failed = true
        return
      }
      const final = { text: keepKnownUrls(res.text, sources.map((x) => x.url)), web: true, sources, ...(res.entryHtml ? { searchHtml: res.entryHtml } : {}) }
      if (!endLive(final)) push(newMsg('assistant', { ...final, provider }))
      if (job.routine) push(newMsg('assistant', { text: tr(WEB_ROUTINE_ASK), provider }))
    } catch (e) {
      const err = e instanceof DipasError ? e : new DipasError('bad_response', tr('Respuesta inesperada.'))
      if (err.kind === 'aborted') failLive(err, provider)
      else {
        endLive({}, true) // sin fuentes verificadas no se deja texto web a medias
        push(newMsg('notice', { tone: job.fallback ? 'info' : 'error', text: webFailLine(err, provider), provider }))
        failed = true
      }
    } finally {
      const mine = controllerRef.current === controller
      if (mine) controllerRef.current = null
      setBusy(false)
      if (failed && job.query) push(newMsg('assistant', { text: tr(GENERAL_NOTE), provider }))
      if (failed && mine && job.fallback) job.fallback()
    }
  }, [push, liveToken, endLive, failLive])

  const hasPending = messages.some((m) => m.role === 'proposal' && m.status === 'pending')
  const engine = resolveEngine(settings)

  // opts: { web: buscar en la web, attach: 'audio' si se dictó }
  const send = useCallback((raw, opts = {}) => {
    const text = typeof raw === 'string' ? raw.trim() : ''
    if (!text) return { ok: false }
    const s = settingsRef.current
    if (controllerRef.current) return { ok: false }
    if (looksLikeKey(text)) return { ok: false, error: tr('Eso parece una clave API: no la envíes en el chat. Guárdala en Ajustes de Dipas.') }
    const { provider, via, ready, needsNotice } = resolveEngine(s)
    if (!ready) return { ok: false, error: tr('Primero guarda tu clave de {label} en Ajustes o elige el modo Local.', { label: PROVIDERS[provider].label }) }
    const history = messagesRef.current
    const attach = opts.attach === 'audio' ? { attach: 'audio' } : {}
    const pendingMsg = history.findLast((m) => m.role === 'proposal' && m.status === 'pending')
    if (pendingMsg) {
      // Con una tarjeta pendiente solo se aceptan correcciones de ESA tarjeta («pásalo para mañana»):
      // se interpretan aquí, sin red, y no guardan nada. La tarjeta corregida baja al final del chat.
      const fix = opts.web || text.length > 300 ? null : amendProposal(pendingMsg, text, { today: toKey(new Date()), habits: storeRef.current.habits || [] })
      if (!fix) return { ok: false, error: tr(PENDING_ERROR) }
      const card = { ...pendingMsg, ...(fix.items ? { items: fix.items } : {}) }
      setMessages((list) => [...list.filter((m) => m.id !== card.id), newMsg('user', { text, ...attach }), newMsg('assistant', { text: fix.text, provider }), card].slice(-MAX_MESSAGES))
      return { ok: true }
    }
    if (needsNotice) return { ok: false, error: tr('Antes de enviar, elige arriba: usar Gemini o usar Local.') }
    const truncated = text.length > MAX_INPUT
    const clean = text.slice(0, MAX_INPUT)
    // Una rutina se busca en la web si el motor puede, aunque el globo esté apagado.
    const asked = !!opts.web || wantsWeb(clean)
    const routine = wantsRoutine(forRules(clean))
    const sup = webSupport(provider, s.models[provider], via)
    // Un plan de mejora sale de la app (lib/plans.js) y, si el motor puede, se busca respaldo en la web.
    const plan = !asked && !routine && provider !== 'local' ? parsePlan(langOf() === 'es' ? clean : toSpanish(clean), new Date(), { habits: storeRef.current.habits || [], current: storeRef.current.stats.metrics.period.month }) : null
    const planned = plan && sup.ok ? planReport(storeRef.current.stats.current(), plan) : null
    const web = asked || (routine && sup.ok)
    const userMsg = newMsg('user', { text: clean, ...attach, ...(truncated ? { truncated: true } : {}), ...(web ? { web: true } : {}) })
    push(userMsg)
    loopRef.current = null
    const normal = () => run({ messages: buildContext(history, routine ? clean + NO_WEB_NOTE : clean), iterations: 0 }, { provider, via, userText: clean, userMsgId: userMsg.id, history, plan: !!plan })
    if (planned?.areas?.length) {
      push(newMsg('assistant', { text: formatPlan(planned, { note: false }), provider }))
      runWeb({ provider, userText: clean, query: planQuery(planned.temas) })
      return { ok: true, truncated }
    }
    if (web && sup.ok) {
      runWeb({ provider, userText: clean, routine, fallback: routine ? normal : null })
      return { ok: true, truncated }
    }
    if (web && (!routine || provider !== 'local')) push(newMsg('notice', { tone: 'info', text: sup.line, provider }))
    if (!web || routine) normal()
    return { ok: true, truncated }
  }, [push, run, runWeb])

  // Turno con un archivo (media/turns.js). Sin respaldo a Local, que no puede oír ni ver: si falla se dice y el archivo
  // sigue en el panel para reintentar. -> { ok, value } | { ok: false, error }
  const mediaTurn = useCallback(async (kind, work) => {
    const s = settingsRef.current
    const { provider, via, ready, needsNotice } = resolveEngine(s)
    const sup = mediaSupport(provider)
    if (controllerRef.current) return { ok: false }
    if (!sup.ok) return { ok: false, error: sup.line }
    if (!ready) return { ok: false, error: tr('Primero guarda tu clave de Gemini en Ajustes.') }
    // El aviso de la foto de comida dice por sí solo qué se envía y a quién: no exige aceptar antes el del chat.
    if ((needsNotice && kind !== 'food') || !s[`${kind}Ok`]) return { ok: false, error: tr('Antes de enviar, acepta el aviso de privacidad.') }
    const controller = new AbortController()
    controllerRef.current = controller
    setBusy(true)
    try {
      const value = await work({ ...routeFor(s, { provider, via }), signal: controller.signal })
      return controller.signal.aborted ? { ok: false } : { ok: true, value, provider }
    } catch (e) {
      if (controller.signal.aborted) return { ok: false }
      if (e instanceof MediaError) return { ok: false, error: e.message }
      if (kind === 'food') return { ok: false, error: mediaFailLine(e, 'image', via) } // no es un mensaje del chat
      push(newMsg('notice', { tone: 'error', text: mediaFailLine(e, kind, via), provider }))
      return { ok: false }
    } finally {
      if (controllerRef.current === controller) controllerRef.current = null
      setBusy(false)
    }
  }, [push])

  // Voz: se transcribe y sigue como un mensaje escrito. Si no se pudo enviar, devuelve `text` para no perderlo.
  const sendAudio = useCallback(async (blob, opts = {}) => {
    const r = await mediaTurn('audio', async (o) => transcribe(o, await prepareAudio(blob)))
    if (!r.ok) return r
    const sent = send(r.value, { ...opts, attach: 'audio' })
    return sent.ok ? sent : { ...sent, text: r.value }
  }, [mediaTurn, send])

  // Foto de un horario: el turno acaba en la tarjeta (al confirmarla no se vuelve a llamar al modelo).
  const sendImage = useCallback(async (blob, caption = '') => {
    if (messagesRef.current.some((m) => m.role === 'proposal' && m.status === 'pending')) return { ok: false, error: tr('Confirma o cancela la propuesta antes de enviar una foto.') }
    const note = String(caption).trim().slice(0, 500)
    if (looksLikeKey(note)) return { ok: false, error: tr('Eso parece una clave API: no la envíes en el chat. Guárdala en Ajustes de Dipas.') }
    const r = await mediaTurn('image', (o) => readPhoto(o, blob, note))
    if (!r.ok) return r
    const { provider } = r
    const out = readSchedule(r.value, storeRef.current.habits || [], toKey(new Date()))
    loopRef.current = null
    push(
      newMsg('user', { text: note || tr('Lee este horario'), attach: 'image' }),
      newMsg('assistant', { text: out.text, provider }),
      ...(out.type === 'proposal' ? [newMsg('proposal', { kind: 'folders', items: out.proposal.items, toolUseId: 'foto', status: 'pending', resultText: '', provider })] : []),
    )
    return { ok: true }
  }, [mediaTurn, push])

  // Foto de una comida o etiqueta, desde Alimentación: solo devuelve un borrador para revisar. No pasa por el chat ni se guarda.
  const estimateFood = useCallback(async (blob, note = '') => {
    if (looksLikeKey(String(note).trim())) return { ok: false, error: tr('Eso parece una clave API: no la envíes en el chat. Guárdala en Ajustes de Dipas.') }
    return mediaTurn('food', (o) => estimateMeal(o, blob, note))
  }, [mediaTurn])

  // «Reintentar en modo local»: SOLO al pulsar el botón; no cambia el proveedor elegido.
  const retryLocal = useCallback((noticeId) => {
    if (controllerRef.current) return { ok: false }
    const list = messagesRef.current
    if (list.some((m) => m.role === 'proposal' && m.status === 'pending')) return { ok: false, error: tr(PENDING_ERROR) }
    const notice = list.find((m) => m.id === noticeId)
    const user = notice?.retryOf && list.find((m) => m.id === notice.retryOf && m.role === 'user')
    if (!notice || notice.retryUsed || !user) return { ok: false }
    patchMsg(noticeId, { retryUsed: true })
    loopRef.current = null
    run({ messages: [{ role: 'user', text: user.text }], iterations: 0 }, { provider: 'local', userText: user.text, userMsgId: null, history: list.slice(0, list.indexOf(user)) })
    return { ok: true }
  }, [patchMsg, run])

  const stop = useCallback(() => controllerRef.current?.abort(), [])

  // Efecto previsto de un ingreso, un gasto o el borrado de un gasto fijo (para la tarjeta), con los
  // datos actuales de Finanzas. kind: el de la tarjeta.
  const preview = useCallback((item, kind) => {
    if (kind === 'stats') return statsPreview(storeRef.current.stats.current(), item)
    const finance = storeRef.current.finance
    const investments = storeRef.current.investments?.investments
    if (kind === 'food' || kind === 'foodbase') return storeRef.current.food ? foodCard(item, kind, storeRef.current.food.food, toKey(new Date())) : null // item: todos los de la tarjeta
    if (kind === 'goal') return goalCard(item, { goals: storeRef.current.goals.goals, habits: storeRef.current.habits, today: toKey(new Date()), finance })
    if (kind === 'debt') return finance ? paymentCard(item, storeRef.current.debts?.debts, finance, toKey(new Date())) : null
    if (item?.type === 'debt') return null
    if (kind === 'investment') return finance ? closeCardPreview(item, investments, finance) : null
    if (!finance || !(item?.amount > 0)) return null
    try {
      if (kind === 'expense') return expensePreview(finance, toKey(new Date()), item)
      if (kind === 'delete_fixed') return fixedDeletePreview(finance, toKey(new Date()), item)
      return item.type === 'fixed' ? fixedPreview(finance, toKey(new Date()), item) : { ...incomePreview(finance, toKey(new Date()), item), ...(item.investmentId ? { investment: returnPreview(item, investments, finance, toKey(new Date())) } : {}) }
    } catch {
      return null
    }
  }, [])

  // Cambios hechos en la propia tarjeta (casillas, nombre, monto): solo mientras está pendiente.
  const editProposal = useCallback((id, items) => {
    setMessages((list) => list.map((m) => (m.id === id && m.role === 'proposal' && m.status === 'pending' ? { ...m, items } : m)))
  }, [])

  const resolveProposal = useCallback((id, confirm, items) => {
    const msg = messagesRef.current.find((m) => m.id === id)
    if (!msg || msg.role !== 'proposal' || msg.status !== 'pending' || resolvedRef.current.has(id)) return { ok: false }
    let content
    let resultText
    let status = 'confirmed'
    if (confirm) {
      const proposal = { kind: msg.kind, items: items || msg.items }
      const today = toKey(new Date())
      if (!proposal.items.some((i) => i.include)) return { ok: false, error: tr('No hay nada marcado.') }
      if (msg.kind === 'delete') {
        // Revalida al confirmar: solo se borra lo que sigue existiendo (deleteHabit, el mismo de la app).
        const { ids, summary } = deleteOps(proposal, storeRef.current.habits)
        resolvedRef.current.add(id)
        for (const hid of ids) storeRef.current.deleteHabit(hid)
        const names = summary.deleted.map((d) => quoted(d.name)).join(', ')
        resultText = ids.length ? (summary.missing.length ? tr('Eliminado: {names}. Ya no existía: {x}.', { names, x: summary.missing.map((n) => quoted(n)).join(', ') }) : tr('Eliminado: {names}.', { names })) : tr('No se eliminó nada: ya no existía.')
        content = { estado: 'confirmado', tipo: 'delete', ...summary }
      } else if (msg.kind === 'delete_fixed') {
        // Misma acción que la papelera de Finanzas › Gastos fijos: el historial no se toca.
        const { ids, summary } = deleteFixedOps(proposal, storeRef.current.finance, today)
        resolvedRef.current.add(id)
        for (const rid of ids) storeRef.current.deleteFixedExpense(rid)
        const q = (list) => list.map((n) => quoted(n)).join(', ')
        resultText = [
          ids.length ? tr('Gasto fijo eliminado: {fijoseliminados}.', { fijoseliminados: q(summary.fijos_eliminados) }) : tr('No se borró nada.'),
          summary.ya_no_existian.length && tr('Ya no existía: {yanoexistian}.', { yanoexistian: q(summary.ya_no_existian) }),
          summary.cambiaron.length && tr('Cambió desde la propuesta: ahora es {cambiaron}.', { cambiaron: q(summary.cambiaron) }),
        ].filter(Boolean).join(' ')
        if (!ids.length) status = 'cancelled'
        content = { estado: ids.length ? 'confirmado' : 'sin_cambios', tipo: 'delete_fixed', ...summary }
      } else if (msg.kind === 'expense') {
        // Misma acción que Finanzas › Gasto.
        let res
        try {
          res = expenseOps(proposal, storeRef.current.finance, today)
        } catch (e) {
          return { ok: false, error: e.message }
        }
        const saved = storeRef.current.saveExpense(res.expense)
        if (saved?.ok === false) return { ok: false, error: saved.error } // año archivado, o sin moneda principal
        resolvedRef.current.add(id)
        const g = res.summary.gasto
        resultText = g.date === today ? tr('Registrado: −{amounttext} · {description} · {block}{x} · hoy.', { amounttext: g.amount_text, description: g.description, block: g.block, x: g.tag ? ` · ${g.tag}` : '' }) : tr('Registrado: −{amounttext} · {description} · {block}{x} · {date}.', { amounttext: g.amount_text, description: g.description, block: g.block, x: g.tag ? ` · ${g.tag}` : '', date: fmtOnceLong(g.date) })
        content = { estado: 'confirmado', tipo: 'expense', ...res.summary }
      } else if (msg.kind === 'income') {
        // Misma acción que Finanzas › Ingreso extra: el disponible, el presupuesto y el historial se
        // recalculan solos con el código de Finanzas.
        let res
        try {
          res = incomeOps(proposal, storeRef.current.finance, today, storeRef.current.investments?.investments)
        } catch (e) {
          return { ok: false, error: e.message }
        }
        const saved = storeRef.current.saveExtra(res.extra)
        if (saved?.ok === false) return { ok: false, error: saved.error }
        resolvedRef.current.add(id)
        const r = res.summary.registrado
        resultText = r.date === today ? r.inversion ? tr('Registrado: +{amounttext} · {description} · hoy · retorno de «{inversion}».', { amounttext: r.amount_text, description: r.description, inversion: r.inversion }) : tr('Registrado: +{amounttext} · {description} · hoy.', { amounttext: r.amount_text, description: r.description }) : r.inversion ? tr('Registrado: +{amounttext} · {description} · {date} · retorno de «{inversion}».', { amounttext: r.amount_text, description: r.description, date: fmtOnceLong(r.date), inversion: r.inversion }) : tr('Registrado: +{amounttext} · {description} · {date}.', { amounttext: r.amount_text, description: r.description, date: fmtOnceLong(r.date) })
        content = { estado: 'confirmado', tipo: 'income', ...res.summary }
      } else if (msg.kind === 'finance') {
        // Se valida todo antes de guardar nada; se usan las mismas acciones que Finanzas y Hábitos.
        let res
        try {
          res = financeOps(proposal, storeRef.current.finance, storeRef.current.habits, today)
        } catch (e) {
          return { ok: false, error: tr('No se pudo aplicar: {message}', { message: e.message }) }
        }
        // Primero el movimiento: es lo único que puede rechazar la fecha, y así no queda nada a medias.
        // La deuda va antes y se retira si lo demás no se pudo guardar.
        const owed = res.debt && storeRef.current.debts.create(res.debt)
        if (owed && !owed.ok) return { ok: false, error: owed.error }
        for (const [save, x] of [[storeRef.current.saveExtra, res.extra], [storeRef.current.saveFixedIncome, res.rule]]) {
          const saved = x && save(x)
          if (saved?.ok === false) {
            if (owed) storeRef.current.debts.remove(owed.id)
            return { ok: false, error: saved.error }
          }
        }
        resolvedRef.current.add(id)
        if (res.events.length) storeRef.current.saveHabits(res.events)
        resultText = tr('Guardado: {done}.', { done: res.done.join('; ') })
        content = { estado: 'confirmado', tipo: 'finance', aplicado: res.done, desmarcado: proposal.items.filter((i) => !i.include).map((i) => i.title || i.name || i.description) }
      } else if (msg.kind === 'goal') {
        // Misma acción que Hábitos › Metas › Crear meta.
        const { goals, habits, finance } = storeRef.current
        let draft
        try { draft = goalOps(proposal, { goals: goals.goals, habits, today, finance }) } catch (e) { return { ok: false, error: e.message } }
        const r = goals.create(draft, habits)
        if (!r.ok) return { ok: false, error: r.error }
        resolvedRef.current.add(id)
        resultText = tr('Meta creada: «{title}», hasta el {targetDate}.', { title: draft.title, targetDate: fmtOnceLong(draft.targetDate) })
        content = { estado: 'confirmado', tipo: 'goal', meta_creada: { titulo: draft.title, detalle: goalText(proposal.items[0]), fecha_limite: draft.targetDate } }
      } else if (msg.kind === 'food' || msg.kind === 'foodbase') {
        // Mismas acciones que Hábitos › Alimentación.
        const { food } = storeRef.current
        const base = msg.kind === 'foodbase'
        let ops
        try { ops = foodOps({ kind: msg.kind, items: proposal.items }, food.food, today) } catch (e) { return { ok: false, error: e.message } }
        const r = base ? food.setBase(ops) : food.addItems(today, ops)
        if (!r.ok) return { ok: false, error: r.error }
        resolvedRef.current.add(id)
        resultText = base
          ? [ops.weight != null && tr('Peso: {kg} kg.', { kg: fmtDec(ops.weight) }), ops.goal && tr('Objetivo: {goal}.', { goal: goalName(ops.goal) })].filter(Boolean).join(' ')
          : trn(ops.length, 'Registrado en Alimentación: {names}.', 'Registrados en Alimentación: {names}.', { names: ops.map((i) => i.name).join(', ') })
        content = { estado: 'confirmado', tipo: msg.kind, alimentacion: confirmedText(msg.kind, proposal.items), ...(base ? {} : { hoy: foodToday({ ...food.food, days: { ...food.food.days, [today]: { items: [...(food.food.days[today]?.items || []), ...ops] } } }, today) }) }
      } else if (msg.kind === 'debt') {
        // Misma acción que Deudas › Registrar abono: guarda un gasto y la deuda se recalcula.
        const { debts, finance } = storeRef.current
        const item = proposal.items[0]
        let abono // el texto se arma antes de guardar: después ya nada puede fallar
        try {
          const res = paymentOps(proposal, debts.debts, finance, today)
          const { after } = paymentCard(item, debts.debts, finance, today)
          abono = { deuda: item.name, monto: formatMoney(item.amount, item.currency), resumen: leftText(after), ...(after.next ? { proximo_pago: after.next.date } : {}) }
          const r = debts.pay(res.id, res.input)
          if (!r.ok) return { ok: false, error: r.error }
        } catch (e) {
          return { ok: false, error: e.message }
        }
        resolvedRef.current.add(id)
        resultText = tr('Abono de {monto} a «{deuda}». {resumen}.', { monto: abono.monto, deuda: abono.deuda, resumen: abono.resumen })
        content = { estado: 'confirmado', tipo: 'debt', abono }
      } else if (msg.kind === 'investment') {
        // Misma acción que Inversiones › Terminar inversión.
        let res
        try {
          res = closeOps(proposal, storeRef.current.investments.investments, storeRef.current.finance, today)
        } catch (e) {
          return { ok: false, error: e.message }
        }
        const r = storeRef.current.investments.close(res.id, { date: res.date, sale: { amount: res.proceeds } })
        if (!r.ok) return { ok: false, error: r.error }
        resolvedRef.current.add(id)
        const end = { nombre: proposal.items[0].name, resultado: investmentResult(r.final.result, storeRef.current.finance.currency) }
        resultText = tr('«{nombre}» terminada. {resultado}.', { nombre: end.nombre, resultado: end.resultado })
        content = { estado: 'confirmado', tipo: 'investment', inversion_terminada: end }
      } else if (msg.kind === 'stats') {
        // Mismas acciones que Estadísticas: se calcula todo de nuevo al confirmar.
        const item = proposal.items[0]
        const api = storeRef.current.stats
        const r = item.type === 'day' ? api.setDay(item.day) : (item.scope === 'finance' ? api.closeFinance : api.close)(item.month, { force: item.recalc })
        if (!r.ok) return r
        resolvedRef.current.add(id)
        if (item.type === 'day') {
          const p = periodAt(today, r.stats)
          resultText = tr('Tu mes cierra el {day}.', { day: closingDayText(item.day) })
          content = { estado: 'confirmado', tipo: 'stats', dia_de_cierre: closingDayText(item.day), periodo_en_curso: { mes: p.month, desde: p.start, hasta: p.end } }
        } else {
          const c = r.closing
          resultText = c.recalculatedAt ? item.scope ? tr('Recalculado: {month} en Finanzas, {pct} %.', { month: monthName(c.month), pct: c.pct }) : tr('Recalculado: {month}, {pct} %.', { month: monthName(c.month), pct: c.pct }) : item.scope ? tr('Cerrado: {month} en Finanzas, {pct} %.', { month: monthName(c.month), pct: c.pct }) : tr('Cerrado: {month}, {pct} %.', { month: monthName(c.month), pct: c.pct })
          content = { estado: 'confirmado', tipo: 'stats', mes_cerrado: { mes: c.month, porcentaje: c.pct, rango: rangeOf(c.pct).phrase, racha: c.streak, ...(item.scope ? { alcance: 'finanzas' } : {}), ...(c.recalculatedAt ? { recalculado: true } : {}) } }
        }
      } else if (msg.kind === 'folders' || msg.kind === 'timer') {
        let res
        try {
          res = msg.kind === 'folders' ? folderOps(proposal, storeRef.current.habits, today) : timerOps(proposal, storeRef.current.habits, today)
        } catch (e) {
          return { ok: false, error: tr('No se pudo aplicar: {message}', { message: e.message }) }
        }
        resolvedRef.current.add(id)
        storeRef.current.saveHabits(res.ops)
        // Confirmar es un toque del usuario: aquí sí se puede desbloquear el audio de la alarma.
        if (res.start) storeRef.current.startTimer(res.start.id, res.start.seconds)
        const { carpetas_creadas: made, carpetas_ampliadas: grown, temporizador: t } = res.summary
        resultText = t ? (t.en_marcha ? tr('«{actividad}»: temporizador de {duracion}, en marcha.', { actividad: t.actividad, duracion: t.duracion }) : tr('«{actividad}»: temporizador de {duracion}.', { actividad: t.actividad, duracion: t.duracion })) : tr('Carpetas: {x}.', { x: [made.length && trn(made.length, '{n} creada', '{n} creadas'), grown.length && trn(grown.length, '{n} ampliada', '{n} ampliadas')].filter(Boolean).join(', ') })
        content = { estado: 'confirmado', tipo: msg.kind, ...res.summary }
      } else if (msg.kind === 'rename' || msg.kind === 'move') {
        // saveHabits con id: cambia solo el nombre, o la fecha/días; historial y color se conservan.
        let res
        try {
          res = msg.kind === 'rename' ? renameOps(proposal, storeRef.current.habits, today) : moveOps(proposal, storeRef.current.habits, today)
        } catch (e) {
          return { ok: false, error: tr('No se pudo aplicar: {message}', { message: e.message }) }
        }
        resolvedRef.current.add(id)
        storeRef.current.saveHabits(res.ops)
        const { renombrado, movido } = res.summary
        resultText = renombrado ? tr('Renombrado: «{antes}» → «{ahora}».', { antes: renombrado.antes, ahora: renombrado.ahora }) : tr('Movido: {x}.', { x: movido.map((m) => `${quoted(m.nombre)} → ${m.ahora}`).join('; ') })
        content = { estado: 'confirmado', tipo: msg.kind, ...res.summary }
      } else {
        let res
        try {
          res = proposalOps(proposal, storeRef.current.habits, today)
        } catch (e) {
          return { ok: false, error: tr('No se pudo aplicar: {message}', { message: e.message }) }
        }
        if (!res.ops.length) return { ok: false, error: tr('No hay nada marcado.') }
        resolvedRef.current.add(id)
        storeRef.current.saveHabits(res.ops)
        const s = res.summary
        resultText = msg.kind === 'events'
          ? tr('Agendado: {length} evento(s).', { length: s.scheduled.length })
          : (s.skipped.length ? tr('Hábitos: {length} creado(s), {length2} actualizado(s), {length3} omitido(s).', { length: s.created.length, length2: s.updated.length, length3: s.skipped.length }) : tr('Hábitos: {length} creado(s), {length2} actualizado(s).', { length: s.created.length, length2: s.updated.length }))
        content = { estado: 'confirmado', ...s }
      }
      patchMsg(id, { status, items: proposal.items, resultText })
    } else {
      resolvedRef.current.add(id)
      const what = msg.kind === 'delete' || msg.kind === 'delete_fixed' ? tr('no se borró nada') : ['rename', 'move', 'stats'].includes(msg.kind) ? tr('no se cambió nada') : tr('no se guardó nada')
      resultText = tr('Cancelado: {what}.', { what })
      content = { estado: 'cancelado', tipo: msg.kind, mensaje: `El usuario canceló la propuesta; ${what}.` }
      patchMsg(id, { status: 'cancelled', resultText })
    }
    const loop = loopRef.current
    if (loop && loop.results.has(msg.toolUseId)) {
      loop.results.set(msg.toolUseId, content)
      if ([...loop.results.values()].every((v) => v !== null)) {
        loopRef.current = null
        const results = [...loop.results.entries()].map(([toolUseId, c]) => ({ toolUseId, content: c }))
        // Si mientras tanto eligió otro motor, no se envía nada más al anterior: la tarjeta ya quedó resuelta.
        const now = resolveEngine(settingsRef.current).provider
        if (loop.job.provider === 'local' || loop.job.provider === now) run(resumeState(loop.awaiting, results), { ...loop.job, resumed: true })
      }
    }
    return { ok: true }
  }, [patchMsg, run])

  const clear = useCallback(() => {
    controllerRef.current?.abort()
    loopRef.current = null
    dialogRef.current = { state: null }
    if (liveRef.current?.frame != null) caf(liveRef.current.frame)
    liveRef.current = null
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
    send,
    sendAudio,
    sendImage,
    estimateFood,
    acceptMedia,
    retryLocal,
    stop,
    resolveProposal,
    editProposal,
    preview,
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
