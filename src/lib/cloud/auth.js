// Cuenta: validación de los formularios, mensajes y regreso desde los enlaces del correo.
// Los mensajes no dicen si un correo tiene cuenta o no.
import { isValidCurrency } from '../fx.js'
import { normalizeUsername, usernameError } from '../social/username.js'

export const MIN_PASSWORD = 8

// username: el @ elegido al crear la cuenta (solo se mira su forma: si está libre se sabe al entrar, ver takeUsername en useCloud.js).
export function checkCredentials({ email, password, repeat, currency, username }, mode) {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim())) return 'Escribe un correo válido.'
  if (mode === 'reset') return ''
  return checkPassword(password, mode === 'signup' ? repeat : undefined, mode === 'signup') || (mode !== 'signup' ? ''
    : (username !== undefined && usernameError(normalizeUsername(username))) || (!isValidCurrency(currency) ? 'Elige tu moneda principal.' : ''))
}

// Quién puede abrir el Perfil. 'open': hay sesión (también sin conexión o con el acceso por renovar: es la guardada en este navegador) ·
// 'local': instalación sin cuentas, donde no se puede exigir una · 'loading': se está leyendo un enlace del correo · 'choice': lo que hay
// aquí es de otra cuenta y falta decidir · 'locked': hay que crear cuenta o iniciar sesión.
export function profileAccess({ available, user, entering, sync }) {
  if (!available) return 'local'
  if (!user) return entering ? 'loading' : 'locked'
  return sync?.choice?.kind === 'foreign' ? 'choice' : 'open'
}

export function checkPassword(password, repeat, isNew = true) {
  if (!password) return 'Escribe tu contraseña.'
  if (isNew && password.length < MIN_PASSWORD) return `Usa al menos ${MIN_PASSWORD} caracteres.`
  if (repeat !== undefined && repeat !== password) return 'Las contraseñas no coinciden.'
  return ''
}

const BY_CODE = {
  invalid_credentials: 'Correo o contraseña incorrectos.',
  email_not_confirmed: 'Falta confirmar el correo: abre el enlace que te enviamos.',
  user_already_exists: 'No se pudo crear la cuenta con esos datos. Si ya tienes una, inicia sesión o recupera la contraseña.',
  email_exists: 'No se pudo crear la cuenta con esos datos. Si ya tienes una, inicia sesión o recupera la contraseña.',
  weak_password: 'Esa contraseña es muy débil o aparece en filtraciones conocidas. Elige otra más larga.',
  same_password: 'La contraseña nueva debe ser distinta de la anterior.',
  signup_disabled: 'Por ahora no se pueden crear cuentas nuevas.',
  email_provider_disabled: 'El acceso con correo está desactivado en el servidor.',
  over_email_send_rate_limit: 'El servidor llegó a su límite de correos. Espera un rato (hasta una hora) y prueba de nuevo.',
  over_request_rate_limit: 'Demasiados intentos. Espera unos minutos.',
  email_address_not_authorized: 'El servidor todavía no puede enviar correos a esa dirección. Avisa a quien administra AtomDip.',
  email_address_invalid: 'El servidor no acepta ese correo.',
  user_banned: 'Esta cuenta está bloqueada.',
  otp_expired: 'El enlace venció o ya se usó. Pide uno nuevo.',
  access_denied: 'El enlace no es válido o venció. Pide uno nuevo.',
  session_expired: 'Tu sesión venció. Inicia sesión de nuevo.',
  session_not_found: 'Tu sesión venció. Inicia sesión de nuevo.',
  reauthentication_needed: 'Por seguridad, pide otro enlace para cambiar la contraseña.',
}

export function authError(error) {
  const code = error?.code || ''
  if (BY_CODE[code]) return BY_CODE[code]
  if (error?.name === 'AuthRetryableFetchError' || error?.kind === 'load' || !error?.status || error.status >= 500) return 'No se pudo conectar con el servidor. Revisa tu conexión y prueba de nuevo.'
  if (error.status === 429) return BY_CODE.over_request_rate_limit
  return 'No se pudo completar. Prueba de nuevo.'
}

// Datos que trae la dirección al volver de un enlace del correo (flujo implícito: van en el #).
// -> null | { type: 'recovery' | 'signup' | …, error: '' | código }
export function readAuthLink(href) {
  const u = new URL(href)
  const p = new URLSearchParams(u.hash.slice(1))
  const error = p.get('error_code') || p.get('error') || u.searchParams.get('error_code') || u.searchParams.get('error') || ''
  if (!p.get('access_token') && !error) return null
  return { type: p.get('type') || '', error }
}

// Carpeta de la app, sin archivo, parámetros ni #: https://…/AtomDip/ (debe estar en Redirect URLs).
export const appUrl = (href) => new URL('./', href).href.replace(/[?#].*$/, '')

const SYNC = {
  network: 'Sin conexión con la nube. Tus cambios están guardados aquí y se subirán solos.',
  auth: 'La nube no reconoce tu sesión. Si no se arregla solo, cierra sesión y vuelve a entrar.',
  setup: 'La base de datos no está preparada: falta ejecutar supabase/schema.sql.',
  size: 'Tus datos superan el límite de la nube (3 MB). Siguen guardados aquí. Borrar la conversación de Dipas suele bastar.',
  outdated: 'Tu cuenta tiene datos de una versión más nueva de AtomDip. Recarga la página para actualizarla; mientras tanto no se sincroniza nada.',
  invalid: 'Los datos de la nube no se pueden leer. No se cambió nada, ni allí ni aquí.',
  local: 'No se pueden leer los datos de este navegador. No se subió nada.',
  quota: 'No queda espacio en este navegador. No se cambió nada.',
  backup: 'No hay espacio para la copia de seguridad, así que no se cambió nada. Borra copias antiguas o descarga tus datos.',
  server: 'La nube rechazó la operación. Tus datos siguen aquí.',
}
export const syncError = (kind) => SYNC[kind] || SYNC.server
