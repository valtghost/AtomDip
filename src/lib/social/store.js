// GIF y banner de este navegador, en IndexedDB: pesan demasiado para localStorage, los respaldos y el documento sincronizado, y no van en
// ninguno. (La foto fija sigue donde siempre, en el perfil.)
//   { id: 'avatar' | 'banner', blob: Blob | null, photoAt, owner, file, pending, at }
//   photoAt (avatar): la foto fija que acompaña al GIF; si cambia, el GIF ya no vale · owner: cuenta con la que se guardó ('' sin sesión)
//   file: con qué nombre está en la cuenta ('' = solo aquí) · pending: falta publicarlo
import { tr } from '../i18n.js'
const NAME = 'atomdip-media'
const run = (mode, fn) => new Promise((ok, fail) => {
  const open = indexedDB.open(NAME, 1)
  open.onupgradeneeded = () => open.result.createObjectStore('media', { keyPath: 'id' })
  open.onerror = () => fail(open.error)
  open.onsuccess = () => {
    const db = open.result
    const tx = db.transaction('media', mode)
    const req = fn(tx.objectStore('media'))
    tx.oncomplete = () => { db.close(); ok(req.result) }
    tx.onabort = tx.onerror = () => { db.close(); fail(tx.error) }
  }
})
export const readMedia = async () => { try { return Object.fromEntries((await run('readonly', (s) => s.getAll())).map((x) => [x.id, x])) } catch { return {} } }
export const saveMedia = (rec) => run('readwrite', (s) => s.put(rec)).catch(() => { throw new Error(tr('No hay espacio en este navegador para guardar esa imagen.')) })
export const dropMedia = (id) => run('readwrite', (s) => s.delete(id)).catch(() => {})
// Al quitar los datos de este navegador: las imágenes y qué cuenta tenía perfil público. Lo que esté en pantalla se vuelve a leer.
export const CLEARED = 'atomdip:media-cleared'
export const FLAG = 'atomdip:social' // cuenta con perfil público en este navegador: sin esto no se consulta nada hasta abrir Perfil
export async function clearMedia() {
  await run('readwrite', (s) => s.clear()).catch(() => {})
  try { localStorage.removeItem(FLAG) } catch {}
  window.dispatchEvent(new Event(CLEARED))
}
