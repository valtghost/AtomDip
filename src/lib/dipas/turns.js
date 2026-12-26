// Lo que hace Dipas en un turno: hablar con el motor, ejecutar herramientas y aplicar las tarjetas. Aparte de useDipas.js porque pesa casi la mitad de
// la app y solo hace falta al abrir el chat (components/later.jsx lo descarga con el panel) o al estimar una comida con foto.
import { flushSync } from 'react-dom'
import { toKey } from '../dates.js'
import { uid } from '../habits.js'
import { callStreaming, resumeState, runToolLoop, webStreaming } from './client.js'
import { forRules, toSpanish } from './english.js'
import { nameForTurn } from './name.js'
import { buildSystemPrompt, buildWebPrompt } from './prompt.js'
import { createToolRunner, isDuplicateExtra, deleteFixedOps, deleteOps, expenseOps, financeOps, folderOps, incomeOps, moveOps, proposalOps, renameOps, timerOps, TOOL_DEFS } from './tools.js'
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
import { applyOperation, goalTargets, operationRows, operationText } from './operating.js'
import { decide, DONE_NOW, REPEATED, newMeter, PHOTO_ID, signature, trustedTurn } from './policy.js'
import { canUndo, remember, snapshot, undo as undoSaved } from '../undo.js'
import { formatPlan } from './local/format.js'
import { closingDayText, monthName, periodAt, rangeOf } from '../stats.js'
import { expensePreview, fixedDeletePreview, recentIncome } from './spending.js'
import { splitOf } from '../budgetSplit.js'
import { fmtOnceLong } from '../habits.js'
import { buildContext, looksLikeKey, MAX_INPUT, MAX_MESSAGES } from './history.js'
import { afterFailure, fallbackLine, resolveEngine, routeFor } from './engine.js'
import { adapterFor, DipasError, mediaSupport, PROVIDERS, webFailLine, webSupport } from './providers/index.js'
import { fold } from './local/text.js'
import { wantsRoutine } from './local/routine.js'
import { lastMentioned } from './local/context.js'
import { amendProposal } from './local/amend.js'
import { prepareAudio } from './media/audio.js'
import { readSchedule } from './media/schedule.js'
import { estimateMeal, mediaFailLine, readPhoto, transcribe } from './media/turns.js'
import { MediaError } from './media/files.js'
import { asIn, fmtDec, langOf, m, tr, trn, quoted } from '../i18n.js'

// Petición inequívoca de buscar en la web dentro del propio mensaje (además del botón Web).
export const WEB_REQUEST = /\b(?:busca(?:me)?|buscar|investiga|consulta)\s+(?:en\s+)?(?:internet|la\s+web|google)\b|\b(?:en|de)\s+internet\b/
export const wantsWeb = (text) => WEB_REQUEST.test(fold(forRules(String(text || ''))))

// Agrupa los trozos que llegan por streaming y los pinta como mucho una vez por fotograma.
const raf = (fn) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(fn) : setTimeout(fn, 16))
const caf = (id) => (typeof cancelAnimationFrame === 'function' ? cancelAnimationFrame(id) : clearTimeout(id))

const PENDING_ERROR = m('Confirma o cancela la propuesta antes de seguir (o corrígela, p. ej. «pásalo para mañana»).')

// Tras presentar una rutina de la web. El «sí» va en un turno normal, sin web y con herramientas.
const WEB_ROUTINE_ASK = m('¿La agrego como carpetas, una por día, con sus ejercicios o pasos dentro? Responde «sí» y te muestro una tarjeta para confirmar.')
const NO_WEB_NOTE = '\n\n[Nota de AtomDip: en este turno no hay búsqueda web.]'

// Consulta web de un plan: temas genéricos escritos en código (lib/plans.js). Nunca lleva el mensaje del usuario,
// nombres de sus hábitos, meses ni cifras.
export const planQuery = (topics) => tr('Consejos prácticos con respaldo de fuentes confiables sobre: {topics}. Indica qué principio de cambio de conducta respalda cada uno.', { topics: topics.join(tr('; y ')) })

const newMsg = (role, fields) => ({ id: uid(), role, ts: Date.now(), ...fields })

