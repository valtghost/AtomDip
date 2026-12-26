import { useState } from 'react'
import { Moon, Pencil, Sunrise } from 'lucide-react'
import { Field, Segmented } from '../finance/Modal.jsx'
import Fill from '../Fill.jsx'
import Select from '../Select.jsx'
import HoldToDeleteButton from '../HoldToDeleteButton.jsx'
import { linkBtn, plainBtn, primaryBtn } from '../cloud/status.js'
import AlarmsPanel from './AlarmsPanel.jsx'
import SleepWeek from './SleepWeek.jsx'
import { bandOf, bandText, drowsyOf, hoursText, pctOf, weekOf } from '../../sleep/insight.js'
import { bedOf, GOAL_LIMITS } from '../../sleep/sleep.js'
import { wallOf, zoneOf } from '../../sleep/zone.js'
import { toKey } from '../../lib/dates.js'
import { useFmtTime, useNow } from '../../lib/useTime.js'
import { fmtDec, pct, tr } from '../../lib/i18n.js'

const GOALS = Array.from({ length: (GOAL_LIMITS[1] - GOAL_LIMITS[0]) * 2 + 1 }, (_, i) => GOAL_LIMITS[0] + i / 2)

// Hábitos › Sueño. day: corte de «Empezar de 0» · tab: 'sleep' | 'alarms' · onNight(despertar): abre el registro
export default function SleepView({ api, alarms, habits, region, onRegion, day, tab, onTab, onNight, onBedside }) {
  return (
    <div className="space-y-5">
      <Segmented sound="off" label={tr('Sueño y alarmas')} className="sm:max-w-xs" options={[['sleep', tr('Mi sueño')], ['alarms', tr('Alarmas')]]} value={tab} onChange={onTab} />
      {tab === 'alarms' ? <AlarmsPanel api={api} alarms={alarms} habits={habits} region={region} onRegion={onRegion} onBedside={onBedside} />
        : (
          <>
            <Night api={api} day={day} onNight={onNight} />
            <SleepWeek api={api} day={day} />
            <Goal api={api} />
            <p className="text-xs muted">{tr('Información general, no consejo médico. Tu sueño no se envía a la IA ni aparece en tu perfil público; con sesión, se copia en tu cuenta. Si te preocupa cómo duermes, habla con un profesional de salud.')}</p>
          </>
        )}
    </div>
  )
}

