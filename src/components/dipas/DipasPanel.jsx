import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { ArrowUp, ChevronLeft, Globe, ImagePlus, Mic, Settings, Square, X } from 'lucide-react'
import DipasOrb, { orbState } from './DipasOrb.jsx'
import Message from './Message.jsx'
import ProposalCard from './ProposalCard.jsx'
import DipasSettings from './DipasSettings.jsx'
import { FileInput, ImageChip, useAttach, VoiceBar } from './Attach.jsx'
import HoldToDeleteButton from '../HoldToDeleteButton.jsx'
import { tr, asIn, langOf } from '../../lib/i18n.js'

// Sugerencias: acciones reales y rápidas, dichas como las diría el usuario. Las que no necesitan
// más datos se envían al pulsarlas; las demás precargan una plantilla editable y el cursor queda en su
// doble espacio, donde va el dato.
const CHIPS = [
  { get label() { return tr('¿Qué tengo hoy?') }, get send() { return tr('¿Qué tengo hoy?') } },
  { get label() { return tr('¿En qué me fue mal este mes?') }, get send() { return tr('¿En qué me fue mal este mes?') } },
  { get label() { return tr('Dame un plan de mejora') }, get send() { return tr('Dame un plan para mejorar mis hábitos de este mes') } },
  { get label() { return tr('Agenda algo para mañana') }, get template() { return tr('Mañana tengo ') } },
  { get label() { return tr('¿Me alcanza para una compra?') }, get template() { return tr('¿Me alcanza para  en gustos?') } },
  { get label() { return tr('Convertir mi horario en hábitos') }, get template() { return tr('Mi horario:\n') } },
  { get label() { return tr('Rutina de gym en carpetas') }, get send() { return tr('Dame una rutina de gym de lunes a viernes') } },
  { get label() { return tr('Poner un temporizador') }, get template() { return tr('Temporizador de  para leer') } },
  { get label() { return tr('Registrar un ingreso extra') }, get template() { return tr('Hoy gané  de una venta') } },
  { get label() { return tr('¿Cuántas proteínas me faltan?') }, get send() { return tr('¿Cuántas proteínas me faltan hoy?') } },
  { get label() { return tr('Registrar un gasto') }, get template() { return tr('Gasté  en ') } },
  { get label() { return tr('Eliminar un gasto fijo') }, get template() { return tr('Elimina el gasto fijo de ') } },
  { get label() { return tr('Cambiar el día de mi sueldo') }, get template() { return tr('Cambia mi sueldo a los  de cada mes') } },
  { get label() { return tr('Eliminar un hábito') }, get template() { return tr('Elimina el hábito de ') } },
  { get label() { return tr('Cómo voy este mes') }, get send() { return tr('Cómo voy este mes') } },
]

// En modo Local lo que se envía va en español, que es lo único que entiende; el botón se lee en el idioma elegido.
const inSpanish = (c) => asIn('es', () => ({ label: c.label, send: c.send, template: c.template }))

const vendor = (id) => (id === 'gemini' ? 'Google' : id === 'groq' ? 'Groq' : 'Anthropic')

const FEW = 5 // sugerencias a la vista; el resto, tras «Más ideas»

function Chips({ dipas, onPick }) {
  const [all, setAll] = useState(false)
  const chip = 'rounded-full border px-2.5 py-1 text-left text-xs muted hover:text-slate-900 dark:hover:text-frost'
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={tr('Sugerencias')}>
      {(all ? CHIPS : CHIPS.slice(0, FEW)).map((c) => (
        <button key={c.label} type="button" onClick={() => onPick(dipas.provider === 'local' ? inSpanish(c) : c)} disabled={dipas.busy} className={`${chip} border-slate-200 hover:border-accent/50 disabled:opacity-50 dark:border-ink-700`}>{c.label}</button>
      ))}
      <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className={`${chip} border-transparent font-medium`}>{all ? tr('Menos') : tr('Más ideas')}</button>
    </div>
  )
}

