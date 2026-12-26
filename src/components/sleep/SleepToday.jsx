import { Moon } from 'lucide-react'
import { plainBtn } from '../cloud/status.js'
import { hoursText, lightDay, pctOf } from '../../sleep/insight.js'
import { bedOf } from '../../sleep/sleep.js'
import { pct, tr } from '../../lib/i18n.js'

// Por qué hoy convendría aflojar, o ''. Solo se lee: no cambia metas, hábitos ni rachas.
export function lightText(api, today, day) {
  const light = lightDay(api.sleep.nights, today, api.range, day)
  if (!light) return ''
  return light.why === 'night' ? tr('Dormiste {hours}. Si puedes, quédate hoy con lo esencial.', { hours: hoursText(light.hours) }) : tr('Tu semana de sueño va corta. Si puedes, quédate hoy con lo esencial.')
}

// En Hoy, solo si ya se usa. day: corte de «Empezar de 0».
export default function SleepToday({ api, today, day, onOpen, onNight }) {
  const { sleep } = api
  const night = sleep.nights[today]
  const bed = bedOf(sleep, Date.now())
  if (!night && !bed && !Object.keys(sleep.nights).length) return null
  const light = lightText(api, today, day)
  return (
    <div className="card px-4 py-3 text-sm">
      <div className="flex min-h-9 items-center justify-between gap-3">
        <button type="button" onClick={onOpen} className="flex min-h-9 min-w-0 items-center gap-2 text-left font-medium hover:text-accent"><Moon size={16} aria-hidden="true" className="shrink-0 muted" />{tr('Sueño')}</button>
        {night ? <span className="text-right text-xs tabular-nums muted">{tr('{hours} · {pct} de tu objetivo', { hours: hoursText(night.durationHours), pct: pct(pctOf(night)) })}</span>
          : <button type="button" className={`${plainBtn} !px-3 !py-1.5`} onClick={() => onNight(bed ? Date.now() : 0)}>{bed ? tr('Ya desperté') : tr('Anotar')}</button>}
      </div>
      {light && <p className="mt-1 text-xs muted">{light} {tr('Es solo una sugerencia: tus metas y rachas siguen igual.')}</p>}
    </div>
  )
}
