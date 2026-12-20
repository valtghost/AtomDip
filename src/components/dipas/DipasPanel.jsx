import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { ArrowUp, ChevronLeft, Settings, Sparkles, Square, X } from 'lucide-react'
import Message from './Message.jsx'
import ProposalCard from './ProposalCard.jsx'
import DipasSettings from './DipasSettings.jsx'
import HoldToDeleteButton from '../HoldToDeleteButton.jsx'

const EXAMPLES = [
  'El lunes tengo dentista a las 10:30',
  'Matemáticas: lunes y miércoles 18:00-20:00',
  '¿Me alcanza para algo de 400 en gustos?',
  '¿Qué tengo esta semana?',
]

// Aviso bajo el campo de texto: qué sale del navegador con el proveedor elegido.
const footerText = (p) => (p.id === 'local'
  ? 'Modo Local: nada sale de tu navegador.'
  : `Se envían a ${p.id === 'gemini' ? 'Google' : p.id === 'groq' ? 'Groq' : 'Anthropic'} tus mensajes y los datos que Dipas consulte.`)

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
export default function DipasPanel({ dipas, onClose }) {
  const mobile = useIsMobile()
  const titleId = useId()
  const [view, setView] = useState(dipas.ready ? 'chat' : 'settings')
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const listRef = useRef(null)
  const inputRef = useRef(null)
  const showSettings = view === 'settings' || !dipas.ready

  // Escape cierra, salvo que haya un modal de la app abierto encima (ese se cierra primero).
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape' || document.querySelector('[data-overlay]:not([data-dipas-overlay])')) return
      onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const blocked = dipas.hasPending && !dipas.busy

  // Auto-scroll al último mensaje (también cuando aparece un aviso sobre el campo y encoge la lista).
  useLayoutEffect(() => {
    const el = listRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [dipas.messages, dipas.busy, showSettings, error, blocked])

  useEffect(() => {
    if (!showSettings && !mobile) inputRef.current?.focus()
  }, [showSettings, mobile])

  // Campo multilínea que crece con el texto (hasta ~8 líneas).
  useLayoutEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`
  }, [text, showSettings])

  const submit = () => {
    if (dipas.busy || dipas.hasPending) return
    const r = dipas.send(text)
    if (r.ok) { setText(''); setError(r.truncated ? 'Tu mensaje era muy largo y se recortó.' : '') }
    else if (r.error) setError(r.error)
  }

  const onKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      submit()
    }
  }

  return (
    <>
      {mobile && <div data-overlay data-dipas-overlay className="fixed inset-0 z-[45] bg-black/50 backdrop-blur-sm" onMouseDown={onClose} />}
      <section
        role="dialog"
        aria-modal={mobile ? 'true' : 'false'}
        aria-labelledby={titleId}
        className="fade-up fixed inset-x-0 bottom-0 z-[45] flex h-[92dvh] flex-col overflow-hidden rounded-t-2xl border border-stone-200 bg-white shadow-2xl dark:border-ink-700 dark:bg-ink-900 sm:inset-x-auto sm:bottom-6 sm:right-6 sm:h-[min(42rem,calc(100dvh-3rem))] sm:w-[26rem] sm:rounded-2xl"
      >
        <header className="flex items-center gap-1 border-b border-stone-200 px-3 py-2.5 dark:border-ink-700">
          {showSettings && dipas.ready ? (
            <button type="button" className="icon-btn" onClick={() => setView('chat')} aria-label="Volver al chat"><ChevronLeft size={18} /></button>
          ) : (
            <span className="flex h-9 w-9 items-center justify-center text-emerald-500"><Sparkles size={18} /></span>
          )}
          <h2 id={titleId} className="flex flex-1 items-baseline gap-2 font-semibold">
            {showSettings ? 'Ajustes de Dipas' : 'Dipas'}
            {!showSettings && <span className="text-xs font-normal muted">{dipas.providerInfo.short}</span>}
          </h2>
          {!showSettings && dipas.messages.length > 0 && (
            <HoldToDeleteButton className="icon-btn hover:!text-rose-500" iconSize={16} exitTarget={null} onConfirm={dipas.clear}
              label="Borrar conversación" hint="Mantén pulsado para borrar la conversación" confirmText="¿Borrar toda la conversación con Dipas?" />
          )}
          {!showSettings && <button type="button" className="icon-btn" onClick={() => setView('settings')} aria-label="Ajustes de Dipas"><Settings size={18} /></button>}
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar Dipas"><X size={18} /></button>
        </header>

        {dipas.storageError && (
          <div role="alert" className="flex items-start justify-between gap-2 border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-xs text-amber-700 dark:text-amber-300">
            <span>{dipas.storageError}</span>
            <button type="button" className="shrink-0 opacity-70 hover:opacity-100" onClick={dipas.dismissStorageError} aria-label="Cerrar aviso"><X size={14} /></button>
          </div>
        )}

        {showSettings ? (
          <div className="flex-1 overflow-y-auto px-4 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-4">
            <DipasSettings dipas={dipas} onDone={() => setView('chat')} />
          </div>
        ) : (
          <>
            <div ref={listRef} role="log" aria-live="polite" aria-label="Conversación con Dipas" className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
              {dipas.messages.length === 0 && (
                <div className="space-y-3 pt-2 text-sm">
                  <p className="muted">Pídeme que agende algo, pégame un horario para crear hábitos o pregúntame si te alcanza para una compra.{dipas.provider === 'local' ? ' Estás en modo Local (sin IA): entiendo frases concretas como estas.' : ''}</p>
                  <div className="flex flex-col items-start gap-2">
                    {EXAMPLES.map((ex) => (
                      <button key={ex} type="button" onClick={() => { setText(ex); inputRef.current?.focus() }}
                        className="rounded-xl border border-stone-200 px-3 py-1.5 text-left text-xs muted hover:border-emerald-500/50 hover:text-stone-900 dark:border-ink-700 dark:hover:text-stone-100">{ex}</button>
                    ))}
                  </div>
                </div>
              )}
              {dipas.messages.map((m) => (m.role === 'proposal'
                ? <ProposalCard key={m.id} msg={m} onResolve={dipas.resolveProposal} />
                : <Message key={m.id} msg={m} onRetryLocal={dipas.busy || dipas.hasPending ? null : dipas.retryLocal} />))}
              {dipas.busy && (
                <p className="flex items-center gap-2 text-sm muted" role="status">
                  <span className="flex gap-1" aria-hidden="true">
                    {[0, 1, 2].map((i) => <span key={i} className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" style={{ animationDelay: `${i * 150}ms` }} />)}
                  </span>
                  Dipas está pensando…
                </p>
              )}
            </div>

            <div className="border-t border-stone-200 px-3 pb-[calc(.75rem+env(safe-area-inset-bottom))] pt-2.5 dark:border-ink-700 sm:pb-3">
              {(error || blocked) && <p className={`mb-2 px-1 text-xs ${error ? 'text-rose-500' : 'muted'}`} role={error ? 'alert' : undefined}>{error || 'Confirma o cancela la propuesta para continuar.'}</p>}
              <div className="flex items-end gap-2">
                <textarea
                  ref={inputRef}
                  rows={1}
                  value={text}
                  onChange={(e) => { setText(e.target.value); if (error) setError('') }}
                  onKeyDown={onKeyDown}
                  placeholder="Escribe a Dipas…"
                  aria-label="Mensaje para Dipas"
                  maxLength={20000}
                  className="max-h-40 min-h-[2.5rem] flex-1 resize-none rounded-xl border border-stone-300 bg-transparent px-3 py-2 text-sm placeholder:text-stone-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 dark:border-ink-600"
                />
                {dipas.busy ? (
                  <button type="button" onClick={dipas.stop} aria-label="Detener" title="Detener"
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-stone-300 hover:bg-stone-100 dark:border-ink-600 dark:hover:bg-ink-700">
                    <Square size={14} fill="currentColor" />
                  </button>
                ) : (
                  <button type="button" onClick={submit} disabled={!text.trim() || blocked} aria-label="Enviar" title="Enviar (Enter)"
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-ink-950 hover:bg-emerald-400 disabled:opacity-40">
                    <ArrowUp size={18} strokeWidth={2.5} />
                  </button>
                )}
              </div>
              <p className="mt-1.5 px-1 text-[11px] muted lg:text-[.6875rem]">{footerText(dipas.providerInfo)} Shift+Enter: nueva línea.</p>
            </div>
          </>
        )}
      </section>
    </>
  )
}
