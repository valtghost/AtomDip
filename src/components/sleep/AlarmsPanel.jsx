import { useState } from 'react'
import { CalendarPlus, Globe, MoonStar, Pencil, Play, Plus } from 'lucide-react'
import Modal, { Field, fieldCls, ModalFooter, Segmented, Switch } from '../finance/Modal.jsx'
import Select from '../Select.jsx'
import TimeField, { halfTime } from '../TimeField.jsx'
import HoldToDeleteButton from '../HoldToDeleteButton.jsx'
import { linkBtn, plainBtn, primaryBtn } from '../cloud/status.js'
import RegionPicker from './RegionPicker.jsx'
import { RegionNote } from './RegionSettings.jsx'
import { activeAlarms, labelOf, LIMIT, nextRing, onceDate } from '../../sleep/alarms.js'
import { alarmPref, askNotify, canNotify, mayNotify } from '../../sleep/alarmPref.js'
import { calendarFile } from '../../sleep/ics.js'
import { MAX_ALARMS, KINDS, SNOOZES, TONES } from '../../sleep/sleep.js'
import { cityOf, deviceZone, offsetText, sameClock, wallOf } from '../../sleep/zone.js'
import { countryName, countryOf } from '../../sleep/regions.js'
import { playAlarm } from '../../lib/alarm.js'
import { dayLetter } from '../../lib/dates.js'
import { fmtOnce, freqLabel } from '../../lib/habits.js'
import { sortByTime, timeOf } from '../../lib/times.js'
import { downloadFile } from '../../lib/useStore.js'
import { useFmtTime, useNow } from '../../lib/useTime.js'
import { dayName, tr } from '../../lib/i18n.js'

const freqOf = (a) => freqLabel(a.date ? { type: 'once', date: a.date } : a.days.length === 7 ? { type: 'daily' } : { type: 'weekly', days: a.days })

