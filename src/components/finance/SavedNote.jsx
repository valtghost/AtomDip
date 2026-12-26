import { useEffect, useState } from 'react'
import { Check } from 'lucide-react'
import { formatMoney } from '../../lib/finance.js'
import { tr } from '../../lib/i18n.js'

const SHOWN = 3600 // ms a la vista
const OUT = 220 // ms: lo que tarda en irse

// Confirmación breve y sin foco de lo que se registró al cerrarse los formularios. El contenedor está siempre: así los lectores de pantalla la leen.
// item: { name, amount } o null · onDone(): ya se fue
export default function SavedNote({ item, currency, onDone }) {
  const [leaving, setLeaving] = useState(false)
  useEffect(() => {
    if (!item) return
    setLeaving(false)
    const out = setTimeout(() => setLeaving(true), SHOWN)
    const end = setTimeout(onDone, SHOWN + OUT)
    return () => { clearTimeout(out); clearTimeout(end) }
  }, [item]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-[calc(8.75rem+env(safe-area-inset-bottom))] z-[46] !m-0 flex justify-center px-4 sm:bottom-20">
      {item && (
        <div className={`max-w-sm transition-opacity duration-200 ${leaving ? 'opacity-0' : ''}`}>
          <p className="fade-up flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm shadow-xl dark:border-ink-600 dark:bg-ink-900">
            <Check size={16} aria-hidden="true" className="shrink-0 text-ok" />
            <span className="min-w-0 break-words tabular-nums">{tr('Inversión y gasto registrados: {name}, {amount}.', { name: item.name, amount: formatMoney(item.amount, currency) })}</span>
          </p>
        </div>
      )}
    </div>
  )
}
