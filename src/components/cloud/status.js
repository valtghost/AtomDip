// Estado de la sincronización para el punto de la cabecera y para Ajustes. null = sin sesión.
import { tr } from '../../lib/i18n.js'
export function syncLook({ user, sync }) {
  if (!user) return null
  if (sync.phase === 'choice') return { dot: 'bg-warn', label: tr('Sincronización en pausa: falta tu respuesta') }
  if (sync.phase === 'error') return { dot: 'bg-danger-text', label: tr('No se está sincronizando') }
  if (sync.phase === 'pending') return { dot: 'bg-warn', label: tr('Cambios por sincronizar') }
  if (sync.phase === 'syncing') return { dot: 'bg-info', label: tr('Sincronizando…') }
  if (sync.phase === 'synced') return { dot: 'bg-ok', label: tr('Sincronizado') }
  return { dot: 'bg-slate-400', label: tr('Conectando…') }
}

export const primaryBtn = 'rounded-lg btn-primary px-4 py-2 text-sm font-medium disabled:opacity-40'
export const plainBtn = 'rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium hover:bg-slate-100 disabled:opacity-40 dark:border-ink-600 dark:hover:bg-ink-700'
export const linkBtn = 'text-xs text-accent underline-offset-2 hover:underline disabled:opacity-40'
export const dangerBtn = 'rounded-lg border border-danger/40 px-4 py-2 text-sm font-medium text-danger hover:bg-danger/10 disabled:opacity-40'
