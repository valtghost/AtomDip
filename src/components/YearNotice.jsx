import { X } from 'lucide-react'
import { plainBtn } from './cloud/status.js'

// Avisos del cambio de año (useYears().prompt). Sin ellos el archivado del 6 de enero pasaría sin que nadie lo sepa.
// 'download' (31 dic a 5 ene) se queda hasta que se descarga; 'archived' se cierra una vez.
export default function YearNotice({ prompt, onOpen, onRead }) {
  if (!prompt?.notice) return null
  const { year, notice, daysLeft } = prompt
  const download = notice === 'download'
  return (
    <div role="status" className={`mb-6 flex items-start gap-3 rounded-xl border px-4 py-3 text-sm ${download ? 'border-warn/30 bg-warn/10' : 'border-accent/30 bg-accent/10'}`}>
      <div className="min-w-0 flex-1 space-y-2">
        <p>{download
          ? <><span className="font-medium">El detalle de {year} se archiva {daysLeft === 1 ? 'mañana' : `en ${daysLeft} días`}.</span> Descarga tu resumen.</>
          : <><span className="font-medium">El detalle de {year} quedó archivado; no se borró nada.</span> Puedes verlo o reabrirlo en Estadísticas › Año.</>}</p>
        <button type="button" className={`${plainBtn} !py-1.5`} onClick={() => onOpen(year)}>{download ? `Ver resumen de ${year} y descargar` : `Ver resumen de ${year}`}</button>
      </div>
      {!download && <button type="button" className="icon-btn shrink-0" onClick={() => onRead(year)} aria-label="Cerrar aviso de archivado"><X size={16} /></button>}
    </div>
  )
}
