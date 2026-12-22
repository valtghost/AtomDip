// Cliente de Supabase. El SDK se descarga solo si hace falta: hay sesión guardada, se vuelve de un
// enlace del correo o se usa el formulario. Quien usa la app como invitado no lo carga.
import { AUTH_KEY } from './local.js'

const TIMEOUT = 20000

// fetch con límite de tiempo. Con la pestaña oculta, `keepalive` deja terminar los envíos pequeños.
function timedFetch(input, init = {}) {
  const ctrl = new AbortController()
  const abort = () => ctrl.abort(init.signal?.reason)
  if (init.signal?.aborted) abort()
  init.signal?.addEventListener('abort', abort, { once: true })
  const t = setTimeout(() => ctrl.abort(), TIMEOUT)
  const keepalive = document.visibilityState === 'hidden' && (typeof init.body !== 'string' || new Blob([init.body]).size < 60000)
  return fetch(input, { ...init, signal: ctrl.signal, ...(keepalive ? { keepalive } : {}) }).finally(() => clearTimeout(t))
}

let loading = null
export function loadClient({ url, key }) {
  loading ??= import('@supabase/supabase-js')
    .then(({ createClient }) => createClient(url, key, {
      // Implícito (el predeterminado): el enlace del correo sirve aunque se abra en otro navegador, sin
      // servidor. PKCE exigiría abrirlo en el mismo.
      auth: { storageKey: AUTH_KEY, flowType: 'implicit', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
      global: { fetch: timedFetch },
    }))
    .catch(() => { loading = null; throw Object.assign(new Error('load'), { kind: 'load' }) })
  return loading
}
