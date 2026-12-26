import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { labelOf, nextRing } from '../../sleep/alarms.js'
import { bedOf } from '../../sleep/sleep.js'
import { wallOf } from '../../sleep/zone.js'
import { useFmtTime, useNow } from '../../lib/useTime.js'
import { tr } from '../../lib/i18n.js'

// La pantalla no se apaga mientras esta pestaña se vea. El navegador suelta el bloqueo al ocultarla o con poca batería: se vuelve a pedir al volver.
function useWakeLock() {
  const [on, setOn] = useState(null) // null: pidiéndolo
  useEffect(() => {
    let lock = null
    let alive = true
    const ask = async () => {
      if (document.visibilityState !== 'visible' || (lock && !lock.released)) return
      try {
        const got = await navigator.wakeLock.request('screen')
        if (!alive) return got.release()
        lock = got
        setOn(true)
        got.addEventListener('release', () => { if (alive) setOn(false) })
      } catch { if (alive) setOn(false) }
    }
    ask()
    document.addEventListener('visibilitychange', ask)
    return () => { alive = false; document.removeEventListener('visibilitychange', ask); lock?.release().catch(() => {}) }
  }, [])
  return on
}

// Modo mesita: reloj sobre negro, sea cual sea el tema. El texto se mueve un poco cada minuto para no marcar la pantalla.
export default function Bedside({ api, alarms, onWake, onClose }) {
  const now = useNow()
  const show = useFmtTime()
  const awake = useWakeLock()
  const exit = useRef(null)
  const [from] = useState(() => document.activeElement)
  useEffect(() => {
    const root = document.getElementById('root')
    root.inert = true
    exit.current.focus({ preventScroll: true })
    const onKey = (e) => { if (e.key === 'Escape' && !e.defaultPrevented) onClose() }
    window.addEventListener('keydown', onKey)
    return () => { root.inert = false; from?.focus?.({ preventScroll: true }); window.removeEventListener('keydown', onKey) }
  }, [onClose, from])
  const ms = now.getTime()
  const next = alarms.list.map((a) => ({ a, n: nextRing(a, ms, api.zone, alarms.done) })).filter((x) => x.n).sort((x, y) => x.n.at - y.n.at)[0]
  const bed = bedOf(api.sleep, ms)
  const shift = [[0, 0], [10, 8], [-8, 14], [-12, -6], [6, -12]][Math.floor(ms / 60000) % 5]
  const btn = 'min-h-12 rounded-xl border border-white/30 px-5 text-sm text-white/80 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60'
  return createPortal(
    <div data-overlay role="dialog" aria-modal="true" aria-label={tr('Modo mesita')} className="fixed inset-0 z-[58] flex flex-col items-center justify-center gap-10 bg-black px-6 py-8 text-white/80">
      <div className="text-center" style={{ transform: `translate(${shift[0]}px, ${shift[1]}px)` }}>
        <p className="whitespace-nowrap text-[18vw] font-light leading-none tabular-nums sm:text-9xl">{show(wallOf(ms, api.zone).time)}</p>
        <p className="mt-4 break-words text-base">{next ? tr('{label} a las {time}', { label: labelOf(next.a), time: show(next.a.time) }) : tr('Sin alarmas encendidas')}</p>
      </div>
      <p className="max-w-sm text-center text-xs text-white/70" role="status">{awake === null ? '' : awake ? tr('La pantalla seguirá encendida mientras veas esto. Déjalo cargando y con volumen; no bloquees el teléfono.') : tr('Este navegador no deja mantener la pantalla encendida ahora. Si se apaga, la alarma puede no sonar.')}</p>
      <div className="flex flex-wrap justify-center gap-3">
        {bed ? <button type="button" className={btn} onClick={() => { onClose(); onWake() }}>{tr('Ya desperté')}</button> : <button type="button" className={btn} onClick={() => api.setBed(true)}>{tr('Me voy a dormir')}</button>}
        <button ref={exit} type="button" className={btn} onClick={onClose}>{tr('Salir')}</button>
      </div>
    </div>, document.body)
}
