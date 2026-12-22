// Estado de la sincronización para el punto de la cabecera y para Ajustes. null = sin sesión.
export function syncLook({ user, sync }) {
  if (!user) return null
  if (sync.phase === 'choice') return { dot: 'bg-amber-500', label: 'Sincronización en pausa: falta tu respuesta' }
  if (sync.phase === 'error') return { dot: 'bg-rose-500', label: 'No se está sincronizando' }
  if (sync.phase === 'pending') return { dot: 'bg-amber-500', label: 'Cambios por sincronizar' }
  if (sync.phase === 'syncing') return { dot: 'bg-sky-400', label: 'Sincronizando…' }
  if (sync.phase === 'synced') return { dot: 'bg-emerald-500', label: 'Sincronizado' }
  return { dot: 'bg-stone-400', label: 'Conectando…' }
}

export const primaryBtn = 'rounded-lg bg-emerald-500 px-4 py-2 text-sm font-medium text-ink-950 hover:bg-emerald-400 disabled:opacity-40'
export const plainBtn = 'rounded-lg border border-stone-300 px-4 py-2 text-sm font-medium hover:bg-stone-100 disabled:opacity-40 dark:border-ink-600 dark:hover:bg-ink-700'
export const linkBtn = 'text-xs text-emerald-600 underline-offset-2 hover:underline disabled:opacity-40 dark:text-emerald-400'
export const dangerBtn = 'rounded-lg border border-rose-500/40 px-4 py-2 text-sm font-medium text-rose-600 hover:bg-rose-500/10 disabled:opacity-40 dark:text-rose-400'
