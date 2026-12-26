import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { CalendarDays, ChartNoAxesColumn, Download, EllipsisVertical, ListChecks, MousePointer2, Plus, Settings, SunMedium, Upload, Wallet, X } from 'lucide-react'
import { useStore } from './lib/useStore.js'
import { useFinance } from './lib/useFinance.js'
import { useStats } from './lib/useStats.js'
import { useGoals } from './lib/useGoals.js'
import { useInvestments } from './lib/useInvestments.js'
import { useDebts } from './lib/useDebts.js'
import { useNotes } from './lib/useNotes.js'
import { useFood } from './lib/useFood.js'
import { validateFood } from './lib/food.js'
import { useSleep } from './sleep/useSleep.js'
import { useAlarms } from './sleep/useAlarms.js'
import { alarmPref } from './sleep/alarmPref.js'
import { habitAlarm, validateSleep } from './sleep/sleep.js'
import { timeOf } from './lib/times.js'
import { uid } from './lib/habits.js'
import { useYears } from './lib/useYears.js'
import { validateYears } from './lib/years.js'
import { validateGoals } from './lib/goals.js'
import { useProfile } from './lib/useProfile.js'
import { validateProfile } from './lib/profile.js'
import { epochOf } from './lib/epoch.js'
import { validateInvestments } from './lib/investments.js'
import { validateDebts } from './lib/debts.js'
import { recentDiary, validateNotes } from './lib/notes.js'
import { toKey } from './lib/dates.js'
import { hasMoney, needsBaseCurrency } from './lib/fx.js'
import { goalAlerts } from './lib/goalLinks.js'
import YearNotice from './components/YearNotice.jsx'
import FirstCurrency from './components/FirstCurrency.jsx'
import { monthName, validateStats } from './lib/stats.js'
import { validateFinance } from './lib/finance.js'
import TodayView from './components/TodayView.jsx'
import { profileAccess } from './lib/cloud/auth.js'
import ProfileFrame from './components/ProfileFrame.jsx'
import NewFolderButton from './components/NewFolderButton.jsx'
import QuickLinks, { NotesButton } from './components/QuickLinks.jsx'
import PlanToast from './components/notes/PlanToast.jsx'
import { openPad, usePadOpen } from './lib/notepad.js'
import { usePlan } from './lib/usePlan.js'
import { TimerAlerts } from './components/HabitTimer.jsx'
import { FocusModal } from './components/FocusSound.jsx'
import { Bedside, CalendarView, DipasPanel, FinanceView, FolderModal, FoodView, GoalsView, HabitManager, HabitModal, NotePad, NotesView, ScheduleModal, ProfileGate, ProfileView, SettingsModal, SleepView, StatsView, useReady, whenReady } from './components/later.jsx'
import AlarmRing from './components/sleep/AlarmRing.jsx'
import NightModal from './components/sleep/NightModal.jsx'
import { lightText } from './components/sleep/SleepToday.jsx'
import { Segmented } from './components/finance/Modal.jsx'
import CrossfadePanels from './components/CrossfadePanels.jsx'
import DipasLauncher from './components/dipas/DipasLauncher.jsx'
import { orbState, orbText } from './components/dipas/DipasOrb.jsx'
import { useDipas } from './lib/dipas/useDipas.js'
import { isFolder } from './lib/folders.js'
import { addThemes, ownThemes } from './lib/ownThemes.js'
import { cachePaint, paintLook } from './lib/look.js'
import { editLook, useLook } from './lib/useLook.js'
import { askSound, useUiSounds } from './lib/useUiSound.js'
import CustomCursor, { cursorPref, usePointerEnv } from './components/CustomCursor.jsx'
import { toggleCursor, whySystem } from './lib/cursor.js'
import { useLang } from './lib/useLang.js'
import { useTimers } from './lib/useTimers.js'
import { useFocusTimers } from './lib/useFocusSound.js'
import { useCloud } from './lib/cloud/useCloud.js'
import { useSocial } from './lib/social/useSocial.js'
import ChoiceModal from './components/cloud/ChoiceModal.jsx'
import RecoveryModal from './components/cloud/RecoveryModal.jsx'
import { syncLook } from './components/cloud/status.js'
import Menu, { MenuItem, MenuLine } from './components/Menu.jsx'
import { Pill, useSlidingPill } from './components/SlidingPill.jsx'
import { closeShared, openShared, useMagnet, useMagnification } from './lib/motion.js'
import { m, opts, tr } from './lib/i18n.js'

const TABS = [
  { id: 'today', get label() { return tr('Hoy') }, icon: SunMedium },
  { id: 'calendar', get label() { return tr('Calendario') }, icon: CalendarDays },
  { id: 'finance', get label() { return tr('Finanzas') }, icon: Wallet },
  { id: 'habits', get label() { return tr('Hábitos') }, icon: ListChecks },
]

