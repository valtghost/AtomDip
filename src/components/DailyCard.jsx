import { Switch } from './finance/Modal.jsx'
import { DailyCardBody } from './later.jsx'
import { dailyOn } from '../lib/look.js'
import { createPref } from '../lib/pref.js'
import { setLook, useLook } from '../lib/useLook.js'
import { tr } from '../lib/i18n.js'

// El mismo interruptor en la cabecera de Hoy y en Ajustes: los dos leen y escriben look.daily. En Hoy sigue ahí al apagarlo, sin ocupar una línea.
export function DailySwitch({ className }) {
  return <Switch checked={dailyOn(useLook())} onChange={(v) => setLook({ daily: v })} label={tr('Modos, detonantes y sabiduría diaria')} className={className} />
}

// Versículos bíblicos entre las frases: activados de inicio. Solo de este navegador: no se envía si alguien los quita o los deja.
export const versesPref = createPref('atomdip:verses', (x) => ({ on: x?.on !== false }))
export function VersesSwitch() {
  return <Switch checked={versesPref.use().on} onChange={(on) => versesPref.set({ on })} label={tr('Versículos bíblicos')} />
}

// Frase del día, con su modo y su detonante, en Hoy. El banco pesa, así que se descarga aparte (DailyCardBody.jsx) sin frenar los hábitos.
// data: lo que necesita signalsOf (signals.js).
export default function DailyCard({ today, data }) {
  const on = dailyOn(useLook())
  return on ? <DailyCardBody today={today} data={data} /> : null
}
