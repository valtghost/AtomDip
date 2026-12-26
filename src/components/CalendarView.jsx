import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, ListFilter, NotebookPen } from 'lucide-react'
import HabitList from './HabitList.jsx'
import DayTimeline from './DayTimeline.jsx'
import { DayNotes, DayPlan } from './notes/DayPlan.jsx'
import Menu, { MenuChoice } from './Menu.jsx'
import QuitList from './QuitList.jsx'
import { FinanceDayList, FinanceLines, FinanceMarks } from './CalendarFinance.jsx'
import { addDays, dayLetter, fmtLong, fmtMonth, fmtShort, fromKey, isSameDay, monthGrid, toKey, weekDays } from '../lib/dates.js'
import { colorOf, colorText, NO_HABITS } from '../lib/habits.js'
import { isFolder } from '../lib/folders.js'
import { scheduledOn } from '../lib/timeline.js'
import { quitsOn } from '../lib/quit.js'
import { CALENDAR_FILTERS, compactOrder, financeByDay, normalizeFilter, showsFinance, showsHabits } from '../lib/calendarFinance.js'
import { notesOn } from '../lib/notes.js'
import { useDragDay } from '../lib/drag.js'
import { timeOf } from '../lib/times.js'
import { useToday } from '../lib/useToday.js'
import { useFmtTime } from '../lib/useTime.js'
import PillGroup from './SlidingPill.jsx'
import { tr, langOf } from '../lib/i18n.js'

const FILTER_KEY = 'atomdip:calendar-filter' // preferencia de vista, aparte de los datos
const readFilter = () => {
  try { return normalizeFilter(localStorage.getItem(FILTER_KEY)) } catch { return 'all' }
}

const SEG_CLS = 'flex rounded-lg border border-slate-200 p-0.5 text-sm dark:border-ink-700'
const segBtn = (on) => `relative rounded-md px-2 py-1 sm:px-3 ${on ? 'font-medium text-accent' : 'muted'}`

