import { useId } from 'react'
import { Check } from 'lucide-react'
import { Switch } from './finance/Modal.jsx'
import { cursorPref, CursorMarks, usePointerEnv } from './CustomCursor.jsx'
import { chooseCursor, whySystem } from '../lib/cursor.js'
import { askSound, uiSoundPref } from '../lib/useUiSound.js'
import { m, opts, pct, tr } from '../lib/i18n.js'

function Sounds() {
  const { on, volume } = uiSoundPref.use()
  const id = useId()
  return (
    <section className="space-y-2 border-t border-slate-200 pt-4 dark:border-ink-700">
      <div className="flex min-h-9 items-center justify-between gap-3">
        <h3 className="text-sm font-medium">{tr('Sonidos de interfaz')}</h3>
        <Switch checked={on} onChange={(v) => { uiSoundPref.set({ on: v }); if (v) askSound('check') }} label={tr('Sonidos de interfaz')} />
      </div>
      {on && (
        <div className="flex items-center gap-2">
          <label htmlFor={id} className="text-xs muted">{tr('Volumen')}</label>
          {/* cada paso suena con el volumen nuevo */}
          <input id={id} type="range" min="0" max="100" step="5" value={volume} aria-valuetext={pct(volume)} onChange={(e) => { uiSoundPref.set({ volume: Number(e.target.value) }); askSound('check') }} className="h-11 min-w-0 flex-1 cursor-pointer accent-accent" />
          <span aria-hidden="true" className="w-11 shrink-0 text-right text-xs tabular-nums muted">{pct(volume)}</span>
        </div>
      )}
      <p className="text-xs muted">{tr('Clics breves al pulsar, marcar y confirmar; cambiar de pestaña o de apartado no suena. Callan con la pestaña oculta. La web no puede saber si tu dispositivo está en silencio: en iPhone el interruptor de silencio suele callarlos; en los demás, usa el volumen del equipo o este interruptor.')}</p>
    </section>
  )
}

const STYLES = opts([['ring', m('Anillo')], ['dot-halo', m('Punto y halo')], ['reticle', m('Mira')], ['pill-magnet', m('Magnético')], ['system', m('Del sistema')]])
const WHY = { touch: m('Esta pantalla es táctil o no tiene un ratón: se usa el del sistema.'), forced: m('Tienes activado el contraste alto: se usa el del sistema.'), reduced: m('Tienes activado el movimiento reducido: se usa el del sistema.') }

function Cursor() {
  const { style } = cursorPref.use()
  const why = whySystem(usePointerEnv())
  const id = useId()
  return (
    <section className="space-y-2 border-t border-slate-200 pt-4 dark:border-ink-700">
      <h3 id={id} className="text-sm font-medium">{tr('Cursor')}</h3>
      <div role="radiogroup" aria-labelledby={id} className="grid grid-cols-2 gap-2 min-[400px]:grid-cols-3">
        {STYLES.map(([k, label]) => {
          const on = style === k
          return (
            <label key={k} className={`relative flex cursor-pointer flex-col items-center gap-2 rounded-xl border px-1.5 pb-2 pt-3 text-xs has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent ${on ? 'border-accent bg-accent/10 font-medium' : 'border-slate-200 hover:border-slate-400 dark:border-ink-700 dark:hover:border-ink-600'}`}>
              <input type="radio" name={id} value={k} checked={on} onChange={() => cursorPref.set(chooseCursor(cursorPref.get(), k))} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
              <span aria-hidden="true" className="grid h-8 place-items-center">
                {k === 'system' ? <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d="M5 3l14 8-6.2 1.6L9.6 19z" /></svg> : <span className="cur-demo"><CursorMarks style={k} /></span>}
              </span>
              <span className="flex items-center gap-1 text-center">{label}{on && <Check size={12} className="shrink-0 text-accent" aria-hidden="true" />}</span>
            </label>
          )
        })}
      </div>
      <p className="text-xs muted">{why ? tr(WHY[why]) : tr('Solo con ratón o panel táctil. Sobre texto y listas se encoge a un punto; en los campos, al seleccionar texto y al arrastrar se ve el cursor de siempre. Para volver a él rápido: menú «Más opciones», arriba.')}</p>
    </section>
  )
}

// Ajustes › Sonidos de interfaz y Cursor. Son de este navegador.
export default function FeelSettings() {
  return <><Sounds /><Cursor /></>
}
