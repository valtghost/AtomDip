import { Check, Circle } from 'lucide-react'
import { passwordRules } from '../../lib/cloud/auth.js'
import { tr } from '../../lib/i18n.js'

// Requisitos de una contraseña nueva, en vivo. Cada uno lleva icono y texto para lector de pantalla: no depende solo del color.
export default function PasswordRules({ id, password }) {
  const rules = passwordRules(password)
  const met = rules.filter((r) => r.ok).length
  return (
    <div id={id} className="space-y-2">
      <div className="flex gap-1" role="img" aria-label={tr('Requisitos cumplidos: {met} de {length}', { met, length: rules.length })}>
        {rules.map((r, i) => <span key={r.id} className={`h-1 flex-1 rounded-full ${i < met ? 'bg-ok' : 'bg-slate-200 dark:bg-ink-700'}`} />)}
      </div>
      <ul className="grid gap-x-3 gap-y-1 text-xs min-[400px]:grid-cols-2">
        {rules.map((r) => {
          const Icon = r.ok ? Check : Circle
          return <li key={r.id} className={`flex items-center gap-1.5 ${r.ok ? 'text-ok' : 'muted'}`}><Icon size={12} className="shrink-0" aria-hidden="true" />{r.label}<span className="sr-only">{r.ok ? tr(': cumplido') : tr(': falta')}</span></li>
        })}
      </ul>
    </div>
  )
}
