import { Equal, TrendingDown, TrendingUp } from 'lucide-react'

// Resultado de un cierre: icono y texto, para que se entienda sin depender del color.
export default function Outcome({ result, text, className = 'text-base' }) {
  const Icon = result > 0 ? TrendingUp : result < 0 ? TrendingDown : Equal
  return (
    <p className={`flex items-start gap-2 font-semibold tabular-nums ${result > 0 ? 'text-ok' : result < 0 ? 'text-danger' : ''} ${className}`}>
      <Icon size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
      <span className="min-w-0 break-words">{text}</span>
    </p>
  )
}
