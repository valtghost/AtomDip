// Conexión con Supabase, fijada al compilar. La clave publicable (o la «anon» antigua) es pública por
// diseño: lo que protege los datos son las políticas RLS de supabase/schema.sql. Una clave secreta se
// las salta, así que se rechaza al compilar (vite.config.js) y al arrancar.

function jwtRole(key) {
  const part = key.split('.')
  if (part.length !== 3) return null
  try { return JSON.parse(atob(part[1].replace(/-/g, '+').replace(/_/g, '/'))).role ?? null } catch { return null }
}

// ¿Es una clave que se puede publicar?
export const isPublicKey = (key) => /^sb_publishable_[\w-]{10,}$/.test(key) || jwtRole(key) === 'anon'

// Origen https del proyecto, o ''. dev: también http hacia esta máquina.
export function cleanSupabaseUrl(raw, { dev = false } = {}) {
  let u
  try { u = new URL(String(raw || '').trim()) } catch { return '' }
  const local = dev && u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname)
  if ((u.protocol !== 'https:' && !local) || u.username || u.password || u.search || u.hash || u.pathname !== '/') return ''
  return u.origin
}

// -> { config: { url, key } | null, error: '' | texto }. Sin variables: config null y sin error.
// Los errores nunca incluyen los valores.
export function readCloudConfig(env, { dev = false } = {}) {
  const rawUrl = String(env?.VITE_SUPABASE_URL || '').trim()
  const key = String(env?.VITE_SUPABASE_ANON_KEY || '').trim()
  if (!rawUrl && !key) return { config: null, error: '' }
  if (!rawUrl || !key) return { config: null, error: `Falta ${rawUrl ? 'VITE_SUPABASE_ANON_KEY' : 'VITE_SUPABASE_URL'}: hacen falta las dos variables de Supabase, o ninguna.` }
  const url = cleanSupabaseUrl(rawUrl, { dev })
  if (!url) return { config: null, error: 'VITE_SUPABASE_URL no es válida (ejemplo: https://<proyecto>.supabase.co, sin ruta).' }
  if (!isPublicKey(key)) return { config: null, error: 'VITE_SUPABASE_ANON_KEY debe ser la clave publicable (sb_publishable_…) o la «anon». Nunca la secreta (sb_secret_…) ni service_role: si la pusiste aquí, revócala en Supabase.' }
  return { config: { url, key }, error: '' }
}

export const CLOUD = readCloudConfig({
  VITE_SUPABASE_URL: import.meta.env?.VITE_SUPABASE_URL,
  VITE_SUPABASE_ANON_KEY: import.meta.env?.VITE_SUPABASE_ANON_KEY,
}, { dev: !!import.meta.env?.DEV }).config
