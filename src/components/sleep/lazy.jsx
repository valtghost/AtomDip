import { useEffect, useState } from 'react'
import { linkBtn } from '../cloud/status.js'
import { tr } from '../../lib/i18n.js'

// Lo pesado de Sueño y alarmas se descarga al abrirlo. main.jsx lo deja guardado para usarlo sin conexión (también sw.js). Sin conexión y sin
// guardar, lo dice y deja reintentar, en vez de romper la pantalla.
const LOAD = {
  view: () => import('./SleepView.jsx'),
  stats: () => import('./SleepWeek.jsx'),
  bedside: () => import('./Bedside.jsx'),
  region: () => import('./RegionPicker.jsx'),
}
const ready = {}
const load = (id) => LOAD[id]().then((m) => (ready[id] = m.default))
export const preloadSleep = () => Promise.allSettled(Object.keys(LOAD).map(load))

const later = (id) => function Later(props) {
  const [View, setView] = useState(() => ready[id] || null)
  const [failed, setFailed] = useState(false)
  const go = () => { setFailed(false); load(id).then((v) => setView(() => v), () => setFailed(true)) }
  useEffect(() => { if (!View) go() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  if (View) return <View {...props} />
  if (!failed) return <p className="py-3 text-sm muted" role="status">{tr('Cargando…')}</p>
  return <p className="py-3 text-sm" role="alert">{tr('No se pudo cargar. Revisa tu conexión.')} <button type="button" className={`${linkBtn} min-h-9`} onClick={go}>{tr('Reintentar')}</button></p>
}
export const SleepView = later('view')
export const SleepWeek = later('stats')
export const Bedside = later('bedside')
export const RegionPicker = later('region')