// ctx: las referencias y acciones de useDipas (viven allí: sobreviven a esta descarga). store: ver useDipas.
export function createTurns({ storeRef, settingsRef, messagesRef, controllerRef, loopRef, resolvedRef, dialogRef, liveRef, setMessages, setBusy, push, patchMsg }) {
  const streamStateRef = { current: { disabled: false } } // tras un fallo de streaming del navegador
  const turnTextRef = { current: '' } // mensaje del usuario del turno en curso
  const runner = createToolRunner({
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
  })

  // ---------- Mensaje en vivo (streaming) ----------
  const flushLive = () => {
    const live = liveRef.current
    if (!live) return
    live.frame = null
    patchMsg(live.id, { text: live.buf })
  }
  const liveToken = (delta, fields) => {
    let live = liveRef.current
    if (!live) {
      live = liveRef.current = { id: uid(), buf: '', frame: null }
      push({ id: live.id, role: 'assistant', ts: Date.now(), text: '', streaming: true, ...fields })
    }
    live.buf += delta
    if (live.frame == null) live.frame = raf(flushLive)
  }
  // Cierra el mensaje en vivo. patch: campos finales (text, interrupted, sources…). remove: lo quita.
  const endLive = (patch = {}, remove = false) => {
    const live = liveRef.current
    if (!live) return null
    liveRef.current = null
    if (live.frame != null) caf(live.frame)
    const text = patch.text ?? live.buf
    if (remove || !text.trim()) setMessages((list) => list.filter((m) => m.id !== live.id))
    else patchMsg(live.id, { ...patch, text, streaming: false })
    return { id: live.id, text }
  }

  // Error o Detener con un mensaje a medias: se conserva lo recibido marcado como interrumpido.
  const failLive = (err, provider, extra = {}) => {
    const kept = endLive({ interrupted: true })
    if (err.kind === 'aborted') {
      if (!kept) push(newMsg('notice', { tone: 'info', text: tr('Detenido.'), provider }))
      return
    }
    push(newMsg('notice', { tone: 'error', text: err.message, provider, ...extra }))
  }

  // Ejecuta (o reanuda) el bucle con un proveedor concreto.
  // job: { provider, via, userText, userMsgId, history, resumed, turn, trusted, meter }
  // turn: el mensaje que lo pidió · trusted: todo lo escribió el usuario · meter: lo que ya lleva este mensaje (policy.js).
  // via: 'key' | 'proxy' (fijo todo el turno). resumed: sigue tras resolver una tarjeta.
  // (history: mensajes anteriores a este, para saber a qué se refiere «pásalo…» en modo Local).
  const run = async (state, job) => {
    const controller = new AbortController()
    controllerRef.current = controller
    setBusy(true)
    const { provider, userText, userMsgId } = job
    turnTextRef.current = userText
    dialogRef.current.picked = '' // una elección hecha en Local nunca llega a un modelo
    let sawText = false // el usuario ya vio texto de este turno
    let fallback = null
    let next = null // todo se hizo directo: el turno sigue sin esperar al usuario
    const said = [] // textos de esta vuelta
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
              allInvestments: (storeRef.current.investments?.investments.items || []).map((i) => ({ id: i.id, name: i.name })),
              goals: goalTargets(storeRef.current.goals?.goals, toKey(new Date())),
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
          else if (text) { const x = newMsg('assistant', { text, provider }); said.push(x); push(x) }
          liveIteration = null
        },
      })
      endLive()
      if (out.type === 'await') {
        const loop = loopRef.current = { awaiting: out, results: new Map(out.proposals.map((p) => [p.toolUseId, null])), job }
        const cards = settle(out.proposals, loop, provider)
        const open = cards.some((c) => c.status === 'pending')
        // Local dice «revisa la tarjeta y confirma» antes de saber si hará falta: si no la hay, sobra.
        const spare = provider === 'local' && !open ? said.filter((x) => /tarjeta|confirma/i.test(x.text)).map((x) => x.id) : []
        if (spare.length) setMessages((list) => list.filter((x) => !spare.includes(x.id)))
        push(...cards)
        if (!open) { loopRef.current = null; next = resumeState(out, [...loop.results].map(([toolUseId, content]) => ({ toolUseId, content }))) }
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
      const plan = controller.signal.aborted ? 'none' : afterFailure({ provider, kind: err.kind, sawText, resumed: job.resumed })
      if (plan === 'local') {
        endLive({}, true)
        push(newMsg('notice', { tone: 'info', text: fallbackLine(err.kind), provider }))
        fallback = { ...job, provider: 'local', via: null, userMsgId: null }
      } else failLive(err, provider, plan === 'offer' && userMsgId ? { retryOf: userMsgId } : {})
    } finally {
      if (controllerRef.current === controller) controllerRef.current = null
      setBusy(false)
    }
    // Respaldo solo para este turno: no cambia el motor elegido.
    if (fallback) return run({ messages: [{ role: 'user', text: userText }], iterations: 0 }, fallback)
    if (next) return run(next, { ...job, resumed: true })
  }

  // ---------- Acciones directas ----------
  // React aplica los cambios al momento: así lo guardado antes y después de la acción es justo lo que ella cambió.
  const now = (fn) => { let r; flushSync(() => { r = fn() }); return r }
  // Dudas que dependen de lo guardado: algo igual ya registrado, un pago fijo parecido, un salto de peso.
  const doubtful = ({ kind, items }) => {
    const { finance, food, habits } = storeRef.current
    const today = toKey(new Date())
    try {
      if (kind === 'expense') return expensePreview(finance, today, items[0]).twice
      if (kind === 'income') return isDuplicateExtra(finance, items[0])
      if (kind === 'finance') return items.some((i) => (i.type === 'extra' && isDuplicateExtra(finance, i)) || (i.type === 'fixed' && fixedPreview(finance, today, i)?.second))
      if (kind === 'food' || kind === 'foodbase') { const c = foodCard(items, kind, food.food, today); return !!(c.error || c.jump) }
      if (kind === 'timer') return items.some((i) => i.start && i.id && storeRef.current.timerRuns?.[i.id])
      if (kind === 'events') return items.some((i) => habits.some((h) => h.freq.type === 'once' && h.freq.date === i.date && h.name.toLowerCase() === i.title.toLowerCase()))
    } catch { return true }
    return false
  }
  // Las tarjetas de una respuesta: las que la app permite se hacen ya y llegan resueltas, con «Deshacer»; las demás esperan al usuario.
  const settle = (proposals, loop, provider) => {
    const { job, results } = loop
    const past = messagesRef.current.filter((x) => x.role === 'proposal' && x.turn && x.turn === job.turn)
    const plan = decide(proposals, { trusted: job.trusted === true, limit: settingsRef.current.limit, meter: job.meter, doubtful })
    return proposals.flatMap(({ toolUseId, proposal }, n) => {
      const card = newMsg('proposal', { kind: proposal.kind, items: proposal.items, toolUseId, status: 'pending', resultText: '', provider, ...(job.turn ? { turn: job.turn } : {}) })
      if (plan[n].repeated || past.some((x) => x.toolUseId === toolUseId && signature(x) === signature(proposal))) {
        if (!proposals.slice(0, n).some((p) => p.toolUseId === toolUseId)) results.set(toolUseId, REPEATED)
        return []
      }
      const wait = [{ ...card, ...(plan[n].why ? { why: plan[n].why } : {}) }]
      if (!plan[n].direct) return wait
      now(() => {}) // lo pendiente de guardar no es de esta acción
      const before = snapshot()
      const r = now(() => applyCard(card, card.items))
      if (!r.ok) return wait // no se pudo: la tarjeta queda para revisarla
      now(() => {}) // lo que se recalcula después (cargos de un pago fijo)
      const today = toKey(new Date())
      remember(card.id, before, { today, timer: r.started || '' })
      results.set(toolUseId, { ...r.content, sin_confirmar: DONE_NOW })
      return [{ ...card, status: r.status, items: r.items, resultText: r.resultText, direct: true }]
    })
  }
  const undo = (id) => {
    const card = messagesRef.current.find((x) => x.id === id)
    if (!card?.direct || card.status !== 'confirmed') return { ok: false }
    if (controllerRef.current) return { ok: false, error: tr('Espera a que Dipas termine.') }
    now(() => {})
    const r = now(() => undoSaved(id, { today: toKey(new Date()) }))
    if (!r.ok) return r
    storeRef.current.release?.(r.gone, r.timer) // lo que colgaba de un hábito que ya no existe
    patchMsg(id, { status: 'undone', resultText: `${card.resultText} ${tr('Deshecho.')}`.trim() })
    return { ok: true }
  }
  const undoable = (id) => canUndo(id, toKey(new Date()))

  // Turno de búsqueda web: SOLO la pregunta del usuario va al proveedor, sin historial, sin datos de
  // la app y sin herramientas de escritura (el contenido web no puede disparar acciones).
  // job.routine: pidió una rutina; se presenta y se pregunta si agregarla. Si la búsqueda no da nada,
  // `job.fallback` sigue con un turno normal.
  // job.query: consulta propia de la app en lugar del mensaje (planes de mejora). Entonces solo valen fuentes
  // comprobadas, no se muestra nada hasta tenerlas y, si no hay, se dice que el plan es general.
  const runWeb = async (job) => {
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
  }

  // opts: { web: buscar en la web, attach: 'audio' si se dictó, pasted: si lleva texto pegado }
  const send = (raw, opts = {}) => {
    const text = typeof raw === 'string' ? raw.trim() : ''
    if (!text) return { ok: false }
    const s = settingsRef.current
    if (controllerRef.current) return { ok: false }
    if (looksLikeKey(text)) return { ok: false, error: tr('Eso parece una clave API: no la envíes en el chat. Guárdala en Ajustes de Dipas.') }
    const { provider, via, ready, needsNotice } = resolveEngine(s)
    if (!ready) return { ok: false, error: tr('Primero guarda tu clave de {label} en Ajustes o elige el modo Local.', { label: PROVIDERS[provider].label }) }
    const history = messagesRef.current
    const attach = { ...(opts.attach === 'audio' ? { attach: 'audio' } : {}), ...(opts.pasted ? { pasted: true } : {}) }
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
    const normal = () => run({ messages: buildContext(history, routine ? clean + NO_WEB_NOTE : clean), iterations: 0 }, { provider, via, userText: clean, userMsgId: userMsg.id, history, plan: !!plan, turn: userMsg.id, trusted: trustedTurn(history, userMsg), meter: newMeter() })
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
  }

  // Turno con un archivo (media/turns.js). Sin respaldo a Local, que no puede oír ni ver: si falla se dice y el archivo
  // sigue en el panel para reintentar. -> { ok, value } | { ok: false, error }
  const mediaTurn = async (kind, work) => {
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
  }

  // Voz: se transcribe y sigue como un mensaje escrito. Si no se pudo enviar, devuelve `text` para no perderlo.
  const sendAudio = async (blob, opts = {}) => {
    const r = await mediaTurn('audio', async (o) => transcribe(o, await prepareAudio(blob)))
    if (!r.ok) return r
    const sent = send(r.value, { ...opts, attach: 'audio' })
    return sent.ok ? sent : { ...sent, text: r.value }
  }

  // Foto de un horario: el turno acaba en la tarjeta (al confirmarla no se vuelve a llamar al modelo).
  const sendImage = async (blob, caption = '') => {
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
      ...(out.type === 'proposal' ? [newMsg('proposal', { kind: 'folders', items: out.proposal.items, toolUseId: PHOTO_ID, status: 'pending', resultText: '', provider })] : []),
    )
    return { ok: true }
  }

  // Foto de una comida o etiqueta, desde Alimentación: solo devuelve un borrador para revisar. No pasa por el chat ni se guarda.
  const estimateFood = async (blob, note = '') => {
    if (looksLikeKey(String(note).trim())) return { ok: false, error: tr('Eso parece una clave API: no la envíes en el chat. Guárdala en Ajustes de Dipas.') }
    return mediaTurn('food', (o) => estimateMeal(o, blob, note))
  }

  // «Reintentar en modo local»: SOLO al pulsar el botón; no cambia el proveedor elegido.
  const retryLocal = (noticeId) => {
    if (controllerRef.current) return { ok: false }
    const list = messagesRef.current
    if (list.some((m) => m.role === 'proposal' && m.status === 'pending')) return { ok: false, error: tr(PENDING_ERROR) }
    const notice = list.find((m) => m.id === noticeId)
    const user = notice?.retryOf && list.find((m) => m.id === notice.retryOf && m.role === 'user')
    if (!notice || notice.retryUsed || !user) return { ok: false }
    patchMsg(noticeId, { retryUsed: true })
    loopRef.current = null
    const history = list.slice(0, list.indexOf(user))
    run({ messages: [{ role: 'user', text: user.text }], iterations: 0 }, { provider: 'local', userText: user.text, userMsgId: null, history, turn: user.id, trusted: trustedTurn(history, user), meter: newMeter() })
    return { ok: true }
  }

  // Efecto previsto de un ingreso, un gasto o el borrado de un gasto fijo (para la tarjeta), con los
  // datos actuales de Finanzas. kind: el de la tarjeta.
  const preview = (item, kind) => {
    if (kind === 'stats') return statsPreview(storeRef.current.stats.current(), item)
    const finance = storeRef.current.finance
    const investments = storeRef.current.investments?.investments
    if (kind === 'food' || kind === 'foodbase') return storeRef.current.food ? foodCard(item, kind, storeRef.current.food.food, toKey(new Date())) : null // item: todos los de la tarjeta
    if (kind === 'goal') return goalCard(item, { goals: storeRef.current.goals.goals, habits: storeRef.current.habits, today: toKey(new Date()), finance })
    if (kind === 'debt') return finance ? paymentCard(item, storeRef.current.debts?.debts, finance, toKey(new Date())) : null
    if (item?.type === 'debt') return null
    if (['invest', 'sub', 'goalset'].includes(kind)) return finance ? { rows: operationRows(kind, item, finance.currency), base: finance.currency } : null
    if (kind === 'investment') return finance ? closeCardPreview(item, investments, finance) : null
    if (!finance || !(item?.amount > 0)) return null
    try {
      if (kind === 'expense') return expensePreview(finance, toKey(new Date()), item)
      if (kind === 'delete_fixed') return fixedDeletePreview(finance, toKey(new Date()), item)
      return item.type === 'fixed' ? fixedPreview(finance, toKey(new Date()), item) : { ...incomePreview(finance, toKey(new Date()), item), ...(item.investmentId ? { investment: returnPreview(item, investments, finance, toKey(new Date())) } : {}) }
    } catch {
      return null
    }
  }

  // Aplica una tarjeta con las mismas acciones que la app, tras comprobarlo todo de nuevo. msg: { id, kind, … }
  // -> { ok, status, items, resultText, content, started? } | { ok: false, error }. El chat lo actualiza quien llama.
  const applyCard = (msg, items) => {
    const { id } = msg
    let content
    let resultText
    let started = ''
    let status = 'confirmed'
    const proposal = { kind: msg.kind, items }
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
    } else if (msg.kind === 'invest' || msg.kind === 'sub' || msg.kind === 'goalset') {
      // Mismas acciones que Finanzas › Inversiones y Pagos recurrentes, y Hábitos › Metas.
      const { finance, investments, goals, saveFixedExpense, setFixedExpenseActive } = storeRef.current
      let r
      try { r = applyOperation(proposal, { finance, investments, goals, saveFixedExpense, setFixedExpenseActive, today }, { ref: id }) } catch (e) { return { ok: false, error: e.message } }
      if (!r.ok) return { ok: false, error: r.error }
      resolvedRef.current.add(id)
      resultText = operationText(msg.kind, proposal.items[0])
      content = { estado: 'confirmado', tipo: msg.kind, hecho: resultText }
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
      if (res.start) { storeRef.current.startTimer(res.start.id, res.start.seconds); started = res.start.id }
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
    return { ok: true, status, items: proposal.items, resultText, content, started }
  }

  const resolveProposal = (id, confirm, items) => {
    const msg = messagesRef.current.find((m) => m.id === id)
    if (!msg || msg.role !== 'proposal' || msg.status !== 'pending' || resolvedRef.current.has(id)) return { ok: false }
    let content
    if (confirm) {
      const r = applyCard(msg, items || msg.items)
      if (!r.ok) return r
      content = r.content
      patchMsg(id, { status: r.status, items: r.items, resultText: r.resultText })
    } else {
      resolvedRef.current.add(id)
      const what = msg.kind === 'delete' || msg.kind === 'delete_fixed' ? tr('no se borró nada') : ['rename', 'move', 'stats'].includes(msg.kind) ? tr('no se cambió nada') : tr('no se guardó nada')
      const resultText = tr('Cancelado: {what}.', { what })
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
  }

  return { send, sendAudio, sendImage, estimateFood, retryLocal, preview, resolveProposal, undo, undoable }
}
