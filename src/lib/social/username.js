// @username: el nombre único con el que otros buscan y abren un perfil. No es el nombre para Dipas (profile.js), que es privado.
// La base de datos aplica las mismas reglas (supabase/schema.sql); aquí se comprueban para avisar antes.
import { tr } from '../i18n.js'
export const MAX_USERNAME = 20
const FORMAT = /^[a-z0-9](_?[a-z0-9]){2,19}$/
// Podrían hacerse pasar por la app o por quien la administra. La misma lista que username_reserved en el SQL.
export const RESERVED = [
  'admin', 'administrador', 'administrator', 'root', 'sistema', 'system', 'soporte', 'support', 'ayuda', 'help', 'dipas', 'moderador',
  'moderator', 'mod', 'staff', 'oficial', 'official', 'seguridad', 'security', 'supabase', 'null', 'undefined', 'anonimo', 'anonymous',
  'invitado', 'guest', 'usuario', 'user', 'username', 'perfil', 'socio', 'socios',
]

// Lo escrito -> la forma que se guarda: sin espacios alrededor ni @ inicial, y en minúsculas. No corrige nada más.
export const normalizeUsername = (raw) => String(raw ?? '').trim().replace(/^@/, '').toLowerCase()
export const isUsername = (name) => typeof name === 'string' && name.length <= MAX_USERNAME && FORMAT.test(name)
const reserved = (name) => { const s = name.replaceAll('_', ''); return s.includes('atomdip') || RESERVED.includes(s) }

// El elegido al crear la cuenta: viaja en los datos del usuario de Supabase, que solo ve él. '' si no hay o no vale.
export const signupHandle = (user) => { const name = normalizeUsername(user?.user_metadata?.username); return usernameError(name) ? '' : name }

// Motivo por el que no sirve, o ''. name: ya normalizado.
export function usernameError(name) {
  if (!name) return tr('Escribe un nombre de usuario.')
  if (/[^a-z0-9_]/.test(name)) return tr('Usa solo letras sin tilde ni ñ, números y guion bajo (_).')
  if (!isUsername(name)) return name.length > MAX_USERNAME ? tr('Usa {maxUsername} caracteres como mucho.', { maxUsername: MAX_USERNAME }) : name.replaceAll('_', '').length < 3 ? tr('Usa al menos 3 letras o números.') : tr('El guion bajo va entre letras o números, de uno en uno.')
  return reserved(name) ? tr('Ese nombre no está disponible.') : ''
}