function Night({ api, day, onNight }) {
  const now = useNow()
  const show = useFmtTime()
  const { sleep, range } = api
  const today = toKey(now)
  const night = sleep.nights[today]
  const bed = bedOf(sleep, now.getTime())
  if (!night) {
    return (
      <section className="card space-y-3 px-4 py-4" aria-label={tr('Hoy')}>
        <h2 className="section-title">{bed ? tr('Que descanses') : tr('¿Cómo dormiste?')}</h2>
        <p className="text-sm muted">{bed ? tr('Anotado a las {time}. Al despertar, pulsa el botón o apaga tu alarma de despertar.', { time: show(wallOf(bed, api.zone).time) }) : tr('Anota a qué hora te dormiste y despertaste, o pulsa «Me voy a dormir» esta noche.')}</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={`${primaryBtn} inline-flex items-center gap-1.5`} onClick={() => onNight(bed ? Date.now() : 0)}><Sunrise size={16} aria-hidden="true" />{bed ? tr('Ya desperté') : tr('Anotar mi sueño')}</button>
          <BedButton api={api} bed={bed} />
        </div>
      </section>
    )
  }
  const band = bandOf(night, range)
  const { title, lines } = bandText(band, range)
  const zone = zoneOf(night)
  const time = (ms) => show(wallOf(ms, zone).time)
  const score = pctOf(night)
  const drowsy = drowsyOf(night, weekOf(sleep.nights, today, range, day).debt, range)
  return (
    <section className="card space-y-4 px-4 py-4" aria-label={tr('Hoy')}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-3xl font-semibold tabular-nums">{hoursText(night.durationHours)}</p>
          <p className="text-sm muted">{tr('De {from} a {to}', { from: time(night.sleepStart), to: time(night.wakeTime) })}</p>
        </div>
        <div className="flex shrink-0">
          <button type="button" className="icon-btn" onClick={() => onNight(0)} aria-label={tr('Corregir el sueño de hoy')} title={tr('Corregir')}><Pencil size={16} /></button>
          <HoldToDeleteButton exitTarget={null} className="icon-btn hover:!text-danger" onConfirm={() => api.removeNight(today)} label={tr('Eliminar el sueño de hoy')} confirmText={tr('¿Eliminar el registro de sueño de hoy?')} />
        </div>
      </div>
      <div className="space-y-1.5">
        <div className="flex justify-between text-sm"><span className="muted">{tr('De tu objetivo de {hours}', { hours: hoursText(night.goal) })}</span><span className="font-medium tabular-nums">{pct(score)}</span></div>
        <div className="h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-ink-700"><Fill pct={score} className={band === 'short' ? 'bg-warn' : 'bg-accent'} /></div>
      </div>
      <div className="space-y-1.5" role="status">
        <h3 className={`text-sm font-medium ${band === 'short' ? 'text-warn' : ''}`}>{title}</h3>
        <ul className="list-disc space-y-1 pl-5 text-sm">{lines.map((l) => <li key={l}>{l}</li>)}</ul>
      </div>
      <div className="space-y-1.5 border-t border-slate-200/70 pt-3 text-sm dark:border-ink-700/60">
        <h3 className="font-medium">{tr('Cuándo puede bajar tu alerta')}</h3>
        <p>{tr('Al despertar: hasta cerca de las {time}.', { time: time(drowsy.inertia.end) })}</p>
        <p>{drowsy.dip ? tr('Por la tarde: entre las {from} y las {to}.', { from: time(drowsy.dip.start), to: time(drowsy.dip.end) }) : tr('Por la tarde: sin estimación, porque despertaste fuera del horario de 4:00 a 11:00.')}</p>
        <p>{drowsy.level === 'high' ? tr('Con la falta de sueño de la semana, puede notarse bastante.') : drowsy.level === 'mid' ? tr('Con la falta de sueño de la semana, puede notarse algo más.') : tr('Sin apenas falta de sueño esta semana, puede ser leve.')}</p>
        <p className="text-xs muted">{tr('Estimación orientativa (no médica).')}</p>
        <details className="text-xs muted">
          <summary className="min-h-9 cursor-pointer rounded text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60">{tr('Cómo se calcula')}</summary>
          <p className="mt-1">{tr('Suma tres cosas: la torpeza al despertar (30 min, o 60 si dormiste poco o mal), el bajón natural de la tarde (entre las 14:30 y 8 horas después de despertar) y el cansancio que se acumula mientras estás despierto, en parte por la adenosina, que aquí se aproxima con las horas que te faltaron en 7 días y adelanta la franja hasta una hora. Varía mucho entre personas.')}</p>
        </details>
      </div>
      <BedButton api={api} bed={bed} />
    </section>
  )
}

function BedButton({ api, bed }) {
  return <button type="button" className={`${plainBtn} inline-flex items-center gap-1.5`} onClick={() => api.setBed(!bed)}><Moon size={16} aria-hidden="true" />{bed ? tr('Cancelar «Me voy a dormir»') : tr('Me voy a dormir')}</button>
}

// Bajar de la base pide un segundo toque y dice por qué. Nunca cambia la calificación.
function Goal({ api }) {
  const { goal, range: [min, max], minor } = api
  const [low, setLow] = useState(null)
  const [error, setError] = useState('')
  const save = (h) => { const r = api.setGoal(h); setLow(null); setError(r.ok ? '' : r.error) }
  const list = GOALS.includes(goal) ? GOALS : [...GOALS, goal].sort((a, b) => a - b)
  return (
    <section className="card space-y-3 px-4 py-4" aria-label={tr('Objetivo de sueño')}>
      <div className="sm:max-w-xs">
        <Field label={tr('Objetivo de sueño')} hint={minor ? tr('Para tu edad lo habitual es de {min} a {max} h.', { min, max }) : tr('En adultos: 7 h como mínimo; lo habitual, de 7 a 9 h.')}>
          <Select value={low ?? goal} onChange={(h) => (h < min ? setLow(h) : save(h))} options={list.map((h) => [h, `${fmtDec(h)} h`])} />
        </Field>
      </div>
      {low !== null && (
        <div role="alert" className="space-y-2 rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-sm">
          <p>{tr('{hours} h queda por debajo de las {min} h recomendadas para tu edad. Tu porcentaje subirá, pero la calificación y los avisos seguirán usando {min} h.', { hours: fmtDec(low), min })}</p>
          <div className="flex flex-wrap gap-4"><button type="button" className={`${linkBtn} min-h-9`} onClick={() => save(low)}>{tr('Guardar igualmente')}</button><button type="button" className={`${linkBtn} min-h-9`} onClick={() => setLow(null)}>{tr('Dejar {hours} h', { hours: fmtDec(goal) })}</button></div>
        </div>
      )}
      {error && <p className="text-sm text-danger" role="alert">{error}</p>}
      <p className="text-xs muted">{tr('Vale desde la próxima noche que anotes. Las guardadas conservan el objetivo que tenían.')}</p>
    </section>
  )
}
