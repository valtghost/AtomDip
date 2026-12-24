// Lo guardado en este navegador, visto por la sincronización: leer y escribir los datos de la app, la
// ficha de sincronización y las copias de seguridad. localStorage es la fuente: lo comparten las pestañas.
import { HABITS_KEY } from '../useStore.js'
import { FINANCE_KEY, forgetLegacy, LEGACY_KEY, loadFinance, saveFinance } from '../financeStorage.js'
import { validateFinance } from '../finance.js'
import { DIPAS_KEY, emptyKeys, sanitizeDipas } from '../dipas/history.js'
import { STATS_KEY } from '../useStats.js'
import { validateStats } from '../stats.js'
import { LOOK_KEY, readLook, validateLook } from '../look.js'
import { buildDoc, isEmptyDoc, rebaseLook, rebaseMeta, SCHEMA, summarize } from './document.js'
import { SUSPECT_KEY } from './suspect.js'

export const META_KEY = 'atomdip:sync:v1'
export const BACKUPS_KEY = 'atomdip:sync:backups:v1'
export const AUTH_KEY = 'atomdip:auth'
export const RELOAD_EVENT = 'atomdip:reload' // los hooks de estado vuelven a leer localStorage
const MAX_BACKUPS = 3 // por cuenta

const fail = (kind) => Object.assign(new Error(kind), { kind })

export function createLocal(store = globalThis.localStorage, announce = () => globalThis.window?.dispatchEvent(new Event(RELOAD_EVENT))) {
  const json = (key) => { const raw = store.getItem(key); return raw ? JSON.parse(raw) : null }
  const soft = (key) => { try { return json(key) } catch { return null } }
  const backups = () => { const l = soft(BACKUPS_KEY); return Array.isArray(l) ? l.filter((b) => b && b.id && b.doc) : [] }
  const setBackups = (list) => (list.length ? store.setItem(BACKUPS_KEY, JSON.stringify(list)) : store.removeItem(BACKUPS_KEY))

  return {
    // Lanza { kind: 'local' } si lo guardado no se puede leer: así nunca se sube algo a medias.
    read() {
      try { return buildDoc({ habits: json(HABITS_KEY), finance: loadFinance(store), dipas: json(DIPAS_KEY), stats: json(STATS_KEY), look: readLook(store) }) } catch { throw fail('local') }
    },
    // Todo o nada (se validan también las copias guardadas por versiones anteriores). Las claves de IA de este navegador se conservan, salvo wipeKeys.
    write(doc, { wipeKeys = false } = {}) {
      let mine
      try { mine = sanitizeDipas(json(DIPAS_KEY) || {}).settings } catch { mine = sanitizeDipas({}).settings }
      const settings = { ...mine, provider: doc.dipas.provider, models: doc.dipas.models, ...(wipeKeys ? { keys: emptyKeys(), proxyOk: false, audioOk: false, imageOk: false } : {}) }
      const next = [[HABITS_KEY, doc.habits], [FINANCE_KEY, validateFinance(doc.finance)], [DIPAS_KEY, { settings, messages: doc.dipas.messages }]]
      if (doc.stats) next.push([STATS_KEY, validateStats(doc.stats)]) // una copia sin estadísticas no borra las de aquí
      if (doc.look) next.push([LOOK_KEY, validateLook(doc.look)])
      const before = next.map(([k]) => [k, store.getItem(k)])
      try {
        for (const [k, v] of next) if (k === FINANCE_KEY) saveFinance(v, store); else store.setItem(k, JSON.stringify(v))
      } catch {
        for (const [k, v] of before) { try { if (v === null) store.removeItem(k); else store.setItem(k, v) } catch {} }
        throw fail('quota')
      }
      announce()
    },

    // { owner, version, prints, processed, empty, at, sending: [{ version, prints, processed, empty }] }
    // schema: formato con el que se calcularon las huellas (sin él, el de las versiones con categorías).
    meta: () => {
      const m = soft(META_KEY)
      if (!m || typeof m.owner !== 'string' || !m.prints || !m.processed) return null
      const base = m.schema ? m : rebaseMeta(m, soft(LEGACY_KEY))
      return m.schema >= 8 ? base : rebaseLook(base, soft(LOOK_KEY))
    },
    setMeta: (m) => { try { if (m) store.setItem(META_KEY, JSON.stringify({ ...m, schema: SCHEMA })); else store.removeItem(META_KEY) } catch { throw fail('quota') } },
    sessionUser: () => { const u = soft(AUTH_KEY)?.user; return u?.id ? { id: u.id, email: u.email || '' } : null },
    suspect: () => !!store.getItem(SUSPECT_KEY),
    clearSuspect: () => store.removeItem(SUSPECT_KEY),

    backups: (owner) => backups().filter((b) => b.owner === owner),
    // Antes de sobrescribir. Lanza { kind: 'backup' } si no cabe: entonces no se sobrescribe nada.
    // Sin la apariencia: restaurar datos no cambia el tema.
    addBackup(owner, reason, { look: _look, ...doc }) {
      if (isEmptyDoc(doc)) return
      const all = backups()
      const mine = all.filter((b) => b.owner === owner).slice(0, MAX_BACKUPS - 1)
      const entry = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, at: Date.now(), owner, reason, summary: summarize(doc), doc }
      try { setBackups([entry, ...mine, ...all.filter((b) => b.owner !== owner)]) } catch { throw fail('backup') }
    },
    forgetLegacy: () => forgetLegacy(store),
    removeBackup: (id) => setBackups(backups().filter((b) => b.id !== id)),

    // Lo que queda de una cuenta en este navegador, además de los datos: copias, ficha y datos dañados apartados.
    forget(owner) {
      setBackups(backups().filter((b) => b.owner !== owner))
      for (const k of [META_KEY, SUSPECT_KEY]) store.removeItem(k)
      forgetLegacy(store)
      const damaged = []
      for (let i = 0; i < store.length; i++) if (/^atomdip:.*:corrupt-\d+$/.test(store.key(i))) damaged.push(store.key(i))
      damaged.forEach((k) => store.removeItem(k))
    },
  }
}
