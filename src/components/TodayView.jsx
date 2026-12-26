import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, Plus } from 'lucide-react'
import Fill from './Fill.jsx'
import HabitList from './HabitList.jsx'
import DailyCard, { DailySwitch } from './DailyCard.jsx'
import { FocusBar } from './FocusSound.jsx'
import QuitList from './QuitList.jsx'
import { FoodToday } from './food/FoodToday.jsx'
import SleepToday from './sleep/SleepToday.jsx'
import NewFolderButton from './NewFolderButton.jsx'
import { fmtLong, toKey } from '../lib/dates.js'
import { NO_HABITS } from '../lib/habits.js'
import { scheduledOn } from '../lib/timeline.js'
import { quitsOn } from '../lib/quit.js'
import { useToday } from '../lib/useToday.js'
import { Journal, NoteModal, Privacy } from './Journal.jsx'
import ChargeAlerts from './finance/ChargeAlerts.jsx'
import { linkBtn, plainBtn } from './cloud/status.js'
import { DIARY_AI, NOTES_AI } from '../lib/notes.js'
import { upcomingCharges } from '../lib/subs.js'
import { askSound } from '../lib/useUiSound.js'
import { tr } from '../lib/i18n.js'

// Cajón plegado: nota nueva y el diario de hoy, con los mismos formularios de Hábitos › Notas.
function QuickNotes({ api, today, onOpenNotes }) {
  const [adding, setAdding] = useState(false)
  const [saved, setSaved] = useState(false)
  const save = (note) => {
    const r = api.saveNote(note)
    if (r.ok) setSaved(true)
    return r
  }
  return (
    <>
      <details className="card group">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-2xl px-4 py-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 [&::-webkit-details-marker]:hidden">{tr('Notas rápidas y diario de hoy')}<ChevronDown size={16} aria-hidden="true" className="shrink-0 muted transition-transform group-open:rotate-180" />
        </summary>
        <div className="space-y-4 px-4 pb-4">
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className={`${plainBtn} inline-flex items-center gap-1.5`} onClick={() => { setSaved(false); setAdding(true) }}><Plus size={16} aria-hidden="true" />{tr('Nueva nota')}</button>
            <button type="button" className={`${linkBtn} min-h-9`} onClick={onOpenNotes}>{tr('Ver diario y notas')}</button>
          </div>
          <p className="text-sm text-ok" role="status">{saved ? tr('Nota guardada.') : ''}</p>
          <Privacy>{tr(NOTES_AI)} {tr(DIARY_AI)}</Privacy>
          <Journal api={api} today={today} compact />
        </div>
      </details>
      {adding && <NoteModal onSave={save} onClose={() => setAdding(false)} />}
    </>
  )
}

export default function TodayView({ habits, slips, quitRows, onSlip, isDone, onToggle, timers, onNewFolder, goalAlert, onOpenGoals, finance, onOpenFinance, notes, onOpenNotes, food, onOpenFood, sleep, resetDay, onOpenSleep, onNight, signals }) {
  const today = useToday()
  const key = toKey(today)
  const list = useMemo(() => scheduledOn(habits, [], today, key), [habits, today, key])
  const quits = useMemo(() => quitsOn(habits, [], slips, key, key), [habits, slips, key])
  const done = list.filter((h) => isDone(h.id, today)).length
  const full = list.length > 0 && done === list.length
  const wasFull = useRef(full)
  useEffect(() => { if (full && !wasFull.current) askSound('confirm'); wasFull.current = full }, [full])
  const charges = upcomingCharges(finance, key)
  const pct = list.length ? Math.round((done / list.length) * 100) : 0

  return (
    // escritorio (lg+): lo de hoy a la izquierda y, a la derecha, una columna fija con el progreso y la frase del día. En móvil esa columna queda
    // encima de la lista, con la frase plegada. La segunda fila es 1fr: si la columna es más alta que la lista, no la empuja hacia abajo.
    <section className="space-y-4 lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:grid-rows-[auto_1fr] lg:items-start lg:gap-x-8 lg:gap-y-5 lg:space-y-0">
      <div className="space-y-4">
        <header className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-sm muted">
              <p>{tr('Hoy')}</p>
              {/* el ::before agranda la zona que se pulsa sin ocupar sitio */}
              <DailySwitch className="ml-1 before:absolute before:-inset-2.5 before:content-['']" />
              <span aria-hidden="true" className="text-xs">{tr('Modo y sabiduría')}</span>
            </div>
            <h1 className="page-title mt-1">{fmtLong(today)}</h1>
          </div>
          <NewFolderButton onClick={onNewFolder} compact />
        </header>
        {goalAlert && (
          <div role="status" className="rounded-lg border border-warn/30 px-3 py-2 text-xs">
            <p className="break-words">{goalAlert.text}</p>
            <button type="button" className={`${linkBtn} min-h-9`} onClick={onOpenGoals}>{tr('Ver metas')}</button>
          </div>
        )}
        {charges.length > 0 && (
          <div>
            <ChargeAlerts charges={charges} base={finance.currency} />
            <button type="button" className={`${linkBtn} min-h-9`} onClick={onOpenFinance}>{tr('Ver en Finanzas')}</button>
          </div>
        )}
      </div>

      <aside aria-label={tr('Resumen de hoy')} className="space-y-4 lg:sticky lg:top-6 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:flex lg:flex-col-reverse lg:gap-5 lg:space-y-0">
        <DailyCard today={key} data={signals} />
        {list.length > 0 && (
          <div>
            <div className="mb-2 flex items-baseline justify-between text-sm">
              <span className="muted">{tr('{done} de {length} completados', { done, length: list.length })}</span>
              <span className="font-medium tabular-nums">{pct}%</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-ink-700">
              <Fill pct={pct} className={done === list.length ? 'bg-ok' : 'bg-accent'} />
            </div>
            {done === list.length && <p className="mt-3 text-sm text-ok">{tr('Día completo. Así se construye la constancia.')}</p>}
          </div>
        )}
      </aside>

      <div className="space-y-6 lg:col-start-1 lg:row-start-2">
        {(list.length > 0 || !quits.length) && <HabitList habits={list} date={today} isDone={isDone} onToggle={onToggle} timers={timers} empty={habits.length ? tr('Hoy no hay nada programado. Descansar también es parte de la constancia.') : tr(NO_HABITS)} />}
        <QuitList quits={quits} rows={quitRows} dayKey={key} today={key} date={today} onSlip={onSlip} />
        <FocusBar className="card" />
        <SleepToday api={sleep} today={key} day={resetDay} onOpen={onOpenSleep} onNight={onNight} />
        <FoodToday food={food} today={key} onOpen={onOpenFood} />
        <QuickNotes api={notes} today={key} onOpenNotes={onOpenNotes} />
      </div>
    </section>
  )
}