// Aviso de privacidad del Gemini compartido: sale antes del primer envío y hasta elegir. No se envía nada mientras
// tanto. A la vista queda lo que hay que saber para decidir; el detalle, en «Más información».
function ProxyNotice({ dipas, synced }) {
  return (
    <div role="region" aria-label={tr('Aviso de privacidad')} className="space-y-2 rounded-xl border border-warn/40 bg-warn/10 p-3 text-sm">
      <p className="font-medium">{tr('Antes de empezar: ¿Gemini o Local?')}</p>
      <p>{tr('Con Gemini, tus mensajes y los datos de hábitos y finanzas que Dipas use (también tus inversiones y tus deudas, lo que registras para dejar o moderar, tus metas, tu peso y tus comidas, tus últimas entradas del diario y el nombre que pusiste en tu Perfil) van a Google a través del servidor del autor de AtomDip. Google puede usarlos para mejorar sus productos y personas pueden revisarlos: no escribas nada sensible.')}</p>
      <details className="text-xs">
        <summary className="cursor-pointer rounded font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60">{tr('Más información')}</summary>
        <p className="mt-1.5">{tr('Cada mensaje lleva también el resumen de tu mes: notas de Hábitos y Finanzas, racha, nombres de los hábitos más flojos y lo que registraste en los que quieres dejar o moderar, como fumar o beber; tus metas activas, y hasta 5 entradas del diario de los últimos 7 días. Tu nombre, si lo pusiste, va solo en algunos mensajes. Tu alimentación solo va si preguntas por ella o la registras desde el chat. Tus notas no se envían nunca. Lo anterior aplica a la capa gratuita de Gemini.')}</p>
        <p className="mt-1.5">{synced ? tr('Con Local, los mensajes se interpretan aquí y solo se copian en tu cuenta. Puedes cambiar en Ajustes.') : tr('Con Local, nada sale de tu navegador. Puedes cambiar en Ajustes.')}</p>
      </details>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={dipas.acceptProxy} className="rounded-lg btn-primary px-3 py-2 text-sm font-medium">{tr('Usar Gemini')}</button>
        <button type="button" onClick={() => dipas.setProvider('local')} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-100 dark:border-ink-600 dark:hover:bg-ink-700">{tr('Usar Local')}</button>
      </div>
    </div>
  )
}

// Aviso bajo el campo de texto: qué sale del navegador con el proveedor elegido. -> { text, more }
function footerText(p, web, webOk, viaProxy, synced) {
  if (web) {
    if (!webOk) return { text: viaProxy ? tr('Búsqueda web no disponible con el Gemini compartido.') : p.id === 'local' ? tr('Búsqueda web no disponible con Local.') : tr('Búsqueda web no disponible con este modelo.') }
    return { text: tr('Web: solo este mensaje se envía a {id} para buscar; no incluye tus datos de la app.', { id: vendor(p.id) }) }
  }
  if (p.id === 'local' && langOf() !== 'es') return { text: synced ? tr('El modo Local solo entiende y responde en español. Se interpreta aquí; la conversación se copia en tu cuenta.') : tr('El modo Local solo entiende y responde en español. Nada sale de tu navegador.') }
  if (p.id === 'local') return { text: synced ? tr('Modo Local: se interpreta aquí; la conversación se copia en tu cuenta.') : tr('Modo Local: nada sale de tu navegador.') }
  return {
    text: tr('Tus mensajes y datos consultados van a {id}.', { id: vendor(p.id) }),
    more: viaProxy ? webOk ? synced ? tr('Se envían por el servidor del autor tus mensajes, el resumen de tu mes (con lo que registras para dejar o moderar), tus metas activas, tus últimas entradas del diario, a veces tu nombre y los datos que Dipas consulte, también tu alimentación. Busca en la web si activas Web o pides una rutina o un plan de mejora. La conversación se copia en tu cuenta.') : tr('Se envían por el servidor del autor tus mensajes, el resumen de tu mes (con lo que registras para dejar o moderar), tus metas activas, tus últimas entradas del diario, a veces tu nombre y los datos que Dipas consulte, también tu alimentación. Busca en la web si activas Web o pides una rutina o un plan de mejora.') : synced ? tr('Se envían por el servidor del autor tus mensajes, el resumen de tu mes (con lo que registras para dejar o moderar), tus metas activas, tus últimas entradas del diario, a veces tu nombre y los datos que Dipas consulte, también tu alimentación. Este motor no busca en la web. La conversación se copia en tu cuenta.') : tr('Se envían por el servidor del autor tus mensajes, el resumen de tu mes (con lo que registras para dejar o moderar), tus metas activas, tus últimas entradas del diario, a veces tu nombre y los datos que Dipas consulte, también tu alimentación. Este motor no busca en la web.') : webOk ? synced ? tr('Se envían tus mensajes, el resumen de tu mes (con lo que registras para dejar o moderar), tus metas activas, tus últimas entradas del diario, a veces tu nombre y los datos que Dipas consulte, también tu alimentación. Busca en la web si activas Web o pides una rutina o un plan de mejora. La conversación se copia en tu cuenta.') : tr('Se envían tus mensajes, el resumen de tu mes (con lo que registras para dejar o moderar), tus metas activas, tus últimas entradas del diario, a veces tu nombre y los datos que Dipas consulte, también tu alimentación. Busca en la web si activas Web o pides una rutina o un plan de mejora.') : synced ? tr('Se envían tus mensajes, el resumen de tu mes (con lo que registras para dejar o moderar), tus metas activas, tus últimas entradas del diario, a veces tu nombre y los datos que Dipas consulte, también tu alimentación. Este motor no busca en la web. La conversación se copia en tu cuenta.') : tr('Se envían tus mensajes, el resumen de tu mes (con lo que registras para dejar o moderar), tus metas activas, tus últimas entradas del diario, a veces tu nombre y los datos que Dipas consulte, también tu alimentación. Este motor no busca en la web.'),
  }
}

