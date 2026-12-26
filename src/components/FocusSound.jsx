import { useEffect, useId, useRef } from 'react'
import { ChevronRight, Headphones, Pause, Play, Volume2, VolumeX } from 'lucide-react'
import Modal, { Switch } from './finance/Modal.jsx'
import { TRACKS, trackOf } from '../audio/focusSounds.js'
import { focusSound, useFocusSound } from '../lib/useFocusSound.js'
import { useLive } from '../lib/stage.js'
import { pct, tr } from '../lib/i18n.js'

// Adorno: dice que está sonando, no mide el sonido. Solo se mueve dentro de [data-live] (lib/stage.js).
function Bars({ on }) {
  const ref = useRef(null)
  useLive(ref, on, { free: true })
  return <span ref={ref} aria-hidden="true" className={`eq ${on ? '' : 'opacity-40'}`}><i className="eq-bar" /><i className="eq-bar" /><i className="eq-bar" /></span>
}

const stateText = ({ status, muted }) => ({
  playing: muted ? tr('En silencio') : tr('Sonando'),
  interrupted: tr('Se interrumpió: toca para seguir'),
  unsupported: tr('Este navegador no puede reproducirlo'),
})[status] || ''

function PlayButton({ s, className }) {
  const on = s.status === 'playing'
  const label = on ? tr('Pausar sonido de enfoque') : tr('Reproducir sonido de enfoque')
  return <button type="button" onClick={focusSound.toggle} aria-label={label} title={label} className={className}>{on ? <Pause size={18} /> : <Play size={18} />}</button>
}

function MuteButton({ s }) {
  const label = s.muted ? tr('Quitar silencio') : tr('Silenciar')
  return <button type="button" onClick={focusSound.mute} disabled={s.status !== 'playing'} aria-label={label} title={label} className="icon-btn h-10 w-10 shrink-0 disabled:opacity-40">{s.muted ? <VolumeX size={18} /> : <Volume2 size={18} />}</button>
}

// Una línea en Hoy y, más escueta (compact), bajo un hábito con la cuenta en curso. El nombre abre el panel.
export function FocusBar({ className = '', compact = false }) {
  const s = useFocusSound()
  const state = stateText(s)
  const playing = s.status === 'playing'
  const bad = s.status === 'interrupted' || s.status === 'unsupported'
  const track = tr(trackOf(s.track).name)
  return (
    <div role="group" aria-label={tr('Sonidos de Enfoque')} className={`flex items-center gap-1 px-1.5 ${className}`}>
      <PlayButton s={s} className="icon-btn h-10 w-10 shrink-0 !text-accent" />
      <button type="button" onClick={() => focusSound.show(true)} aria-haspopup="dialog" className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-lg px-1.5 text-left">
        <span className="min-w-0 flex-1">
          {!compact && <span className="block truncate text-sm font-medium">{tr('Sonidos de Enfoque')}</span>}
          <span className="block truncate text-xs muted">{bad ? state : state ? `${track} · ${state}` : track}</span>
        </span>
        {playing && !compact && <Bars on={!s.muted} />}
        <ChevronRight size={16} className="shrink-0 muted" aria-hidden="true" />
      </button>
      {playing && !compact && <MuteButton s={s} />}
    </div>
  )
}

export function FocusModal() {
  const s = useFocusSound()
  return s.open ? <Panel s={s} /> : null
}

const close = () => focusSound.show(false)

function Panel({ s }) {
  const name = useId()
  const slider = useId()
  const box = useRef(null)
  // El foco entra en la pista elegida y al cerrar vuelve a donde estaba.
  useEffect(() => {
    const from = document.activeElement
    box.current.querySelector('input:checked')?.focus({ preventScroll: true })
    return () => { if (from?.isConnected) from.focus?.({ preventScroll: true }) }
  }, [])
  const playing = s.status === 'playing'
  return (
    <Modal title={tr('Sonidos de Enfoque')} onClose={close}>
      <div ref={box} className="space-y-4">
        <div role="radiogroup" aria-label={tr('Pista')} className="grid grid-cols-1 gap-2 min-[400px]:grid-cols-2">
          {TRACKS.map((t) => {
            const on = s.track === t.id
            return (
              <label key={t.id} className={`relative flex cursor-pointer flex-col gap-1 rounded-xl p-3 ring-1 ring-inset focus-within:ring-2 focus-within:ring-accent ${on ? 'bg-accent/10 ring-accent/60' : 'ring-slate-200 hover:bg-slate-100 dark:ring-ink-700 dark:hover:bg-ink-800'}`}>
                <input type="radio" name={name} value={t.id} checked={on} onChange={() => focusSound.pick(t.id)} aria-describedby={`${name}-${t.id}`} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
                <span className={`flex items-center gap-1.5 text-sm font-medium ${on ? 'text-accent' : ''}`}>
                  {t.ears && <Headphones size={14} className="shrink-0" aria-hidden="true" />}
                  <span className="min-w-0 flex-1">{tr(t.name)}</span>
                  {on && playing && <Bars on={!s.muted} />}
                </span>
                <span id={`${name}-${t.id}`} className="text-xs muted">{tr(t.text)}</span>
              </label>
            )
          })}
        </div>
        <div className="flex items-center gap-2">
          <PlayButton s={s} className="btn-primary inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full" />
          <label htmlFor={slider} className="sr-only">{tr('Volumen')}</label>
          <input id={slider} type="range" min="0" max="100" step="5" value={s.volume} onChange={(e) => focusSound.setVolume(Number(e.target.value))} aria-valuetext={pct(s.volume)} className="h-11 min-w-0 flex-1 cursor-pointer accent-accent" />
          <span aria-hidden="true" className="w-11 shrink-0 text-right text-xs tabular-nums muted">{pct(s.volume)}</span>
          <MuteButton s={s} />
        </div>
        <p role="status" className="min-h-4 text-xs muted">{stateText(s)}</p>
        <div className="flex min-h-9 items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm">{tr('Pausar al terminar el bloque')}</p>
            <p className="text-xs muted">{tr('Cuando acaba el último temporizador en marcha.')}</p>
          </div>
          <Switch checked={s.endPause} onChange={focusSound.setEndPause} label={tr('Pausar al terminar el bloque')} />
        </div>
        <p className="text-xs muted">{tr('Se generan en tu dispositivo, sin descargar nada. La pista y el volumen se guardan solo en este navegador. En el teléfono, el modo silencio puede callarlos y la pantalla bloqueada puede pararlos.')}</p>
      </div>
    </Modal>
  )
}
