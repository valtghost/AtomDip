import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AlarmClock, BellOff, Volume2, X } from 'lucide-react'
import TopModal from '../TopModal.jsx'
import { plainBtn, primaryBtn } from '../cloud/status.js'
import { canSnooze, labelOf, LIMIT, MAX_SNOOZES } from '../../sleep/alarms.js'
import { alarmPref, askNotify, canNotify, mayNotify } from '../../sleep/alarmPref.js'
import { fmtOnce } from '../../lib/habits.js'
import { wallOf } from '../../sleep/zone.js'
import { useFmtTime } from '../../lib/useTime.js'
import { tr } from '../../lib/i18n.js'

// Todo lo que se ve de las alarmas en cualquier pantalla: la que suena, las perdidas, la pospuesta y el aviso de la primera.
export default function AlarmRing({ api, asking, onAsked }) {
  return (
    <>
      <Missed api={api} />
      {api.ringing.length > 0 && <Ringing api={api} />}
      {asking && !api.ringing.length && <Intro onClose={onAsked} />}
    </>
  )
}

// Un <dialog> modal del navegador: queda por encima de todo (también de otros modales y listas) y retiene el foco. El foco va al recuadro, no a un
// botón: si estabas escribiendo, un espacio no la apaga sin querer. Escape tampoco.
function Ringing({ api }) {
  const box = useRef(null)
  const show = useFmtTime()
  useEffect(() => {
    const el = box.current
    const open = () => { if (el.isConnected && !el.open) { el.showModal(); el.focus({ preventScroll: true }) } }
    open()
    el.addEventListener('close', open) // el navegador puede cerrarlo a la segunda pulsación de Escape
    return () => { el.removeEventListener('close', open); el.close() }
  }, [])
  return createPortal(
    <dialog ref={box} role="alertdialog" aria-labelledby="alarm-ring" tabIndex={-1} data-overlay onCancel={(e) => e.preventDefault()} onKeyDown={(e) => e.stopPropagation()}
      className="m-auto max-h-[92vh] w-[calc(100%-2rem)] max-w-sm space-y-4 overflow-y-auto rounded-2xl border border-accent/50 bg-white p-5 text-slate-900 shadow-2xl outline-none backdrop:bg-black/60 dark:bg-ink-900 dark:text-frost">
      <p id="alarm-ring" className="flex items-center gap-2 text-sm font-medium text-accent"><AlarmClock size={18} aria-hidden="true" />{tr('Alarma')}</p>
      {api.ringing.map((r) => (
        <div key={r.key} className="space-y-3">
          <div className="text-center">
            <p className="text-5xl font-semibold tabular-nums">{show(r.time)}</p>
            <p className="mt-1 break-words text-lg">{labelOf(r)}</p>
          </div>
          <div className="flex flex-col gap-2">
            <button type="button" className={`${primaryBtn} min-h-12`} onClick={() => api.stop(r)}>{r.kind === 'wake' ? tr('Ya desperté') : tr('Apagar')}</button>
            {canSnooze(r) && <button type="button" className={`${plainBtn} min-h-12`} onClick={() => api.snooze(r)}>{tr('Posponer {min} min ({left} de {max})', { min: r.snooze, left: r.n + 1, max: MAX_SNOOZES })}</button>}
          </div>
        </div>
      ))}
      {(api.muted || !api.here) && (
        <div className="space-y-2 rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-sm" role="alert">
          <p>{api.here ? tr('El navegador no deja sonar la alarma hasta que toques la pantalla.') : tr('Aquí no está sonando: suena en otra pestaña, o esta se recargó.')}</p>
          <button type="button" className={`${plainBtn} inline-flex items-center gap-2`} onClick={api.sound}><Volume2 size={16} aria-hidden="true" />{tr('Activar el sonido')}</button>
        </div>
      )}
    </dialog>, document.body)
}

function Missed({ api }) {
  const show = useFmtTime()
  const list = [...api.missed, ...api.snoozed]
  if (!list.length) return null
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[59] flex flex-col items-center gap-2 px-4 pt-[calc(1rem+env(safe-area-inset-top))]">
      {list.map((r) => {
        const at = wallOf(r.status === 'snoozed' ? r.next : r.at, api.zone)
        return (
          <div key={r.key} role={r.status === 'missed' ? 'alert' : 'status'} className="fade-up pointer-events-auto flex w-full max-w-md items-start gap-2.5 rounded-2xl border border-warn/50 bg-white py-3 pl-4 pr-2 text-sm shadow-2xl dark:bg-ink-900">
            {r.status === 'missed' ? <BellOff size={18} className="mt-0.5 shrink-0 text-warn" aria-hidden="true" /> : <AlarmClock size={18} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />}
            <span className="min-w-0 flex-1">
              <span className="block break-words font-medium">{r.status === 'missed' ? tr('Alarma perdida: {label}', { label: labelOf(r) }) : tr('Pospuesta: {label}', { label: labelOf(r) })}</span>
              <span className="block text-xs muted">{r.status === 'missed' ? tr('Era a las {time} del {date}. No sonó a tiempo o nadie la apagó.', { time: show(at.time), date: fmtOnce(at.key) }) : tr('Volverá a sonar a las {time} si AtomDip sigue abierta.', { time: show(at.time) })}</span>
            </span>
            <button type="button" className="icon-btn shrink-0" onClick={() => api.stop({ ...r, status: 'missed' })} aria-label={r.status === 'missed' ? tr('Cerrar aviso') : tr('Cancelar la alarma pospuesta')} title={r.status === 'missed' ? tr('Cerrar aviso') : tr('Cancelar la alarma pospuesta')}><X size={16} /></button>
          </div>
        )
      })}
    </div>
  )
}

// Al activar la primera alarma en este navegador.
function Intro({ onClose }) {
  const [asked, setAsked] = useState(mayNotify())
  const done = () => { alarmPref.set({ told: true }); onClose() }
  return (
    <TopModal title={tr('Antes de confiar en esta alarma')} onClose={done} footer={<div className="flex justify-end"><button type="button" className={primaryBtn} onClick={done}>{tr('Entendido')}</button></div>}>
      <p className="text-sm">{tr(LIMIT)}</p>
      <p className="text-sm muted">{tr('En Hábitos › Sueño › Alarmas puedes dejar la pantalla encendida con el modo mesita, o pasar las alarmas al calendario de tu teléfono.')}</p>
      {canNotify() && !asked && <button type="button" className={plainBtn} onClick={async () => setAsked(await askNotify())}>{tr('Avisar también con una notificación')}</button>}
    </TopModal>
  )
}