// `finance` es el estado de Finanzas (solo lectura); `onOpenFinance(item)` lleva a la pestaña Finanzas.
// `notes`: useNotes · `plan`: programar una nota (usePlan) · `onOpenNote(clave)`: la abre en el bloc flotante.
// `archive`: cómo eran los hábitos antes (los días pasados se ven como fueron). Solo se marca hoy.
export default function CalendarView({ purgedTo = '', yearArchive, habits, archive, slips, quitRows, onSlip, isDone, onToggle, timers, finance, debts, onOpenFinance, notes, plan, onOpenNote }) {
  const [mode, setMode] = useState('month')
  const [cursor, setCursor] = useState(() => new Date())
  const [selected, setSelected] = useState(() => new Date())
  const [filter, setFilter] = useState(readFilter)
  const today = useToday()
  const todayKey = toKey(today)
  const show = useFmtTime()
  // Al pasar la medianoche, quien miraba «hoy» sigue mirando hoy.
  const lastToday = useRef(todayKey)
  useEffect(() => {
    const before = lastToday.current
    lastToday.current = todayKey
    if (before !== todayKey) setSelected((d) => (toKey(d) === before ? today : d))
  }, [today, todayKey])
  useDragDay(useCallback((k) => setSelected(fromKey(k)), [])) // arrastrando una nota, detenerse en un día lo abre
  const noted = useMemo(() => new Set(notes.notes.notes.map((n) => n.day)), [notes.notes])
  const withHabits = showsHabits(filter)
  const withFinance = showsFinance(filter)

  const days = useMemo(
    () => (mode === 'month' ? monthGrid(cursor.getFullYear(), cursor.getMonth()) : weekDays(cursor)),
    [mode, cursor, langOf()]
  )

  const finByDay = useMemo(() => financeByDay(finance, { from: toKey(days[0]), to: toKey(days[days.length - 1]), today: todayKey, debts }), [finance, debts, days, todayKey, langOf()])
  // El día elegido puede quedar fuera de la rejilla al cambiar de mes: se calcula aparte.
  const selFinance = useMemo(() => {
    const k = toKey(selected)
    return financeByDay(finance, { from: k, to: k, today: todayKey, debts }).get(k) || []
  }, [finance, debts, selected, todayKey, langOf()])

  // Al elegir otro día, su detalle empieza desde arriba; la semana estrecha arranca en hoy.
  const gridRef = useRef(null)
  const sideRef = useRef(null)
  const selDay = toKey(selected)
  useEffect(() => { sideRef.current.scrollTop = 0 }, [selDay])
  useEffect(() => {
    const box = gridRef.current
    const cell = mode === 'week' && box.querySelector('[data-today]')
    box.scrollLeft = cell ? cell.offsetLeft - (box.clientWidth - cell.offsetWidth) / 2 : 0
  }, [mode, cursor])

  const chooseFilter = (f) => {
    setFilter(f)
    try { localStorage.setItem(FILTER_KEY, f) } catch {}
  }

  const move = (dir) =>
    setCursor((c) => (mode === 'month' ? new Date(c.getFullYear(), c.getMonth() + dir, 1) : addDays(c, dir * 7)))

  const goToday = () => { setCursor(new Date()); setSelected(new Date()) }

  const title = mode === 'month' ? fmtMonth(cursor) : `${fmtShort(days[0])} – ${fmtShort(days[6])}`
  // Carpeta: subtareas hechas ese día, p. ej. «2/5».
  const countOf = (h, d) => (isFolder(h) ? `${h.items.filter((i) => isDone(i.id, d)).length}/${h.items.length}` : '')
  const dueOn = (d) => scheduledOn(habits, archive, d, todayKey)
  const selList = dueOn(selected)
  const selKey = toKey(selected)
  const filterLabel = CALENDAR_FILTERS.find(([k]) => k === filter)?.[1]
  const selQuits = withHabits ? quitsOn(habits, archive, slips, selKey, todayKey) : []
  // Año archivado (oculto, se puede reabrir) o borrado: cada sección tiene su corte.
  const moneyCut = finance.purged?.to || ''
  const habitsOff = (k) => k <= purgedTo || !!yearArchive.hidden('habits', k)
  const moneyOff = (k) => k <= moneyCut || !!yearArchive.hidden('finance', k)
  const habitsGone = habitsOff(selKey)
  const moneyGone = moneyOff(selKey)

  return (
    // escritorio (lg+): calendario ancho a la izquierda y detalle del día en un panel lateral (sticky).
    <section className="space-y-5 lg:grid lg:grid-cols-[minmax(0,1fr)_18rem] lg:items-start lg:gap-x-8 lg:gap-y-5 xl:grid-cols-[minmax(0,1fr)_20rem] lg:space-y-0">
      {/* Título y flechas a la izquierda; Mes/Semana y el filtro (en su menú) a la derecha. */}
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-2 lg:col-span-2">
        <h1 className="page-title lg:mr-auto">{title}</h1>
        {/* pastillas deslizantes (SlidingPill) */}
        <div className="order-last flex w-full items-center justify-between gap-2 lg:w-auto">
          <PillGroup index={mode === 'month' ? 0 : 1} pillClassName="rounded-md pill-on" className={SEG_CLS}>
            {[['month', tr('Mes')], ['week', tr('Semana')]].map(([k, l]) => (
              <button key={k} onClick={() => setMode(k)} className={segBtn(mode === k)}>{l}</button>
            ))}
          </PillGroup>
          <Menu label={tr('Mostrar en el calendario: {filterLabel}', { filterLabel })} title={tr('Qué mostrar')} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm muted hover:bg-slate-100 dark:hover:bg-ink-700" icon={<><ListFilter size={16} aria-hidden="true" />{filterLabel}</>}>
            {(close) => <MenuChoice label={tr('Mostrar')} options={CALENDAR_FILTERS} value={filter} onChange={(k) => { chooseFilter(k); close() }} />}
          </Menu>
        </div>
        <div className="flex items-center gap-1 sm:gap-2">
          <button className="icon-btn" onClick={() => move(-1)} aria-label={tr('Anterior')}><ChevronLeft size={18} /></button>
          <button className="rounded-lg px-2.5 py-1.5 text-sm muted hover:bg-slate-100 dark:hover:bg-ink-700" onClick={goToday}>{tr('Hoy')}</button>
          <button className="icon-btn" onClick={() => move(1)} aria-label={tr('Siguiente')}><ChevronRight size={18} /></button>
        </div>
      </div>

      {/* Desde lg, calendario y panel se desplazan por dentro si no caben en la ventana; al llegar a su tope sigue la página. Debajo de lg
          no hay altura máxima: todo va en el desplazamiento de la página. La semana, en pantallas estrechas, se desliza a los lados. */}
      <div ref={gridRef} tabIndex={mode === 'week' ? 0 : undefined} role={mode === 'week' ? 'region' : undefined} aria-label={mode === 'week' ? tr('Semana') : undefined}
        className="card calendar-scroll p-2 sm:p-3 lg:col-start-1 lg:row-start-2">
       <div className={mode === 'week' ? 'min-w-[38rem] sm:min-w-0' : ''}>
        <div className="calendar-days mb-1 grid grid-cols-7 bg-white text-center text-xs muted dark:bg-ink-900">
          {[0, 1, 2, 3, 4, 5, 6].map((i) => <div key={i} className="py-1.5">{dayLetter(i)}</div>)}
        </div>
        {/* imán: en la rejilla (42 celdas juntas) se atenúa para que las celdas vecinas no se pisen */}
        <div className="grid grid-cols-7 gap-1" style={{ '--magnet-strength': 0.6 }}>
          {days.map((d) => {
            const list = withHabits && !habitsOff(toKey(d)) ? dueOn(d) : []
            const fins = withFinance && !moneyOff(toKey(d)) ? compactOrder(finByDay.get(toKey(d)) || []) : []
            const outside = mode === 'month' && d.getMonth() !== cursor.getMonth()
            const isSel = isSameDay(d, selected)
            const isToday = isSameDay(d, today)
            const archived = (withHabits && habitsOff(toKey(d))) || (withFinance && moneyOff(toKey(d)))
            return (
              // imán: la celda se acerca al cursor y su contenido (número, puntos, etiquetas) algo más
              <button
                key={d.toISOString()}
                data-magnet
                data-cell={toKey(d)}
                data-today={isToday || undefined}
                aria-current={isToday ? 'date' : undefined}
                onClick={() => setSelected(d)}
                className={`relative flex flex-col items-center gap-1.5 rounded-xl border px-1 pb-2 pt-1.5 text-sm ${mode === 'week' ? 'min-h-[7.5rem] sm:min-h-[9rem] lg:min-h-[12rem]' : 'min-h-[3.75rem] sm:min-h-[5.5rem] lg:min-h-[7.5rem]'} ${
                  isSel ? 'border-accent/70 bg-accent/5' : 'border-transparent hover:bg-slate-100 dark:hover:bg-ink-800'
                } ${outside ? 'opacity-35' : ''}`}
              >
                {noted.has(toKey(d)) && <NotebookPen size={10} aria-hidden="true" className="absolute right-1 top-1 text-accent" />}
                {/* Un solo hijo con todo: el imán mueve los hijos directos, y cada uno es una transición más por celda y fotograma. */}
                <span className="flex w-full flex-col items-center gap-1.5">
                <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs tabular-nums ${isToday ? 'bg-accent font-semibold text-on-accent' : ''}`}>{d.getDate()}</span>
                {noted.has(toKey(d)) && <span className="sr-only">{tr('Con notas')}</span>}

                {mode === 'month' ? (
                  <>
                    {/* móvil: puntos */}
                    {list.length > 0 && <span className="flex flex-wrap justify-center gap-1 sm:hidden">
                      {list.slice(0, 6).map((h) => <Dot key={h.id} h={h} done={isDone(h.id, d)} />)}
                    </span>}
                    {fins.length > 0 && <FinanceMarks items={fins} className="sm:hidden" />}
                    {/* escritorio: etiquetas compactas (3; desde lg, celdas más altas con hasta 5) */}
                    {list.length > 0 && <span className="hidden w-full flex-col gap-0.5 sm:flex">
                      {list.slice(0, 5).map((h, i) => <Chip key={h.id} h={h} count={countOf(h, d)} done={isDone(h.id, d)} className={i >= 3 ? 'hidden lg:block' : ''} />)}
                      {list.length > 3 && <span className="text-[10px] muted lg:hidden">+{list.length - 3}</span>}
                      {list.length > 5 && <span className="hidden text-[10px] muted lg:block lg:text-[.625rem]">+{list.length - 5}</span>}
                    </span>}
                    {/* finanzas: 1 línea (2 desde lg) bajo los hábitos; con el filtro Finanzas, 3 y 5 */}
                    {fins.length > 0 && <FinanceLines items={fins} max={withHabits ? 1 : 3} maxLg={withHabits ? 2 : 5} className="hidden sm:flex" />}
                  </>
                ) : (
                  <>
                    {list.length > 0 && <span className="flex w-full flex-col gap-1">
                      {list.map((h) => <Chip key={h.id} h={h} time={show(timeOf(h))} count={countOf(h, d)} done={isDone(h.id, d)} />)}
                    </span>}
                    {fins.length > 0 && <FinanceLines items={fins} amounts currency={finance.currency} className="flex" />}
                  </>
                )}
                {fins.length > 0 && <span className="sr-only">{tr('Finanzas: {x}', { x: fins.map((x) => x.name).join(', ') })}</span>}
                {archived && <span className="sr-only">{tr('Archivado')}</span>}
                </span>
              </button>
            )
          })}
        </div>
       </div>
      </div>

      <div ref={sideRef} className="calendar-side space-y-3 lg:sticky lg:top-6 lg:col-start-2 lg:row-start-2">
        <h2 className="section-title">{fmtLong(selected)}</h2>
        {withHabits && habitsGone && <div className="empty">{selKey <= purgedTo ? selKey > purgedTo ? tr('Hábitos: el detalle de este año se borró. El resumen está en Estadísticas › Año, donde también puedes reabrirlo.') : tr('Hábitos: el detalle de este año se borró. El resumen está en Estadísticas › Año.') : selKey > purgedTo ? tr('Hábitos: año archivado. El resumen está en Estadísticas › Año, donde también puedes reabrirlo.') : tr('Hábitos: año archivado. El resumen está en Estadísticas › Año.')}</div>}
        {withHabits && !habitsGone && (
          <>
            {selKey === todayKey && <DayTimeline habits={selList} date={selected} isDone={isDone} />}
            <h3 className="text-xs font-medium muted">{tr('Hábitos')}</h3>
            {(selList.length > 0 || !selQuits.length) && <HabitList habits={selList} date={selected} isDone={isDone} onToggle={onToggle} timers={timers} empty={habits.length ? tr('Sin hábitos este día.') : tr(NO_HABITS)} />}
            <QuitList quits={selQuits} rows={quitRows} dayKey={selKey} today={todayKey} date={selected} onSlip={onSlip} />
          </>
        )}
        <DayNotes key={selKey} list={notesOn(notes.notes, selKey)} day={selKey} past={selKey < todayKey} plan={plan} onOpen={onOpenNote} onDelete={notes.deleteNote} />
        <DayPlan habits={selList} date={selected} day={selKey} past={selKey < todayKey} isDone={isDone} hidden={!withHabits} />
        {withFinance && (
          <>
            <h3 className={`text-xs font-medium muted ${withHabits ? 'pt-3' : ''}`}>{tr('Finanzas')}</h3>
            {moneyGone ? <div className="empty">{selKey <= moneyCut ? tr('El detalle de este año se borró. El resumen está en Estadísticas › Año.') : tr('Año archivado. El resumen está en Estadísticas › Año.')}</div> : <FinanceDayList items={selFinance} currency={finance.currency} onOpen={onOpenFinance} />}
          </>
        )}
      </div>
    </section>
  )
}

function Dot({ h, done }) {
  const c = colorOf(h.color)
  return <span className="h-2 w-2 rounded-full border" style={{ borderColor: c, backgroundColor: done ? c : 'transparent' }} />
}

function Chip({ h, done, time = '', count = '', className = '' }) {
  return (
    <span
      className={`block w-full truncate rounded px-1 py-0.5 text-left text-[10px] leading-tight sm:text-[11px] lg:text-[.6875rem] ${done ? 'line-through' : ''}${className ? ` ${className}` : ''}`}
      style={{ backgroundColor: colorOf(h.color, done ? 0.05 : 0.12), color: colorText(h.color), borderLeft: `2px solid ${colorOf(h.color)}` }}
    >
      {time && <span className="block tabular-nums">{time}</span>}{h.name}{count && <span className="tabular-nums"> {count}</span>}
    </span>
  )
}
