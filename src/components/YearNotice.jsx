import { X } from 'lucide-react'
import { plainBtn } from './cloud/status.js'
import { tr, trn } from '../lib/i18n.js'
import { trx, trnx } from './trx.js'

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
          ? <>{trnx(daysLeft, '<1>El detalle de {year} se archiva mañana.</1> Descarga tu resumen.', '<1>El detalle de {year} se archiva en {n} días.</1> Descarga tu resumen.', { year, 1: (c) => <span className="font-medium">{c}</span> })}</>
          : <>{trx('<1>El detalle de {year} quedó archivado; no se borró nada.</1> Puedes verlo o reabrirlo en Estadísticas › Año.', { year, 1: (c) => <span className="font-medium">{c}</span> })}</>}</p>
        <button type="button" className={`${plainBtn} !py-1.5`} onClick={() => onOpen(year)}>{download ? tr('Ver resumen de {year} y descargar', { year }) : tr('Ver resumen de {year}', { year })}</button>
      </div>
      {!download && <button type="button" className="icon-btn shrink-0" onClick={() => onRead(year)} aria-label={tr('Cerrar aviso de archivado')}><X size={16} /></button>}
    </div>
  )
}
