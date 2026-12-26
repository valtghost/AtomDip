import { useState } from 'react'
import { SleepDial } from '../later.jsx'
import Modal, { ModalFooter, Switch } from '../finance/Modal.jsx'
import TimeField, { halfTime } from '../TimeField.jsx'
import { hoursText } from '../../sleep/insight.js'
import { bedOf, hoursOf, readNight } from '../../sleep/sleep.js'
import { wallOf } from '../../sleep/zone.js'
import { toKey } from '../../lib/dates.js'
import { tr } from '../../lib/i18n.js'

const minutes = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3))

// Anotar o corregir la noche que terminó hoy. wake: instante del despertar ya sabido (al apagar la alarma).
export default function NightModal({ api, wake, onClose }) {
  const { sleep, zone } = api
  const [day] = useState(() => toKey(new Date())) // si pasa la medianoche con esto abierto, ya no se guarda
  const old = sleep.nights[day]
  const [from, setFrom] = useState(() => { const s = old?.sleepStart || bedOf(sleep, Date.now()); return s ? wallOf(s, zone).time : '' })
  const [to, setTo] = useState(() => (old || wake ? wallOf(old?.wakeTime || wake, zone).time : ''))
  const [broken, setBroken] = useState(!!old?.broken)
  const [error, setError] = useState('')
  const { sleepStart, wakeTime } = readNight({ from, to }, Date.now(), zone)
  const hours = sleepStart && wakeTime ? hoursOf(sleepStart, wakeTime) : null
  const change = (fn) => (v) => { fn(v); setError('') }
  const submit = (e) => {
    e.preventDefault()
    const half = halfTime(e.currentTarget)
    if (half) return setError(half)
    const r = api.saveNight(day, { ...readNight({ from, to }, Date.now(), zone), broken })
    if (r.ok) onClose(); else setError(r.error)
  }
  const [clock] = useState(() => wallOf(Date.now(), zone).time)
  const early = Math.floor(minutes(clock) / 15) * 15
  const row = 'flex min-h-9 flex-wrap items-center justify-between gap-3 text-sm'
  return (
    <Modal title={old ? tr('Corregir el sueño de hoy') : tr('¿Cómo dormiste?')} onClose={onClose} onSubmit={submit} footer={<ModalFooter onClose={onClose} />}>
      <SleepDial from={from} to={to} hours={hours} goal={api.goal} now={clock} idle={{ from: 1380, to: early >= 240 && early < 600 ? early : 420 }} onChange={(x) => { setFrom(x.from); setTo(x.to); setError('') }} />
      <p className="text-center text-xs muted">{tr('Los puntos marcan ciclos de unos 90 min: son orientativos y varían de una persona a otra.')}</p>
      <div className={row}><span>{tr('Me dormí a las')}</span><TimeField value={from} label={tr('Hora de dormirse')} onChange={change(setFrom)} /></div>
      <div className={row}><span>{tr('Desperté a las')}</span><TimeField value={to} label={tr('Hora de despertar')} onChange={change(setTo)} /></div>
      <div className={row}><span>{tr('Me desperté varias veces')}</span><Switch checked={broken} onChange={setBroken} label={tr('Me desperté varias veces')} /></div>
      {hours !== null && <p className="text-sm" role="status">{tr('Total: {hours}.', { hours: hoursText(hours) })}</p>}
      <p className="text-xs muted">{tr('Pon la hora aproximada en que te dormiste, no la de acostarte. Solo se registra el despertar de hoy.')}</p>
      {error && <p className="text-sm text-danger" role="alert">{error}</p>}
    </Modal>
  )
}