// Paneles, en orden de lectura. Estadísticas y Perfil se abren con sus botones de la cabecera.
const PANELS = [...TABS.map((t) => t.id), 'stats', 'profile']

// Partes que se descargan aparte (components/later.jsx).
const SECTION_PART = { list: 'habits', goals: 'goals', notes: 'notes', food: 'food', sleep: 'sleep' }

const MAX_IMPORT = 20_000_000 // bytes

// Apartados de la pestaña Hábitos (sin pestañas nuevas en la barra).
const SECTIONS = opts([['list', m('Hábitos')], ['goals', m('Metas')], ['notes', m('Notas')], ['food', m('Alimentación')], ['sleep', m('Sueño')]])
const SECTION_TITLE = { get list() { return tr('Tus hábitos') }, get goals() { return tr('Tus metas') }, get notes() { return tr('Notas y diario') }, get food() { return tr('Alimentación') }, get sleep() { return tr('Sueño') } }

export default function App() {
  useLang() // al cambiar de idioma se repinta todo
  const { habits, archive, slips, purged, slip, completions, isDone, toggle, saveError, saveHabits: storeHabits, deleteHabits: removeHabits, exportData, parseBackup, replaceData, storageError, dismissStorageError } = useStore()
  const lockedYear = useRef(null) // (fecha) -> año archivado o 0; se rellena abajo, cuando ya hay cierres y años
  const investmentsRef = useRef(null) // para que Finanzas compruebe los ingresos vinculados a una inversión
  const debtsRef = useRef(null) // y los abonos a una deuda
  const fin = useFinance({ lockedYear, investments: investmentsRef, debts: debtsRef })
  const invest = useInvestments(fin)
  investmentsRef.current = invest.investments
  const debts = useDebts(fin)
  debtsRef.current = debts.debts
  const goals = useGoals()
  const notes = useNotes() // las notas son privadas: a useDipas solo le llega el extracto del diario
  const food = useFood() // peso y comidas: nunca van al perfil público
  const stats = useStats({ habits, completions, archive, slips, purged, goals: goals.goals, finance: fin.finance })
  const yearApi = useYears({ habits, completions, slips, finance: fin.finance, stats: stats.stats })
  const { years, archive: yearArchive } = yearApi
  lockedYear.current = (date) => yearArchive.hidden('finance', date)
  const profile = useProfile({ habits, completions, archive, slips, purged, stats, finance: fin.finance, investments: invest.investments, food: food.food })
  const sleep = useSleep(profile.region, food.food.base?.age) // sueño, alarmas y región: nunca van al perfil público ni a la IA
  const [night, setNight] = useState(null) // registro de sueño abierto: { wake: instante del despertar o 0 }
  const [bedside, setBedside] = useState(false) // modo mesita
  const [asking, setAsking] = useState(false) // aviso de la primera alarma de este navegador
  // Al despertar: con la hora de acostarse apuntada se guarda solo; si falta o no cuadra, se pregunta. Lo ya anotado hoy no se toca.
  const wokeUp = () => {
    const today = toKey(new Date())
    if (sleep.sleep.nights[today]) return
    const start = sleep.sleep.bed?.start
    if (!start || !sleep.saveNight(today, { sleepStart: start, wakeTime: Date.now() }).ok) setNight({ wake: Date.now() })
  }
  const alarms = useAlarms({ alarms: sleep.sleep.alarms, habits, zone: sleep.zone, onWake: wokeUp, hold: bedside })
  const warnAlarm = (r) => { if (r.ok && r.value.alarms.some((a) => a.on) && !alarmPref.get().told) setAsking(true); return r }
  const sleepApi = { ...sleep, saveAlarm: (d) => warnAlarm(sleep.saveAlarm(d)), patchAlarm: (id, p) => (p.on ? warnAlarm(sleep.patchAlarm(id, p)) : sleep.patchAlarm(id, p)), linkHabit: (id, on) => (on ? warnAlarm(sleep.linkHabit(id, on)) : sleep.linkHabit(id, on)) }
  const habitAlarms = { on: (id) => !!habitAlarm(sleep.sleep, id)?.on, set: sleepApi.linkHabit }
  const timers = useTimers(habits, profile.recordTimers)
  useFocusTimers(timers.runs)
  // Editar la duración, apagar «Tiempo» o eliminar descarta la cuenta que hubiera en curso.
  const saveHabits = (list) => {
    const changed = list.filter((h) => h.id && h.timer !== undefined && h.timer !== (habits.find((x) => x.id === h.id)?.timer || 0))
    if (changed.length) timers.clear(changed.map((h) => h.id))
    storeHabits(list)
  }
  // alarm: ¿con alarma a su hora? undefined = no cambia. Un hábito nuevo recibe su id aquí para poder vincularla.
  const saveHabit = (h, alarm) => {
    const id = h.id || uid()
    saveHabits([h.id ? h : { ...h, newId: id }])
    if (alarm !== undefined) habitAlarms.set(id, alarm && !!timeOf(h))
  }
  const deleteHabits = (ids) => { timers.clear(ids); sleep.unlinkHabits(ids); removeHabits(ids) }
  const deleteHabit = (id) => deleteHabits([id])
  // Dipas: asistente (modo Local o IA con la clave del propio usuario). Usa las mismas funciones que la app, así
  // Hábitos, Calendario y Finanzas se actualizan solos. Lo pequeño y reversible lo hace directo, con Deshacer; lo que borra, lo de monto alto y lo
  // dudoso espera Confirmar / Cancelar. Lo decide el código (dipas/policy.js), nunca el modelo.
  const diary = recentDiary(notes.notes, toKey(new Date()))
  const dipas = useDipas({ habits, archive, completions, isDone, saveHabits, deleteHabit, finance: fin.finance, saveExtra: fin.saveExtra, saveExpense: fin.saveExpense, deleteFixedExpense: fin.deleteFixedExpense, saveFixedIncome: fin.saveFixedIncome, saveFixedExpense: fin.saveFixedExpense, setFixedExpenseActive: fin.setFixedExpenseActive, startTimer: timers.start, timerRuns: timers.runs, release: (ids, run) => { timers.clear([...ids, run]); sleep.unlinkHabits(ids) }, stats, investments: invest, debts, goals, food, archivedYear: yearArchive.hidden, diary, name: profile.name })
  // Cuenta y copia en la nube (opcional). Los datos se guardan siempre antes en este navegador.
  const theme = useLook() // apariencia (Ajustes): claro u oscuro, familia y tema
  const cloud = useCloud({ data: [theme, habits, completions, slips, fin.finance, dipas.streaming ? null : dipas.messages, dipas.models, dipas.auto, dipas.provider, stats.stats, goals.goals, notes.notes, years, invest.investments, debts.debts, profile.profile, food.food, sleep.sleep], dipas, clearTimers: timers.clearAll })
  const look = syncLook(cloud)
  const access = profileAccess(cloud) // el Perfil pide cuenta; el resto de la app, no
  const inside = access === 'open' || access === 'local'
  const moneyIn = hasMoney(fin.finance) ? fin.finance.currency : ''
  const due = [[stats.metrics.due, tr('Hábitos')], [stats.money.due, tr('Finanzas')]].filter(([d]) => d).map(([d, l]) => tr('{month} en {l}', { month: monthName(d.month), l })).join(tr(' y '))
  const exportAll = () => exportData({ finance: fin.finance, stats: stats.stats, goals: goals.goals, notes: notes.notes, years, investments: invest.investments, debts: debts.debts, profile: profile.view, food: food.food, sleep: sleep.sleep, ...(ownThemes(theme).length ? { themes: ownThemes(theme) } : {}) })
  const [settingsOpen, setSettingsOpen] = useState(false)
  const openSettings = () => whenReady('settings', () => setSettingsOpen(true))
  const [dipasOpen, setDipasOpen] = useState(false)
  const [draft, setDraft] = useState('') // mensaje escrito al abrir Dipas desde un cierre
  const askDipas = (text) => whenReady('dipas', () => { setDraft(text); setDipasOpen(true) })
  const launcherRef = useRef(null)
  const seeDipasError = dipas.seeError
  const closeDipas = useCallback(() => {
    setDipasOpen(false)
    seeDipasError()
    setDraft('')
    requestAnimationFrame(() => launcherRef.current?.focus())
  }, [])
  const fileRef = useRef(null)
  const navRef = useRef(null)
  const sharedFrom = useRef(null) // shared element: elemento de origen del modal abierto
  const [tab, setTab] = useState('today')
  const social = useSocial({ cloud, profile, stats, open: tab === 'profile' }) // perfil público y socios: nunca pasan a Dipas
  const [section, setSection] = useState('list') // apartado de Hábitos
  // Lo que se ve: si la parte de la pestaña aún se está descargando, la anterior sigue un momento (el botón ya se marca).
  const shownSection = useReady(section, SECTION_PART[section])
  // Y se dibuja a trozos (useDeferredValue): el botón y su pastilla responden ya, sin esperar a una pestaña con mucho dentro.
  const shown = useDeferredValue(useReady(tab, tab === 'habits' ? SECTION_PART[section] : tab === 'profile' ? (inside ? 'profile' : 'gate') : tab === 'today' ? '' : tab))
  const [selecting, setSelecting] = useState(false) // selección múltiple de Hábitos abierta
  const openGoals = () => { setSection('goals'); setTab('habits') }
  const openNotes = () => { setSection('notes'); setTab('habits') }
  const padOpen = usePadOpen()
  const showPad = (view) => whenReady('notePad', () => openPad(view)) // bloc flotante: sigue abierto al cambiar de pestaña
  const planner = usePlan({ habits, saveHabits, saveError, deleteHabits })
  const plan = { ...planner, ask: (req) => whenReady('schedule', () => planner.ask(req)), toCalendar: () => setTab('calendar') }
  const openFood = () => { setSection('food'); setTab('habits') }
  const [sleepTab, setSleepTab] = useState('sleep') // Mi sueño | Alarmas
  const openSleep = () => { setSection('sleep'); setSleepTab('sleep'); setTab('habits') }
  const quick = { current: tab === 'habits' ? section : '', onGoals: openGoals, onNotes: openNotes }
  const cursor = cursorPref.use()
  const ownCursor = !whySystem(usePointerEnv()) // con táctil, movimiento reducido o contraste alto manda el del sistema: no hay nada que elegir
  const resetDay = profile.view.reset?.day || ''
  const [modal, setModal] = useState(null) // null | { habit?, folder? }
  // Movimiento o regla que se abrió desde el Calendario: Finanzas va a su periodo y lo resalta.
  const [financeFocus, setFinanceFocus] = useState(null) // null | { id, date }
  const clearFinanceFocus = useCallback(() => setFinanceFocus(null), [])
  const openInFinance = (item) => { setFinanceFocus({ id: item.targetId, date: item.date, ...(item.source === 'debt' ? { debt: true } : {}) }); setTab('finance') }

  // Resumen del año: se abre solo una vez (prompt.show) y los avisos llevan al mismo sitio.
  const [yearRequest, setYearRequest] = useState(null) // { year, n } para StatsView
  const openYear = useCallback((year) => { setYearRequest({ year, n: Date.now() }); setTab('stats') }, [])
  const seenYear = yearApi.seen
  const yearShown = useCallback((year) => { seenYear(year, 'summary'); setYearRequest(null) }, [seenYear])
  const autoYear = yearApi.prompt?.show ? yearApi.prompt.year : 0
  // No se abre encima de otro modal ni mientras se escribe: espera a que se cierre.
  const blocked = !!modal || settingsOpen || dipasOpen || !!cloud.recovery || (!!cloud.sync.choice && !cloud.sync.choice.dismissed)
  useEffect(() => {
    if (!autoYear || blocked) return
    const busy = () => document.querySelector('[data-overlay]') || document.activeElement?.matches('textarea, input:not([type="checkbox"]):not([type="radio"])')
    const go = () => { if (busy()) return false; openYear(autoYear); return true }
    if (go()) return
    const t = setInterval(() => { if (go()) clearInterval(t) }, 1000)
    return () => clearInterval(t)
  }, [autoYear, blocked, openYear])
  // Primera configuración: la moneda principal. Con sesión, se espera a que llegue lo de la cuenta.
  const [currencyLater, setCurrencyLater] = useState(false)
  const askCurrency = !currencyLater && tab !== 'finance' && !(tab === 'profile' && !inside) && needsBaseCurrency(fin.finance) && (!cloud.user || cloud.sync.phase === 'synced')

  // magnification: efecto lupa en la barra de pestañas de escritorio.
  useMagnification(navRef)
  // pastilla deslizante de la barra de pestañas de escritorio (la lupa escala solo el texto).
  useSlidingPill(navRef, TABS.findIndex((t) => t.id === tab))
  // imán: un único listener global para todos los [data-magnet] de la app.
  useMagnet()

  // shared element: el título de la fila (o el botón "Nuevo hábito") viaja al modal y vuelve al cerrar.
  const openModal = (next, sourceEl) => {
    whenReady(next.folder ? 'folderModal' : 'habitModal', () => {
      sharedFrom.current = sourceEl || null
      openShared(sourceEl, () => setModal(next))
    })
  }
  const newFolder = (e) => openModal({ folder: true }, e.currentTarget)
  const closeModal = useCallback(() => {
    const from = sharedFrom.current
    sharedFrom.current = null
    closeShared(from, () => setModal(null))
  }, [])

  useLayoutEffect(() => { paintLook(theme); cachePaint(theme) }, [theme])

  // Sonidos de interfaz: los toques suenan solos; aquí, lo que cambia la app. Cambiar de pestaña no suena (data-sound="off" en las barras). askSound calla si el usuario no acaba de hacer algo.
  useUiSounds()
  const orb = orbState(dipas)
  const { level } = profile.level
  const wasLevel = useRef(level)
  const trouble = !!(storageError || fin.storageError || (cloud.notice && cloud.notice.tone !== 'ok'))
  useEffect(() => { if (level > wasLevel.current) askSound('confirm'); wasLevel.current = level }, [level])
  useEffect(() => { if (orb === 'alert') askSound('alert', { within: 60000 }) }, [orb])
  useEffect(() => { if (trouble) askSound('alert', { within: 10000 }) }, [trouble])

  // hold-to-delete: la confirmación es mantener pulsada la papelera (HoldToDeleteButton).
  const askDelete = (h) => deleteHabit(h.id)

  const onImportFile = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      if (file.size > MAX_IMPORT) throw new Error(tr('el archivo es demasiado grande para ser un respaldo de AtomDip.'))
      const text = await file.text()
      const data = parseBackup(text)
      // Respaldos antiguos (solo hábitos) no traen "finance": en ese caso las finanzas no se tocan.
      const { finance: rawFinance, stats: rawStats, goals: rawGoals, notes: rawNotes, years: rawYears, investments: rawInvestments, debts: rawDebts, profile: rawProfile, food: rawFood, sleep: rawSleep, themes: rawThemes } = JSON.parse(text)
      const finance = rawFinance != null ? validateFinance(rawFinance) : null
      const closings = rawStats != null ? validateStats(rawStats) : null // los antiguos tampoco traen cierres mensuales
      // Metas, notas, diario, resúmenes, inversiones, deudas, alimentación, sueño y lo ganado en el perfil nunca se reemplazan: se unen con los de aquí (los antiguos no los traen).
      const extra = { goals: validateGoals(rawGoals), notes: validateNotes(rawNotes), years: validateYears(rawYears), investments: validateInvestments(rawInvestments), debts: validateDebts(rawDebts), profile: validateProfile(rawProfile), food: validateFood(rawFood), sleep: validateSleep(rawSleep) }
      const more = extra.goals.items.length + extra.notes.notes.length + Object.keys(extra.notes.journal).length + extra.investments.items.length + extra.debts.items.length + Object.keys(extra.food.days).length + Object.keys(extra.sleep.nights).length + extra.sleep.alarms.length
      const folders = data.habits.filter(isFolder).length
      const what = folders ? tr('{length} hábito(s) y {folders} carpeta(s)', { length: data.habits.length - folders, folders }) : tr('{length} hábito(s)', { length: data.habits.length - folders })
      const note = closings ? tr('Estadísticas: se reemplazan por las del respaldo ({length} mes(es) cerrado(s)).', { length: Object.keys(closings.closings).length + Object.keys(closings.financeClosings || {}).length }) : tr('Estadísticas: se conservan tus meses cerrados.')
      const union = more ? tr('\nLas metas, notas, entradas del diario, inversiones, deudas, comidas, sueño y alarmas del respaldo se añaden a las que ya tienes.') : ''
      const before = epochOf(extra.profile) < epochOf(profile.profile) ? tr('\nEste respaldo es de antes de empezar de 0: vuelven sus datos, pero no suman nivel ni XP.') : ''
      const msg = finance
        ? tr('Se importarán {what} con su historial y tus finanzas ({length} ingreso(s) fijo(s), {length2} gasto(s), {length3} ingreso(s) extra).\n{note}{union}{before}\nEsto reemplazará tus hábitos y finanzas actuales. ¿Continuar?', { what, length: finance.fixedIncomes.length, length2: finance.expenses.length, length3: finance.extras.length, note, union, before })
        : tr('Se importarán {what} y su historial.\nEl respaldo no incluye finanzas: esas se conservan.\n{note}{union}{before}\nEsto reemplazará tus hábitos actuales. ¿Continuar?', { what, note, union, before })
      if (window.confirm(msg)) {
        timers.clearAll()
        replaceData(data)
        if (finance) fin.replaceFinance(finance)
        const joined = [goals.merge(extra.goals), notes.merge(extra.notes), yearApi.merge(extra.years), invest.merge(extra.investments), debts.merge(extra.debts), food.merge(extra.food), sleep.merge(extra.sleep), profile.merge(extra.profile)].find((r) => !r.ok)
        editLook((look) => ({ ...look, themes: addThemes(look, rawThemes).themes })) // temas propios: se añaden, sin cambiar el que se ve
        if (joined) window.alert(tr('Las metas, notas, resúmenes, inversiones, deudas, la alimentación, el sueño o el perfil del respaldo no se importaron: {error}', { error: joined.error }))
        if (closings) {
          const r = stats.replace(closings)
          if (!r.ok) window.alert(tr('Las estadísticas del respaldo no se importaron: {error}', { error: r.error }))
        }
      }
    } catch (err) {
      window.alert(tr('No se pudo importar: {message}', { message: err.message }))
    }
  }

  return (
    // Responsivo: < lg (1024px) es la columna de siempre (max-w-3xl); desde lg, contenedor ancho
    // y cada pestaña reparte su contenido en columnas (solo clases lg:, el móvil no cambia).
    // En PC todo escala con la ventana (font-size fluido de <html>, ver --ui-scale-* en index.css).
    <div className="mx-auto flex min-h-screen max-w-3xl flex-col px-4 pb-36 pt-5 sm:pb-24 sm:pt-8 lg:max-w-6xl lg:px-8">
      <header className="mb-3 flex items-center justify-between lg:mb-8">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent/15 text-accent">
            <svg viewBox="0 0 32 32" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="16" cy="16" r="3.5" fill="currentColor" /><ellipse cx="16" cy="16" rx="13" ry="5.5" /><ellipse cx="16" cy="16" rx="13" ry="5.5" transform="rotate(60 16 16)" /><ellipse cx="16" cy="16" rx="13" ry="5.5" transform="rotate(120 16 16)" /></svg>
          </span>
          <span className="text-lg font-semibold tracking-tight">{tr('AtomDip')}</span>
        </div>

        {/* pastilla deslizante: el fondo de la pestaña activa se desliza y se estira (SlidingPill) */}
        <div className="flex items-center gap-3">
        <nav ref={navRef} data-sound="off" className="relative hidden rounded-xl border border-slate-200 p-1 dark:border-ink-700 sm:flex">
          <Pill className="rounded-lg pill-on" />
          {TABS.map(({ id, label }) => (
            <button key={id} onClick={() => setTab(id)} className={`relative rounded-lg px-2.5 py-1.5 text-sm md:px-4 ${tab === id ? 'font-medium text-accent' : 'muted hover:text-slate-900 dark:hover:text-frost'}`}><span data-mag className="mag-label">{label}</span></button>
          ))}
        </nav>
        <QuickLinks {...quick} className="hidden lg:flex" />
        </div>

        <div className="flex items-center gap-1">
          <button data-sound="off" className={`icon-btn relative xl:w-auto xl:gap-1.5 xl:px-2.5 ${tab === 'stats' ? '!text-accent' : ''}`} onClick={() => setTab('stats')} aria-current={tab === 'stats' ? 'page' : undefined}
            aria-label={due ? tr('Estadísticas. Falta cerrar {due}', { due }) : tr('Estadísticas')} title={due ? tr('Estadísticas · Falta cerrar {due}', { due }) : tr('Estadísticas')}>
            <ChartNoAxesColumn size={18} /><span className="hidden text-sm xl:inline">{tr('Estadísticas')}</span>
            {due && <span aria-hidden="true" className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-warn" />}
          </button>
          <button type="button" data-sound="off" className={`icon-btn !rounded-full ${tab === 'profile' ? 'bg-accent/15' : ''}`} onClick={() => setTab('profile')} aria-current={tab === 'profile' ? 'page' : undefined}
            aria-label={tr('Perfil. Nivel {level}, {name}', { level: profile.level.level, name: profile.level.rank.name })} title={tr('Perfil · Nivel {level}', { level: profile.level.level })}><ProfileFrame level={profile.level.level} photo={profile.photo} size={34} /></button>
          {/* Lo secundario: ajustes y respaldos. El punto es el estado de la copia en la nube. */}
          <Menu label={look ? tr('Más opciones. {label}', { label: look.label }) : tr('Más opciones')} title={look ? tr('Más opciones · {label}', { label: look.label }) : tr('Más opciones')}
            icon={<><EllipsisVertical size={18} />{look && <span aria-hidden="true" className={`absolute right-1.5 top-1.5 h-2 w-2 rounded-full ${look.dot}`} />}</>}>
            {(close) => (
              <>
                <MenuItem icon={<Settings size={16} />} note={look?.label} onClick={() => { close(); openSettings() }}>{tr('Ajustes')}</MenuItem>
                {ownCursor && <MenuItem icon={<MousePointer2 size={16} />} onClick={() => { cursorPref.set(toggleCursor(cursor)); close() }}>{cursor.style === 'system' ? tr('Usar el cursor de AtomDip') : tr('Usar el cursor del sistema')}</MenuItem>}
                <MenuLine />
                <MenuItem icon={<Download size={16} />} onClick={() => { exportAll(); close() }}>{tr('Exportar respaldo')}</MenuItem>
                <MenuItem icon={<Upload size={16} />} onClick={() => { fileRef.current?.click(); close() }}>{tr('Importar respaldo')}</MenuItem>
              </>
            )}
          </Menu>
          <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={onImportFile} />
          {/* imán: data-magnet; el <span> interior es el contenido que se desplaza más */}
          {tab !== 'finance' && tab !== 'profile' && !selecting && !(tab === 'habits' && section !== 'list') && <button data-magnet onClick={(e) => openModal({}, e.currentTarget)} className="flex items-center gap-1.5 rounded-lg btn-primary px-3 py-2 text-sm font-medium">
            <span className="flex items-center gap-1.5"><Plus size={16} strokeWidth={2.5} /><span className="hidden whitespace-nowrap md:inline">{tr('Nuevo hábito')}</span></span>
          </button>}
        </div>
      </header>
      <QuickLinks {...quick} className="mb-5 flex lg:hidden" />

      {[[storageError, dismissStorageError], [stats.storageError, stats.dismissStorageError], [fin.storageError, fin.dismissStorageError], [goals.storageError, goals.dismissStorageError], [notes.storageError, notes.dismissStorageError], [yearApi.storageError, yearApi.dismissStorageError], [invest.storageError, invest.dismissStorageError], [debts.storageError, debts.dismissStorageError], [food.storageError, food.dismissStorageError], [sleep.storageError, sleep.dismissStorageError], [profile.storageError, profile.dismissStorageError]].map(([msg, dismiss], i) => msg && (
        <div key={i} role="alert" className="mb-6 flex items-start justify-between gap-3 rounded-xl border border-warn/30 bg-warn/10 px-4 py-3 text-sm text-warn">
          <span>{msg}</span>
          <button className="shrink-0 opacity-70 hover:opacity-100" onClick={dismiss} aria-label={tr('Cerrar aviso')}><X size={16} /></button>
        </div>
      ))}

      {cloud.notice && (
        <div role={cloud.notice.tone === 'ok' ? 'status' : 'alert'} className={`mb-6 flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${cloud.notice.tone === 'ok' ? 'border-ok/30 bg-ok/10 text-ok' : 'border-warn/30 bg-warn/10 text-warn'}`}>
          <span>{cloud.notice.text}</span>
          <button className="shrink-0 opacity-70 hover:opacity-100" onClick={cloud.clearNotice} aria-label={tr('Cerrar aviso')}><X size={16} /></button>
        </div>
      )}

      <YearNotice prompt={yearApi.prompt} onOpen={openYear} onRead={(year) => yearApi.seen(year, 'archived')} />
      {askCurrency && <FirstCurrency onSave={fin.setCurrency} name={profile.name} onName={profile.saveName} region={profile.region} onRegion={profile.saveRegion} onLater={() => setCurrencyLater(true)} />}

      <main className="flex-1">
        {/* crossfade: los paneles de pestaña se funden entre sí (ver CrossfadePanels) */}
        <CrossfadePanels active={shown} hold={shown !== tab} order={PANELS} render={(id) => (
          <>
            {id === 'today' && <TodayView habits={habits} slips={slips} quitRows={stats.metrics.quits} onSlip={slip} isDone={isDone} onToggle={toggle} timers={timers} onNewFolder={newFolder}
              goalAlert={goalAlerts(stats.current())[0]} onOpenGoals={openGoals} finance={fin.finance} onOpenFinance={() => setTab('finance')} notes={notes} onOpenNotes={openNotes} food={food.food} onOpenFood={openFood} sleep={sleepApi} resetDay={resetDay} onOpenSleep={openSleep} onNight={(wake) => (wake ? wokeUp() : setNight({ wake }))}
              signals={{ metrics: stats.metrics, period: stats.money.period, finance: fin.finance, investments: invest.investments, debts: debts.debts, goals: stats.goals, food: food.food, day: resetDay }} />}
            {id === 'calendar' && <CalendarView purgedTo={purged?.to} yearArchive={yearArchive} habits={habits} archive={archive} slips={slips} quitRows={stats.metrics.quits} onSlip={slip} isDone={isDone} onToggle={toggle} timers={timers} finance={fin.finance} debts={debts.debts} onOpenFinance={openInFinance} notes={notes} plan={plan} onOpenNote={showPad} />}
            {id === 'finance' && <FinanceView fin={fin} invest={invest} debts={debts} goalsApi={goals} goals={stats.goals} profile={profile.view} onAsk={askDipas} yearArchive={yearArchive} focus={financeFocus} onFocused={clearFinanceFocus} />}
            {id === 'stats' && <StatsView stats={stats} sleep={sleepApi} resetDay={resetDay} onAsk={askDipas} onGoals={openGoals} request={yearRequest} onRequestShown={yearShown}
              year={{ actions: cloud.year, api: yearApi, purged: { habits: purged, finance: fin.finance.purged }, years, signedIn: !!cloud.user, hasBackups: cloud.backups.length > 0, onOpenSettings: openSettings }} />}
            {id === 'profile' && !inside && <ProfileGate access={access} cloud={cloud} profile={profile} moneyIn={moneyIn} />}
            {id === 'profile' && inside && <ProfileView profile={profile} stats={stats} habits={habits} completions={completions} archive={archive} slips={slips} purged={purged} finance={fin.finance} investments={invest.investments} food={food.food} signedIn={!!cloud.user} social={social} />}
            {id === 'habits' && (
              <section className="space-y-5">
                <div className="flex min-h-9 items-center justify-between gap-3">
                  <h1 className="page-title">{SECTION_TITLE[shownSection]}</h1>
                  {shownSection === 'list' && <NewFolderButton onClick={newFolder} />}
                </div>
                <Segmented sound="off" label={tr('Apartado')} compact className="sm:max-w-md" options={SECTIONS} value={section} onChange={setSection} />
                {shownSection === 'list' && <HabitManager alarms={habitAlarms} habits={habits} goals={stats.goals} today={stats.metrics.today} onEdit={(h, e) => openModal({ habit: h, folder: isFolder(h) }, e?.currentTarget.closest('li')?.querySelector('[data-habit-title]'))} onDelete={askDelete} onDeleteMany={deleteHabits} onSelecting={setSelecting} />}
                {shownSection === 'goals' && <GoalsView api={goals} stats={stats} habits={habits} />}
                {shownSection === 'notes' && <NotesView api={notes} />}
                {shownSection === 'food' && <FoodView api={food} dipas={dipas} />}
                {shownSection === 'sleep' && <SleepView api={sleepApi} alarms={alarms} habits={habits} region={profile.region} onRegion={profile.saveRegion} day={resetDay} tab={sleepTab} onTab={setSleepTab} onNight={(wake) => (wake ? wokeUp() : setNight({ wake }))} onBedside={() => setBedside(true)} />}
                <p className="pt-2 text-xs muted">{cloud.user ? tr('Tus datos viven en este navegador y se copian en tu cuenta. Respaldos: menú «Más opciones», arriba.') : tr('Tus datos viven en este navegador. Respaldos: menú «Más opciones», arriba.')}</p>
              </section>
            )}
          </>
        )} />
      </main>

      <nav data-sound="off" className="fixed inset-x-0 bottom-0 z-40 flex border-t border-slate-200 bg-slate-50/95 pb-[env(safe-area-inset-bottom)] dark:border-ink-700 dark:bg-ink-950/95 sm:hidden">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button key={id} onClick={() => setTab(id)} className={`flex flex-1 flex-col items-center gap-1 py-2.5 text-xs ${tab === id ? 'font-medium text-accent' : 'muted'}`}>
            <Icon size={20} />{label}
          </button>
        ))}
      </nav>

      {/* Dipas: esfera flotante (abajo a la derecha) y panel de chat */}
      <DipasLauncher ref={launcherRef} onOpen={() => askDipas('')} hidden={dipasOpen || selecting} state={orb} note={orbText(dipas)} />
      <NotesButton onOpen={() => showPad()} hidden={dipasOpen || selecting || padOpen} />
      {padOpen && !selecting && <NotePad api={notes} plan={plan} onAll={openNotes} folded={dipasOpen && window.innerWidth < 1024} />}
      {dipasOpen && <DipasPanel dipas={dipas} synced={!!cloud.user} draft={draft} light={lightText(sleep, toKey(new Date()), resetDay)} onClose={closeDipas} />}

      <PlanToast toast={planner.toast} onUndo={planner.undo} onClose={planner.dismiss} />
      {planner.asking && <ScheduleModal req={planner.asking} onSchedule={planner.schedule} onClose={planner.closeAsk} />}

      <TimerAlerts timers={timers} isDone={isDone} onToggle={toggle} />

      {night && <NightModal api={sleep} wake={night.wake} onClose={() => setNight(null)} />}
      {bedside && <Bedside api={sleep} alarms={alarms} onWake={wokeUp} onClose={() => setBedside(false)} />}
      <AlarmRing api={alarms} asking={asking && !modal} onAsked={() => setAsking(false)} />

      <FocusModal />
      <CustomCursor />

      {modal?.folder && <FolderModal folder={modal.habit} alarm={habitAlarms.on(modal.habit?.id)} onSave={saveHabit} onClose={closeModal} />}
      {modal && !modal.folder && <HabitModal habit={modal.habit} alarm={habitAlarms.on(modal.habit?.id)} check={saveError} onSave={saveHabit} onClose={closeModal} />}

      {settingsOpen && !cloud.recovery && (!cloud.sync.choice || cloud.sync.choice.dismissed) && <SettingsModal cloud={cloud} profile={profile} moneyIn={moneyIn} onExport={exportAll} onClose={() => setSettingsOpen(false)} />}
      {cloud.recovery ? <RecoveryModal cloud={cloud} /> : cloud.sync.choice && !cloud.sync.choice.dismissed && <ChoiceModal key={cloud.sync.choice.kind} cloud={cloud} onExport={exportAll} />}
    </div>
  )
}
