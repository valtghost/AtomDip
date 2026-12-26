import { useEffect, useRef, useState } from 'react'
import Modal from './finance/Modal.jsx'
import { linkBtn, plainBtn, primaryBtn } from './cloud/status.js'
import { loadTurns } from '../lib/dipas/useDipas.js'
import { readOn } from '../lib/daily.js'
import { isStale } from '../lib/version.js'
import { tr } from '../lib/i18n.js'

// Lo que no hace falta para pintar Hoy se descarga aparte. Tres reglas:
//   - Nada espera a que lo toques: preloadParts() lo trae todo en los ratos libres tras abrir (main.jsx) y el service worker lo guarda entero, así que
//     sin conexión funciona igual. Si aun así falta algo, la pantalla anterior se queda un momento (useReady, whenReady) en vez de parpadear.
//   - Lo que no puede fallar NO va aquí: alarmas y temporizadores que suenan, registrar el despertar y elegir qué datos valen al sincronizar.
//   - Si no llega, se dice y se puede reintentar; si es que hay una versión nueva publicada, se ofrece actualizar (lo guardado sigue en el navegador).
// En orden de lo que más se abre: es el orden de la precarga.
const PARTS = {
  daily: () => import('./DailyCardBody.jsx'),
  habitModal: () => import('./HabitModal.jsx'),
  calendar: () => import('./CalendarView.jsx'),
  finance: () => import('./FinanceView.jsx'),
  habits: () => import('./HabitManager.jsx'),
  dipas: () => Promise.all([import('./dipas/DipasPanel.jsx'), loadTurns()]).then(([m]) => m),
  stats: () => import('./StatsView.jsx'),
  sleepWeek: () => import('./sleep/SleepWeek.jsx'),
  profile: () => import('./ProfileView.jsx'),
  gate: () => import('./ProfileGate.jsx'),
  folderModal: () => import('./FolderModal.jsx'),
  settings: () => import('./cloud/SettingsModal.jsx'),
  goals: () => import('./GoalsView.jsx'),
  notes: () => import('./NotesView.jsx'),
  notePad: () => import('./notes/NotePad.jsx'),
  schedule: () => import('./notes/ScheduleModal.jsx'),
  food: () => import('./food/FoodView.jsx'),
  sleep: () => import('./sleep/SleepView.jsx'),
  dial: () => import('./sleep/SleepDial.jsx'),
  bedside: () => import('./sleep/Bedside.jsx'),
  region: () => import('./sleep/RegionPicker.jsx'),
  themeStudio: () => import('./ThemeStudio.jsx'),
}

const ready = {}
const loading = {}
export const isReady = (id) => !!ready[id]
export function load(id) {
  return (loading[id] ||= PARTS[id]().then((m) => (ready[id] = m.default), (e) => { delete loading[id]; throw e }))
}

// De una en una y solo con el navegador libre: no compite con lo que se está haciendo.
export async function preloadParts() {
  const idle = () => new Promise((r) => { if (window.requestIdleCallback) requestIdleCallback(r, { timeout: 3000 }); else setTimeout(r, 200) })
  for (const id of Object.keys(PARTS)) {
    await idle()
    try { await load(id) } catch {}
  }
}

const HOLD = 400 // ms: lo que se espera sin decir nada

// Ejecuta fn cuando la parte esté lista; si tarda o falla, también, y entonces se ve el aviso. Ya cargada (lo normal), en el acto.
export function whenReady(id, fn) {
  if (isReady(id)) { fn(); return }
  let done = false
  const go = () => { if (!done) { done = true; clearTimeout(t); fn() } }
  const t = setTimeout(go, HOLD)
  load(id).then(go, go)
}

// value (una pestaña) en cuanto su parte esté lista; mientras, el valor anterior.
export function useReady(value, id) {
  const last = useRef(value)
  const [late, setLate] = useState(null)
  const ok = !id || isReady(id) || late === value
  useEffect(() => {
    if (ok) { last.current = value; return }
    let live = true
    const go = () => { if (live) setLate(value) }
    const t = setTimeout(go, HOLD)
    load(id).then(go, go)
    return () => { live = false; clearTimeout(t) }
  }, [value, id, ok])
  return ok ? value : last.current
}

function Notice({ failed, stale, onRetry }) {
  if (!failed) return <p className="py-3 text-sm muted" role="status">{tr('Cargando…')}</p>
  if (stale) return (
    <div className="space-y-3 py-3 text-sm" role="alert">
      <p>{tr('Hay una versión nueva de AtomDip. Actualiza para abrir esta parte: lo que ya guardaste no se pierde.')}</p>
      <button type="button" className={primaryBtn} onClick={() => location.reload()}>{tr('Actualizar')}</button>
    </div>
  )
  return <p className="py-3 text-sm" role="alert">{tr('No se pudo cargar. Revisa tu conexión.')} <button type="button" className={`${linkBtn} min-h-9`} onClick={onRetry}>{tr('Reintentar')}</button></p>
}

// title: es un modal (recibe onClose), y el aviso también va en uno. wait(props): lo que ocupa su sitio mientras llega, en vez de «Cargando…».
const later = (id, title, wait) => function Later(props) {
  const [View, setView] = useState(() => ready[id] || null)
  const [failed, setFailed] = useState(false)
  const [stale, setStale] = useState(false)
  const go = () => {
    setFailed(false)
    load(id).then((v) => setView(() => v), () => isStale().then((old) => { setStale(old); setFailed(true) }))
  }
  useEffect(() => { if (!View) go() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  if (View) return <View {...props} />
  if (wait && !failed) return wait(props)
  const notice = <Notice failed={failed} stale={stale} onRetry={go} />
  return title ? <Modal title={title()} onClose={props.onClose} footer={<div className="flex justify-end"><button type="button" className={plainBtn} onClick={props.onClose}>{tr('Cerrar')}</button></div>}>{notice}</Modal> : notice
}

// Mismo alto que la tarjeta plegada del móvil: al llegar no mueve los hábitos.
export const DailyCardBody = later('daily', null, ({ today }) => <div aria-hidden="true" className={readOn(today) ? 'min-h-9' : 'card h-[7.625rem]'} />)
export const CalendarView = later('calendar')
export const FinanceView = later('finance')
export const HabitManager = later('habits')
export const StatsView = later('stats')
export const ProfileView = later('profile')
export const ProfileGate = later('gate')
export const GoalsView = later('goals')
export const NotesView = later('notes')
export const NotePad = later('notePad', null, () => null) // si quedó abierto, al recargar aparece cuando llega
export const ScheduleModal = later('schedule', () => tr('Programar a las…'))
export const FoodView = later('food')
export const SleepView = later('sleep')
export const SleepWeek = later('sleepWeek')
// Anotar la noche no depende de él: las horas escritas van siempre debajo.
export const SleepDial = later('dial', null, () => <div aria-hidden="true" className="mx-auto aspect-square w-full max-w-80" />)
export const RegionPicker = later('region')
export const HabitModal = later('habitModal', () => tr('Nuevo hábito'))
export const FolderModal = later('folderModal', () => tr('Nueva carpeta'))
export const SettingsModal = later('settings', () => tr('Ajustes'))
export const DipasPanel = later('dipas', () => 'Dipas')
export const Bedside = later('bedside', () => tr('Modo mesita'))
