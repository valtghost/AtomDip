import { useEffect, useState } from 'react'
import TopModal from '../TopModal.jsx'
import Fill from '../Fill.jsx'
import DipasOrb from '../dipas/DipasOrb.jsx'
import { plainBtn, primaryBtn } from '../cloud/status.js'
import { PAUSE_MS, pauseLeft, triggerOf } from '../../awareness/triggers.js'
import { fmtClock } from '../../lib/timers.js'
import { tr } from '../../lib/i18n.js'

// Sugerencia de Dipas al anotar un gasto por impulso. Es local: no llama a ninguna IA ni le cuenta nada.
export function PauseOffer({ onStart, onSkip }) {
  return (
    <div role="status" className="space-y-2 rounded-xl border border-info/40 bg-info/10 p-3">
      <p className="flex items-start gap-2 leading-relaxed"><DipasOrb state="rest" className="h-6 w-6" /><span className="min-w-0"><span className="font-medium">Dipas:</span> {tr('¿Probamos una pausa de 2 minutos antes de confirmar? Lo que escribiste se queda aquí.')}</span></p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={primaryBtn} onClick={onStart}>{tr('Empezar la pausa')}</button>
        <button type="button" className={plainBtn} onClick={onSkip}>{tr('Omitir')}</button>
      </div>
    </div>
  )
}

// La cuenta, encima del formulario, que sigue montado debajo con todo lo escrito. Cerrarla (Escape, fuera, ✕ u Omitir) solo vuelve a él.
export function PauseModal({ onConfirm, onClose }) {
  const [startedAt] = useState(Date.now)
  const [secs, setSecs] = useState(PAUSE_MS / 1000)
  const done = secs === 0
  useEffect(() => {
    if (done) return
    const tick = () => setSecs(Math.ceil(pauseLeft(startedAt, Date.now()) / 1000))
    const id = setInterval(tick, 250) // solo repinta al cambiar el segundo
    document.addEventListener('visibilitychange', tick)
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', tick) }
  }, [startedAt, done])
  return (
    <TopModal step={done ? 'done' : 'run'} title={tr('Pausa de 2 minutos')} onClose={onClose}
      footer={(
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className={plainBtn} onClick={onClose}>{done ? tr('Volver al gasto') : tr('Omitir la pausa')}</button>
          {done && <button type="button" className={primaryBtn} onClick={onConfirm}>{tr('Registrar gasto')}</button>}
        </div>
      )}>
      <div className="flex flex-col items-center gap-3 text-center">
        <DipasOrb state="rest" className="h-16 w-16" />
        <p role="timer" aria-label={tr('Tiempo restante')} className="text-3xl font-semibold tabular-nums">{fmtClock(secs)}</p>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-ink-700" aria-hidden="true"><Fill pct={(1 - secs / (PAUSE_MS / 1000)) * 100} className="bg-accent" /></div>
        <p className="text-sm leading-relaxed">{tr(triggerOf('deseo_impulso').question)}</p>
        <p role="status" className="text-sm muted">{done ? tr('Pasaron los 2 minutos. Tú decides: regístralo o vuelve al gasto.') : tr('Puedes registrar el gasto cuando quieras: la pausa no lo impide.')}</p>
      </div>
    </TopModal>
  )
}
