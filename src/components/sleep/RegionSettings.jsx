import { useState } from 'react'
import { RegionPicker } from '../later.jsx'
import { tr } from '../../lib/i18n.js'

// Ajustes › País y zona horaria. Se guarda al elegir.
export default function RegionSettings({ region, onSave }) {
  const [error, setError] = useState('')
  return (
    <section className="space-y-3 border-t border-slate-200 pt-4 dark:border-ink-700">
      <h3 className="text-sm font-medium">{tr('País y zona horaria')}</h3>
      <RegionPicker value={region} onChange={(r) => { const x = onSave(r); setError(x.ok ? '' : x.error) }} />
      {error && <p className="text-sm text-danger" role="alert">{error}</p>}
      <RegionNote />
    </section>
  )
}

export const RegionNote = () => <p className="text-xs muted">{tr('Opcional y privado: no se pide tu ubicación ni se muestra a nadie. Mueve la hora de las alarmas y del sueño. No cambia qué día es hoy, que sigue la fecha del dispositivo: así no se reabren días pasados ni se tocan tus rachas.')}</p>