// Botones bajo el campo de texto: web, foto y voz.
const tool = 'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border disabled:opacity-40'
const toolOff = 'border-slate-300 muted hover:bg-slate-100 dark:border-ink-600 dark:hover:bg-ink-700'

const useIsMobile = () => {
  const query = '(max-width: 639px)'
  const [m, setM] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const on = () => setM(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return m
}

// Panel de chat de Dipas. Móvil: hoja casi a pantalla completa desde abajo (con fondo, como los
// modales). Desde sm: popover anclado abajo a la derecha, sin fondo, para seguir usando la app.
// Queda por debajo de los modales (z-50): editar un hábito con el panel abierto funciona igual.
export default function DipasPanel({ dipas, synced = false, draft = '', light = '', onClose }) {
  const mobile = useIsMobile()
  const titleId = useId()
  const [view, setView] = useState(dipas.ready ? 'chat' : 'settings')
  const [text, setText] = useState(draft)
  const [error, setError] = useState('')
  const pasted = useRef(false) // el borrador lleva texto pegado: Dipas pedirá confirmar lo que haga con él
  const [web, setWeb] = useState(false) // búsqueda web solo para el próximo mensaje
  const listRef = useRef(null)
  const stickRef = useRef(true) // seguir el final de la conversación salvo que el usuario haya subido
  const inputRef = useRef(null)
  const showSettings = view === 'settings' || !dipas.ready

  const attach = useAttach({ dipas, onError: setError, onText: (t) => setText((draft) => (draft.trim() ? `${draft.trim()} ${t}` : t)) })
  const photo = ['image', 'loading'].includes(attach.item?.type) ? attach.item : null
  const voice = !!attach.item && !photo
  const { reset: dropFile } = attach
  // En Ajustes no se ve la barra de grabar: no se sigue grabando a escondidas.
  useEffect(() => { if (showSettings) dropFile() }, [showSettings, dropFile])

  // Escape cierra, salvo que haya un modal de la app abierto encima (ese se cierra primero) o una grabación o
  // foto a medias (primero se descarta).
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape' || document.querySelector('[data-overlay]:not([data-dipas-overlay])')) return
      if (attach.item && !dipas.busy) return dropFile()
      onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, attach.item, dipas.busy, dropFile])

  const blocked = dipas.hasPending && !dipas.busy
  const amendable = !dipas.messages.some((m) => m.status === 'pending' && !['events', 'habits', 'rename', 'move'].includes(m.kind))

  // Auto-scroll inteligente: baja con cada mensaje o trozo nuevo solo si ya estabas al final (no te
  // arrastra si subiste a leer). Enviar un mensaje vuelve a anclar abajo.
  const onScroll = () => {
    const el = listRef.current
    if (el) stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48
  }
  useLayoutEffect(() => {
    const el = listRef.current
    if (el && stickRef.current) el.scrollTop = el.scrollHeight
  }, [dipas.messages, dipas.busy, dipas.needsNotice, showSettings, error, blocked, attach.item?.type])

  // Al elegir motor en el aviso, el «elige antes de enviar» ya no aplica.
  useEffect(() => { if (!dipas.needsNotice) setError('') }, [dipas.needsNotice])

  useEffect(() => {
    if (!showSettings && !voice && !mobile) inputRef.current?.focus()
  }, [showSettings, voice, mobile])

  // Campo multilínea que crece con el texto (hasta ~8 líneas).
  useLayoutEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`
  }, [text, showSettings, voice])

  const sendText = (value) => {
    if (dipas.busy) return false // con una tarjeta pendiente, send() solo acepta correcciones de esa tarjeta
    stickRef.current = true
    const r = dipas.send(value, { web, pasted: pasted.current && value === text })
    if (r.ok) { setWeb(false); setError(r.truncated ? tr('Tu mensaje era muy largo y se recortó.') : ''); return true }
    if (r.error) setError(r.error)
    return false
  }
  const submit = async () => {
    if (!attach.item) { if (sendText(text)) { setText(''); pasted.current = false } return }
    if (dipas.busy || !['clip', 'image'].includes(attach.item.type)) return
    stickRef.current = true
    const { type } = attach.item
    if (!await attach.send(text, { web, pasted: pasted.current })) return
    if (type === 'image') { setText(''); pasted.current = false }
    else setWeb(false)
  }
  // Plantilla editable: el cursor se coloca tras pintar el nuevo valor (ver efecto de abajo).
  const caretRef = useRef(null)
  const pickChip = (c) => {
    if (c.send) return sendText(c.send)
    const gap = c.template.indexOf('  ') // el hueco del dato que falta; si no hay, al final
    caretRef.current = gap < 0 ? c.template.length : gap + 1
    setText(c.template)
    inputRef.current?.focus()
  }
  useLayoutEffect(() => {
    const el = inputRef.current
    if (el && caretRef.current != null) {
      el.setSelectionRange(caretRef.current, caretRef.current)
      caretRef.current = null
    }
  }, [text])

  const onKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      submit()
    }
  }

  const foot = photo || (voice && attach.item.type !== 'notice') ? { text: photo ? dipas.viaProxy ? tr('La foto va a Google por el servidor del autor; AtomDip no la guarda.') : tr('La foto va a Google; AtomDip no la guarda.') : dipas.viaProxy ? tr('La grabación va a Google por el servidor del autor; AtomDip no la guarda.') : tr('La grabación va a Google; AtomDip no la guarda.') } : footerText(dipas.providerInfo, web, dipas.web.ok, dipas.viaProxy, synced)

  return (
    <>
      {mobile && <div data-overlay data-dipas-overlay className="fixed inset-0 z-[45] bg-black/50 backdrop-blur-sm" onMouseDown={onClose} />}
      <section
        role="dialog"
        aria-modal={mobile ? 'true' : 'false'}
        aria-labelledby={titleId}
        className="fade-up fixed inset-x-0 bottom-0 z-[45] flex h-[92dvh] flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-2xl dark:border-ink-700 dark:bg-ink-900 sm:inset-x-auto sm:bottom-6 sm:right-6 sm:h-[min(42rem,calc(100dvh-3rem))] sm:w-[26rem] sm:rounded-2xl"
      >
        <header className="flex items-center gap-1 border-b border-slate-200 px-3 py-2.5 dark:border-ink-700">
          {showSettings && dipas.ready ? (
            <button type="button" className="icon-btn" onClick={() => setView('chat')} aria-label={tr('Volver al chat')}><ChevronLeft size={18} /></button>
          ) : (
            <span className="flex h-9 w-9 items-center justify-center "><DipasOrb state={orbState(dipas)} className="h-8 w-8" /></span>
          )}
          <h2 id={titleId} className="flex flex-1 items-baseline gap-2 font-semibold">
            {showSettings ? tr('Ajustes de Dipas') : 'Dipas'}
            {!showSettings && <span className="text-xs font-normal muted">{dipas.providerInfo.short}</span>}
          </h2>
          {!showSettings && dipas.messages.length > 0 && (
            <HoldToDeleteButton className="icon-btn hover:!text-danger" iconSize={16} exitTarget={null} onConfirm={dipas.clear}
              label={tr('Borrar conversación')} hint={tr('Mantén pulsado para borrar la conversación')} confirmText={tr('¿Borrar toda la conversación con Dipas?')} />
          )}
          {!showSettings && <button type="button" className="icon-btn" onClick={() => setView('settings')} aria-label={tr('Ajustes de Dipas')}><Settings size={18} /></button>}
          <button type="button" className="icon-btn" onClick={onClose} aria-label={tr('Cerrar Dipas')}><X size={18} /></button>
        </header>

        {dipas.storageError && (
          <div role="alert" className="flex items-start justify-between gap-2 border-b border-warn/30 bg-warn/10 px-4 py-2 text-xs text-warn">
            <span>{dipas.storageError}</span>
            <button type="button" className="shrink-0 opacity-70 hover:opacity-100" onClick={dipas.dismissStorageError} aria-label={tr('Cerrar aviso')}><X size={14} /></button>
          </div>
        )}

        {showSettings ? (
          <div className="flex-1 overflow-y-auto px-4 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-4">
            <DipasSettings dipas={dipas} synced={synced} onDone={() => setView('chat')} />
          </div>
        ) : (
          <>
            <div ref={listRef} onScroll={onScroll} role="log" aria-live="polite" aria-busy={dipas.streaming || undefined} aria-label={tr('Conversación con Dipas')} className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
              {dipas.messages.length === 0 && (
                <div className="space-y-3 pt-1">
                  <p className="leading-relaxed">{tr('El progreso es coherencia: un acto pequeño, repetido con calma. ¿Cuál es el de hoy?')}</p>
                  {light && (
                    <div className="rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-ink-700">
                      <p>{light} <span className="muted">{tr('Esto lo calcula AtomDip aquí: tu sueño no se envía a la IA.')}</span></p>
                      <button type="button" className="min-h-9 text-accent hover:underline" onClick={() => { setText(tr('Hoy quiero un día más ligero: ¿qué puedo dejar para otro día?')); inputRef.current?.focus() }}>{tr('Pedir ideas para un día más ligero')}</button>
                    </div>
                  )}
                  <Chips dipas={dipas} onPick={pickChip} />
                </div>
              )}
              {dipas.messages.map((m) => (m.role === 'proposal'
                ? <ProposalCard key={m.id} msg={m} onResolve={dipas.resolveProposal} onEdit={dipas.editProposal} preview={dipas.preview} finance={dipas.finance} limit={dipas.limit} onUndo={dipas.undo} undoable={dipas.undoable} busy={dipas.busy} />
                : <Message key={m.id} msg={m} onRetryLocal={dipas.busy || dipas.hasPending ? null : dipas.retryLocal} />))}
              {dipas.needsNotice && <ProxyNotice dipas={dipas} synced={synced} />}
              {dipas.busy && !dipas.streaming && (
                <p className="flex items-center gap-2 text-sm muted" role="status">
                  <span className="flex gap-1" aria-hidden="true">
                    {[0, 1, 2].map((i) => <span key={i} className="h-1.5 w-1.5 animate-pulse rounded-full bg-dipas-text" style={{ animationDelay: `${i * 150}ms` }} />)}
                  </span>
                  {photo ? tr('Dipas está leyendo la foto…') : voice ? tr('Dipas está escuchando…') : tr('Dipas está pensando…')}
                </p>
              )}
            </div>

            <div className="border-t border-slate-200 px-3 pb-[calc(.75rem+env(safe-area-inset-bottom))] pt-2.5 dark:border-ink-700 sm:pb-3">
              {(error || blocked) && <p className={`mb-2 px-1 text-xs ${error ? 'text-danger' : 'muted'}`} role={error ? 'alert' : undefined}>{error || (amendable ? tr('Confirma o cancela la propuesta. También puedes corregirla: «pásalo para mañana».') : tr('Confirma o cancela la propuesta.'))}</p>}
              <FileInput attach={attach} />
              {voice ? <VoiceBar attach={attach} dipas={dipas} onSend={submit} /> : (
                <>
                  {photo && <ImageChip attach={attach} busy={dipas.busy} />}
                  <textarea
                    ref={inputRef}
                    rows={1}
                    value={text}
                    onChange={(e) => { setText(e.target.value); if (!e.target.value) pasted.current = false; if (error) setError('') }}
                    onPaste={() => { pasted.current = true }}
                    onDrop={() => { pasted.current = true }}
                    onKeyDown={onKeyDown}
                    placeholder={photo ? tr('Nota opcional: «ponle Horario ISIL»') : web ? tr('Qué busco en la web…') : tr('Escribe a Dipas…')}
                    aria-label={photo ? tr('Nota para la foto') : tr('Mensaje para Dipas')}
                    maxLength={20000}
                    className="block max-h-40 min-h-[2.5rem] w-full resize-none rounded-xl border border-slate-300 bg-transparent px-3 py-2 text-sm placeholder:text-slate-500 dark:placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 dark:border-ink-600"
                  />
                  <div className="mt-2 flex items-center gap-1.5">
                    <button type="button" onClick={() => setWeb((w) => !w)} aria-pressed={web && !photo} disabled={dipas.busy || !!photo}
                      aria-label={tr('Buscar en la web (solo el próximo mensaje)')} title={tr('Buscar en la web (solo el próximo mensaje)')}
                      className={`${tool} ${web && !photo ? 'border-accent bg-accent/15 text-accent' : toolOff}`}>
                      <Globe size={16} />
                    </button>
                    <button type="button" onClick={() => attach.begin('image')} disabled={dipas.busy} aria-label={tr('Adjuntar la foto de un horario')} title={tr('Adjuntar la foto de un horario')}
                      className={`${tool} ${toolOff} ${dipas.media.ok ? '' : 'opacity-60'}`}>
                      <ImagePlus size={16} />
                    </button>
                    <button type="button" onClick={() => attach.begin('audio')} disabled={dipas.busy || !!photo} aria-label={tr('Dictar con el micrófono')} title={tr('Dictar con el micrófono')}
                      className={`${tool} ${toolOff} ${dipas.media.ok ? '' : 'opacity-60'}`}>
                      <Mic size={16} />
                    </button>
                    <span className="flex-1" />
                    {dipas.busy ? (
                      <button type="button" onClick={dipas.stop} aria-label={tr('Detener')} title={tr('Detener')}
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-300 hover:bg-slate-100 dark:border-ink-600 dark:hover:bg-ink-700">
                        <Square size={14} fill="currentColor" />
                      </button>
                    ) : (
                      <button type="button" onClick={submit} disabled={photo ? photo.type !== 'image' : !text.trim()} aria-label={tr('Enviar')} title={tr('Enviar (Enter; Shift+Enter: nueva línea)')}
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl btn-primary disabled:opacity-40">
                        <ArrowUp size={18} strokeWidth={2.5} />
                      </button>
                    )}
                  </div>
                </>
              )}
              <div className="mt-1.5 px-1 text-[11px] muted lg:text-[.6875rem]">
                {foot.more ? (
                  <details>
                    <summary className="cursor-pointer list-none rounded [&::-webkit-details-marker]:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60">{foot.text} <span className="underline underline-offset-2">{tr('Más info')}</span></summary>
                    <p className="mt-1">{foot.more}</p>
                  </details>
                ) : foot.text}
              </div>
            </div>
          </>
        )}
      </section>
    </>
  )
}
