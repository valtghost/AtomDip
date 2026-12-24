// Parte social en Supabase: la ficha propia (public_profiles), las funciones con las que se ve la de otros y las imágenes (bucket
// «perfiles»). Nunca toca user_data. De otra persona solo se piden find_profile y my_partners, y todo pasa por readCard.
import { classify } from '../cloud/remote.js'
import { SQL_TIERS } from '../badges.js'
import { isFileName, isMediaPath, readCard, sameStats, trimStats } from './card.js'
import { bytesOf, safeMedia } from './media.js'
import { isUsername } from './username.js'
import { tr } from '../i18n.js'

export const BUCKET = 'perfiles'
const TABLE = 'public_profiles'
const COLS = 'username,level,streak,badges,avatar,banner,media_id'

// kind: los de classify, 'gone' (la ficha ya no existe), 'taken' | 'reserved' | 'limit' (nombre) y 'upload'
export function kindOf({ error, status }) {
  const text = `${error?.message || ''} ${error?.error || ''}`
  if (/atomdip_username_reserved/.test(text)) return 'reserved'
  if (/atomdip_username_limit/.test(text)) return 'limit'
  if (error?.code === 'PGRST116') return 'gone'
  if (error?.code === '23505') return 'taken'
  if (error?.code === 'PGRST202' || error?.code === '42883' || /bucket not found/i.test(text)) return 'setup'
  return classify({ error, status })
}
const fail = (kind) => Object.assign(new Error('social'), { kind })
const check = (res) => { if (res.error) throw fail(kindOf(res)); return res.data }
const stored = (res) => {
  if (!res.error) return res.data
  const status = Number(res.error.status || res.error.statusCode) || 0
  throw fail(/bucket not found/i.test(res.error.message || '') ? 'setup' : !status || status >= 500 || status === 429 ? 'network' : 'upload')
}
const own = (row) => { const card = row && readCard({ ...row, avatar: null, banner: null }); return card && { ...card, folder: row.media_id, avatar: isFileName(row.avatar) ? row.avatar : '', banner: isFileName(row.banner) ? row.banner : '' } }

export function createSocial(client) {
  const table = () => client.from(TABLE)
  const files = () => client.storage.from(BUCKET)
  const named = (name) => { if (!isUsername(name)) throw fail('invalid'); return { p_username: name } }
  // Borra de mi carpeta todo menos `keep`.
  const clean = async (folder, keep = []) => {
    const old = stored(await files().list(folder, { limit: 100 })).map((f) => f.name).filter((n) => !keep.includes(n))
    if (old.length) stored(await files().remove(old.map((n) => `${folder}/${n}`)))
  }
  // Escribe con las insignias de `stats`. Si el SQL aún no conoce las nuevas, el CHECK (23514) rechaza la fila entera: se repite con las
  // que admitía cada versión anterior (SQL_TIERS) y la ficha vuelve con `partial` (esas ids), para no insistir (useSocial). Al volver a ejecutar schema.sql se publican en la siguiente sesión.
  const withBadges = async (stats, write) => {
    let res = await write(stats)
    let sent = stats
    let partial
    for (const ids of SQL_TIERS.slice(1)) {
      const less = trimStats(stats, ids)
      if (res.error?.code !== '23514') break
      if (sameStats(less, sent)) continue
      res = await write(less)
      sent = less
      partial = ids
    }
    return { ...own(check(res)), ...(partial ? { partial } : {}) }
  }
  return {
    // Mi ficha { username, level, streak, badges, avatar, banner (nombres de archivo), folder }, o null si no soy visible.
    mine: async (uid) => own(check(await table().select(COLS).eq('user_id', uid).maybeSingle())),
    available: async (name) => check(await client.rpc('username_available', named(name))) === true,
    create: async (uid, name, stats) => withBadges(stats, (s) => table().insert({ user_id: uid, username: named(name).p_username, ...s }).select(COLS).single()),
    rename: async (uid, name) => own(check(await table().update({ username: named(name).p_username }).eq('user_id', uid).select(COLS).single())),
    saveStats: async (uid, { level, streak, badges }) => withBadges({ level, streak, badges }, (s) => table().update(s).eq('user_id', uid).select(COLS).single()),
    // Sube la imagen (null = quitarla), la muestra y borra la anterior. me: mi ficha.
    async setMedia(uid, me, kind, name, blob) {
      const showing = [me.avatar, me.banner].filter(Boolean)
      if (name && !showing.includes(name)) {
        await clean(me.folder, showing).catch((e) => { if (e.kind !== 'upload') throw e })
        const res = await files().upload(`${me.folder}/${name}`, blob, { contentType: blob.type, cacheControl: '3600' })
        if (res.error && !/exists/i.test(res.error.message || '')) stored(res)
      }
      const next = own(check(await table().update({ [kind]: name || null }).eq('user_id', uid).select(COLS).single()))
      await clean(next.folder, [next.avatar, next.banner]).catch(() => {}) // si falla, se limpia la próxima vez
      return next
    },
    // Dejar de ser visible. Primero las imágenes: sin la ficha ya no se sabría cuál es su carpeta.
    async hide(uid, me) {
      try { await clean(me.folder) } catch (e) { if (e.kind !== 'setup') throw e }
      check(await table().delete().eq('user_id', uid))
    },
    find: async (name) => readCard(check(await client.rpc('find_profile', named(name)))?.[0]),
    partners: async () => (check(await client.rpc('my_partners')) || []).map(readCard).filter(Boolean),
    add: async (name) => check(await client.rpc('add_partner', named(name))), // 'ok' | 'missing' | 'self' | 'limit'
    remove: async (name) => { check(await client.rpc('remove_partner', named(name))) },
    // Todo lo social de la cuenta (al borrar los datos de la nube). Sin esta parte instalada no hay nada que borrar.
    async wipe(uid) {
      try {
        const me = await this.mine(uid)
        if (me) await this.hide(uid, me)
        check(await client.rpc('remove_partner', { p_username: null }))
      } catch (e) { if (e.kind !== 'setup') throw e }
    },
    // Solo rutas de nuestro bucket, nunca direcciones. -> Blob comprobado
    async download(path) {
      if (!isMediaPath(path)) throw fail('invalid')
      return safeMedia(await bytesOf(stored(await files().download(path))))
    },
  }
}

const TEXT = {
  get network() { return tr('No se pudo conectar. Revisa tu conexión y prueba de nuevo.') },
  get auth() { return tr('La nube no reconoce tu sesión. Cierra sesión y vuelve a entrar.') },
  get setup() { return tr('Falta configurar esta parte en el servidor.') },
  get taken() { return tr('Ese nombre no está disponible.') }, get reserved() { return tr('Ese nombre no está disponible.') },
  get limit() { return tr('Cambiaste de nombre varias veces hace poco. Usa uno de los que ya tuviste o espera hasta 90 días.') },
  get size() { return tr('El servidor no aceptó esos datos: puede que falte volver a ejecutar supabase/schema.sql.') },
  get upload() { return tr('El servidor no aceptó la imagen. Prueba con otra.') },
  get gone() { return tr('Tu perfil público ya no existe: se quitó desde otro dispositivo.') },
  get invalid() { return tr('Ese nombre no es válido.') },
}
export const socialError = (e) => TEXT[e?.kind] || tr('No se pudo completar. Prueba de nuevo.')