export default function AlarmsPanel({ api, alarms, habits, region, onRegion, onBedside }) {
  const now = useNow().getTime()
  const show = useFmtTime()
  const pref = alarmPref.use()
  const { sleep, zone } = api
  const [open, setOpen] = useState(null) // null | { alarm? } | 'region'
  const [msg, setMsg] = useState('')
  // Las de hábitos con hora, encendidas o no: se ven con lo que diga el hábito. Las de un hábito sin hora no se enseñan.
  const own = sleep.alarms.map((a) => {
    if (a.kind !== 'habit') return { ...a, name: labelOf(a) }
    const live = activeAlarms([{ ...a, on: true }], habits)[0]
    return live && { ...a, ...live, on: a.on, name: live.label }
  }).filter(Boolean)
  const list = sortByTime(own, (a) => a.time)
  const active = activeAlarms(sleep.alarms, habits)
  const other = habits.some((h) => timeOf(h) && !sleep.alarms.some((a) => a.habitId === h.id))
  const next = active.map((a) => ({ a, n: nextRing(a, now, zone, alarms.done) })).filter((x) => x.n).sort((x, y) => x.n.at - y.n.at)[0]
  const device = deviceZone()
  const whenText = (n) => { const today = wallOf(now, zone).key; return n.key === today ? tr('hoy') : fmtOnce(n.key) }
  const live = (a) => a.on && (!a.date || !!nextRing(a, now, zone, alarms.done))
  const toggle = (a, on) => {
    const r = a.kind === 'habit' ? api.linkHabit(a.habitId, on) : api.patchAlarm(a.id, { on, ...(on && a.date ? { date: onceDate(a.time, Date.now(), zone) } : {}) })
    setMsg(r.ok ? '' : r.error)
  }
  const exportAll = () => {
    const text = calendarFile(active, Date.now(), zone)
    if (!text) return setMsg(tr('No hay alarmas encendidas para pasar al calendario.'))
    downloadFile('atomdip.ics', text, 'text/calendar;charset=utf-8')
    setMsg(tr('Abre el archivo con el calendario de tu teléfono y comprueba que el aviso esté activado: algunos calendarios no conservan el del archivo.'))
  }
  return (
    <div className="space-y-5">
      <p role="note" className="rounded-xl border border-warn/40 bg-warn/10 px-4 py-3 text-sm">{tr(LIMIT)}</p>

      <section className="card space-y-2 px-4 py-3" aria-label={tr('Zona horaria de las alarmas')}>
        <div className="flex items-center justify-between gap-3">
          <p className="min-w-0 text-sm"><span className="block font-medium">{[countryName(region?.country), cityOf(zone)].filter(Boolean).join(' · ')}</span><span className="block text-xs tabular-nums muted">{tr('Ahora son las {time} ({offset})', { time: show(wallOf(now, zone).time), offset: offsetText(now, zone) })}</span></p>
          <button type="button" className={`${plainBtn} inline-flex shrink-0 items-center gap-1.5 !px-3`} onClick={() => setOpen('region')}><Globe size={16} aria-hidden="true" />{tr('Cambiar región')}</button>
        </div>
        {!sameClock(zone, device, now) && <p className="text-xs text-warn">{tr('Tu dispositivo marca otra hora ({city}). Las alarmas siguen la zona elegida.', { city: cityOf(device) })} <button type="button" className={`${linkBtn} min-h-9`} onClick={() => { const r = onRegion({ country: countryOf(device), zone: device }); setMsg(r.ok ? '' : r.error) }}>{tr('Usar la de este dispositivo')}</button></p>}
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm" role="status">{!pref.ring ? tr('Las alarmas están apagadas en este navegador.') : next ? tr('Próxima: {label}, {day} a las {time}', { label: next.a.kind === 'habit' ? next.a.label : labelOf(next.a), day: whenText(next.n), time: show(next.a.time) }) : tr('No hay alarmas programadas.')}{pref.ring && next && !sameClock(zone, device, now) && <span className="block muted">{tr('En tu dispositivo serán las {time}.', { time: show(wallOf(next.n.at, device).time) })}</span>}</p>
        <button type="button" disabled={sleep.alarms.length >= MAX_ALARMS} className={`${primaryBtn} inline-flex items-center gap-1.5`} onClick={() => setOpen({})}><Plus size={16} aria-hidden="true" />{tr('Nueva alarma')}</button>
      </div>

      {list.length > 0 && (
        <ul className="rows">
          {list.map((a) => (
            <li key={a.id} className="flex items-center gap-2 px-4 py-3">
              <div className={`min-w-0 flex-1 ${live(a) ? '' : 'opacity-60'}`}>
                <p className="text-2xl font-semibold tabular-nums">{show(a.time)}</p>
                <p className="break-words text-sm">{a.name}</p>
                <p className="text-xs muted">{a.kind === 'habit' ? tr('Hábito · {freq}', { freq: freqOf(a) }) : freqOf(a)}{a.on && !live(a) && ` · ${tr('ya pasó')}`}</p>
              </div>
              <button type="button" className="icon-btn shrink-0" onClick={() => setOpen({ alarm: a })} aria-label={tr('Editar la alarma {name}', { name: a.name })} title={tr('Editar')}><Pencil size={16} /></button>
              <HoldToDeleteButton className="icon-btn shrink-0 hover:!text-danger" onConfirm={() => api.removeAlarm(a.id)} label={tr('Eliminar la alarma {name}', { name: a.name })} confirmText={tr('¿Eliminar esta alarma?')} />
              <Switch checked={live(a)} onChange={(on) => toggle(a, on)} label={tr('Alarma {name}', { name: a.name })} />
            </li>
          ))}
        </ul>
      )}
      {other && <p className="text-xs muted">{tr('Para añadir la de un hábito con hora, usa la campana en su fila o el interruptor al editarlo.')}</p>}
      {msg && <p className="text-sm" role="status">{msg}</p>}

      <section className="card space-y-3 px-4 py-4" aria-label={tr('En este navegador')}>
        <h2 className="section-title">{tr('En este navegador')}</h2>
        <div className="flex min-h-9 items-center justify-between gap-3 text-sm"><span>{tr('Sonar aquí')}</span><Switch checked={pref.ring} onChange={(ring) => alarmPref.set({ ring })} label={tr('Sonar aquí')} /></div>
        {canNotify() ? <div className="flex min-h-9 items-center justify-between gap-3 text-sm"><span>{tr('Notificación si la pestaña está oculta')}</span><Switch checked={pref.notify && mayNotify()} onChange={(on) => (on ? askNotify() : alarmPref.set({ notify: false }))} label={tr('Notificación si la pestaña está oculta')} /></div>
          : <p className="text-xs muted">{tr('Las notificaciones no están disponibles o están bloqueadas en este navegador.')}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="button" className={`${plainBtn} inline-flex items-center gap-1.5`} onClick={onBedside}><MoonStar size={16} aria-hidden="true" />{tr('Modo mesita')}</button>
          <button type="button" className={`${plainBtn} inline-flex items-center gap-1.5`} onClick={exportAll}><CalendarPlus size={16} aria-hidden="true" />{tr('Pasar al calendario (.ics)')}</button>
        </div>
        <p className="text-xs muted">{tr('El modo mesita deja la pantalla encendida con el reloj: es la forma más fiable de que suene aquí. Déjalo cargando, con volumen. El archivo de calendario usa la hora local de tu teléfono.')}</p>
      </section>

      {open === 'region' && (
        <Modal title={tr('País y zona horaria')} onClose={() => setOpen(null)} footer={<div className="flex justify-end"><button type="button" className={primaryBtn} onClick={() => setOpen(null)}>{tr('Listo')}</button></div>}>
          <RegionPicker value={region} onChange={(r) => { const x = onRegion(r); setMsg(x.ok ? '' : x.error) }} />
          <RegionNote />
        </Modal>
      )}
      {open && open !== 'region' && <AlarmModal api={api} alarm={open.alarm} zone={zone} onClose={() => setOpen(null)} />}
    </div>
  )
}

function AlarmModal({ api, alarm, zone, onClose }) {
  const linked = alarm?.kind === 'habit' // su hora, sus días y su nombre son los del hábito
  const [f, setF] = useState(() => ({ kind: alarm?.kind || 'wake', label: alarm?.label || '', time: alarm?.time || '07:00', days: alarm ? alarm.days || [] : [0, 1, 2, 3, 4], tone: alarm?.tone || 'bells', snooze: alarm?.snooze ?? 10 }))
  const [error, setError] = useState('')
  const set = (patch) => { setF({ ...f, ...patch }); setError('') }
  const submit = (e) => {
    e.preventDefault()
    const half = halfTime(e.currentTarget)
    if (half) return setError(half)
    const { tone, snooze } = f
    const r = linked ? api.patchAlarm(alarm.id, { tone, snooze }) : api.saveAlarm({ ...f, ...(alarm ? { id: alarm.id } : {}), on: true, ...(f.days.length || !f.time ? {} : { date: onceDate(f.time, Date.now(), zone) }) })
    if (r.ok) onClose(); else setError(r.error)
  }
  return (
    <Modal title={alarm ? tr('Editar alarma') : tr('Nueva alarma')} onClose={onClose} onSubmit={submit} footer={<ModalFooter onClose={onClose} />}>
      {linked ? <p className="text-sm">{tr('«{name}»: la hora y los días se cambian en el propio hábito.', { name: alarm.name })}</p> : (
        <>
          <Segmented label={tr('Tipo de alarma')} options={KINDS} value={f.kind} onChange={(kind) => set({ kind })} />
          <div className="flex min-h-9 items-center justify-between gap-3 text-sm"><span>{tr('Hora')}</span><TimeField value={f.time} label={tr('Hora')} onChange={(time) => set({ time })} /></div>
          <Field label={tr('Etiqueta (opcional)')}><input className={fieldCls} maxLength={40} value={f.label} onChange={(e) => set({ label: e.target.value })} /></Field>
          <div className="space-y-1.5" role="group" aria-label={tr('Días')}>
            <span className="text-xs muted">{f.days.length ? tr('Días') : tr('Sin días: suena una sola vez')}</span>
            <div className="flex justify-between gap-1.5">
              {[0, 1, 2, 3, 4, 5, 6].map((i) => (
                <button type="button" key={i} title={dayName(i)} aria-label={dayName(i)} aria-pressed={f.days.includes(i)} onClick={() => set({ days: f.days.includes(i) ? f.days.filter((x) => x !== i) : [...f.days, i] })}
                  className={`h-10 flex-1 rounded-lg border text-sm font-medium ${f.days.includes(i) ? 'border-accent bg-accent text-on-accent' : 'border-slate-300 muted hover:border-slate-400 dark:border-ink-600'}`}>{dayLetter(i)}</button>
              ))}
            </div>
          </div>
          {f.kind === 'wake' && <p className="text-xs muted">{tr('Al apagarla se registra tu despertar en Sueño.')}</p>}
        </>
      )}
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1"><Field label={tr('Tono')}><Select value={f.tone} onChange={(tone) => set({ tone })} options={TONES} /></Field></div>
        <button type="button" className="icon-btn shrink-0" onClick={async () => { if (!(await playAlarm({ owner: 'test', tone: f.tone }))) setError(tr('Este navegador no dejó sonar el tono.')) }} aria-label={tr('Probar el tono')} title={tr('Probar el tono')}><Play size={16} /></button>
      </div>
      <Field label={tr('Posponer')}><Select value={f.snooze} onChange={(snooze) => set({ snooze })} options={SNOOZES.map((n) => [n, n ? tr('{n} min, hasta 3 veces', { n }) : tr('Sin posponer')])} /></Field>
      {error && <p className="text-sm text-danger" role="alert">{error}</p>}
    </Modal>
  )
}
