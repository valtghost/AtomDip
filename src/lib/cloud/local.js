// Lo guardado en este navegador, visto por la sincronización: leer y escribir los datos de la app, la
// ficha de sincronización y las copias de seguridad. localStorage es la fuente: lo comparten las pestañas.
import { HABITS_KEY } from '../useStore.js'
import { FINANCE_KEY, forgetLegacy, LEGACY_KEY, loadFinance, saveFinance } from '../financeStorage.js'
import { validateFinance } from '../finance.js'
import { DEFAULT_LIMIT, DIPAS_KEY, emptyKeys, sanitizeDipas, UNDO_KEY } from '../dipas/history.js'
import { STATS_KEY } from '../useStats.js'
import { validateStats } from '../stats.js'
import { LOOK_KEY, readLook, validateLook } from '../look.js'
import { DAILY_KEY, resetDaily } from '../daily.js'
import { MARKS_KEY } from '../../awareness/marks.js'
import { FOCUS_KEY } from '../../audio/focusSounds.js'
import { buildDoc, isEmptyDoc, rebaseLook, rebaseMeta, SCHEMA, summarize } from './document.js'
import { SUSPECT_KEY } from './suspect.js'
import { isValidCurrency } from '../fx.js'
import { DEBTS_KEY, FOOD_KEY, GOALS_KEY, INVESTMENTS_KEY, NOTES_KEY, PROFILE_KEY, SLEEP_KEY, YEARS_KEY } from '../section.js'
import { validateInvestments } from '../investments.js'
import { validateDebts } from '../debts.js'
import { validateFood } from '../food.js'
import { validateSleep } from '../../sleep/sleep.js'
import { RUN_KEY } from '../../sleep/alarms.js'
import { cleanName, validateProfile } from '../profile.js'
import { signupHandle } from '../social/username.js'
import { loadPrices, PRICES_KEY, savePrices } from '../prices.js'
import { validateGoals } from '../goals.js'
import { validateNotes } from '../notes.js'
import { PAD_KEY, resetPad } from '../notepad.js'
import { validateYears } from '../years.js'

export const META_KEY = 'atomdip:sync:v1'
export const BACKUPS_KEY = 'atomdip:sync:backups:v1'
export const AUTH_KEY = 'atomdip:auth'
export const RELOAD_EVENT = 'atomdip:reload' // los hooks de estado vuelven a leer localStorage
const MAX_BACKUPS = 3 // por cuenta

const fail = (kind) => Object.assign(new Error(kind), { kind })

// Datos dañados que se apartaron al leerlos.
function dropDamaged(store) {
  const damaged = []
  for (let i = 0; i < store.length; i++) if (/^atomdip:.*:corrupt-\d+$/.test(store.key(i))) damaged.push(store.key(i))
  damaged.forEach((k) => store.removeItem(k))
}

export function createLocal(store = globalThis.localStorage, announce = () => globalThis.window?.dispatchEvent(new Event(RELOAD_EVENT))) {
  const json = (key) => { const raw = store.getItem(key); return raw ? JSON.parse(raw) : null }
  const soft = (key) => { try { return json(key) } catch { return null } }
  const backups = () => { const l = soft(BACKUPS_KEY); return Array.isArray(l) ? l.filter((b) => b && b.id && b.doc) : [] }
  const setBackups = (list) => (list.length ? store.setItem(BACKUPS_KEY, JSON.stringify(list)) : store.removeItem(BACKUPS_KEY))

  return {
    // Lanza { kind: 'local' } si lo guardado no se puede leer: así nunca se sube algo a medias.
    read() {
      try { return buildDoc({ habits: json(HABITS_KEY), finance: loadFinance(store), dipas: json(DIPAS_KEY), stats: json(STATS_KEY), look: readLook(store), goals: json(GOALS_KEY), notes: json(NOTES_KEY), years: json(YEARS_KEY), investments: json(INVESTMENTS_KEY), debts: json(DEBTS_KEY), profile: json(PROFILE_KEY), food: json(FOOD_KEY), sleep: json(SLEEP_KEY) }) } catch { throw fail('local') }
    },
    // Todo o nada (se validan también las copias guardadas por versiones anteriores). Las claves de IA de este navegador se conservan, salvo wipeKeys.
    // only: solo esas secciones (el resto ni se toca).
    write(doc, { wipeKeys = false, only = null } = {}) {
      let mine
      try { mine = sanitizeDipas(json(DIPAS_KEY) || {}).settings } catch { mine = sanitizeDipas({}).settings }
      const settings = { ...mine, provider: doc.dipas.provider, models: doc.dipas.models, ...(wipeKeys ? { keys: emptyKeys(), proxyOk: false, audioOk: false, imageOk: false, foodOk: false, limit: DEFAULT_LIMIT } : {}) }
      const all = [['habits', HABITS_KEY, doc.habits], ['finance', FINANCE_KEY, validateFinance(doc.finance)], ['dipas', DIPAS_KEY, { settings, messages: doc.dipas.messages }]]
      // Una copia antigua sin alguna de estas secciones no borra la de aquí.
      for (const [s, key, validate] of [['stats', STATS_KEY, validateStats], ['look', LOOK_KEY, validateLook], ['goals', GOALS_KEY, validateGoals], ['notes', NOTES_KEY, validateNotes], ['years', YEARS_KEY, validateYears], ['investments', INVESTMENTS_KEY, validateInvestments], ['debts', DEBTS_KEY, validateDebts], ['profile', PROFILE_KEY, validateProfile], ['food', FOOD_KEY, validateFood], ['sleep', SLEEP_KEY, validateSleep]]) if (doc[s]) all.push([s, key, validate(doc[s])])
      const next = all.filter(([s]) => !only || only.includes(s)).map(([, k, v]) => [k, v])
      const before = next.map(([k]) => [k, store.getItem(k)])
      try {
        for (const [k, v] of next) if (k === FINANCE_KEY) saveFinance(v, store); else store.setItem(k, JSON.stringify(v))
      } catch {
        // Dos vueltas: la primera libera lo que había crecido y la segunda repone lo que entonces no cupo.
        for (let i = 0; i < 2; i++) for (const [k, v] of before) { try { if (v === null) store.removeItem(k); else store.setItem(k, v) } catch {} }
        throw fail('quota')
      }
      announce()
    },

    // { owner, version, prints, processed, stamps, purged, epoch, empty, at, sending: [{ version, prints, processed, stamps, purged, epoch, empty }] }
    // schema: formato con el que se calcularon las huellas (sin él, el de las versiones con categorías).
    meta: () => {
      const m = soft(META_KEY)
      if (!m || typeof m.owner !== 'string' || !m.prints || !m.processed) return null
      const base = m.schema ? m : rebaseMeta(m, soft(LEGACY_KEY))
      return m.schema >= 8 ? base : rebaseLook(base, soft(LOOK_KEY))
    },
    setMeta: (m) => { try { if (m) store.setItem(META_KEY, JSON.stringify({ ...m, schema: SCHEMA })); else store.removeItem(META_KEY) } catch { throw fail('quota') } },
    sessionUser: () => { const u = soft(AUTH_KEY)?.user; return u?.id ? { id: u.id, email: u.email || '' } : null },
    // Moneda elegida al crear la cuenta (viaja en los datos del usuario de Supabase), o ''.
    signupCurrency: () => { const c = soft(AUTH_KEY)?.user?.user_metadata?.currency; return isValidCurrency(c) ? c : '' },
    // Cómo quiere que lo llamen, escrito al crear la cuenta, o ''.
    signupName: () => cleanName(soft(AUTH_KEY)?.user?.user_metadata?.name),
    // El @username pedido al crear la cuenta y aún sin usar, o ''.
    signupUsername: () => signupHandle(soft(AUTH_KEY)?.user),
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
      return entry.id
    },
    forgetLegacy: () => forgetLegacy(store),
    removeBackup: (id) => setBackups(backups().filter((b) => b.id !== id)),

    // Lo que queda de una cuenta en este navegador, además de los datos: copias, ficha, precios consultados (dicen qué activos tenía), modo, detonantes y frases vistas, borradores de notas, sonido de enfoque, alarmas en curso y datos
    // dañados apartados.
    forget(owner) {
      setBackups(backups().filter((b) => b.owner !== owner))
      for (const k of [META_KEY, SUSPECT_KEY, PRICES_KEY, DAILY_KEY, MARKS_KEY, FOCUS_KEY, RUN_KEY, PAD_KEY, UNDO_KEY]) store.removeItem(k)
      forgetLegacy(store)
      dropDamaged(store)
    },
    // Tras «Empezar de 0»: lo auxiliar que aún guarda historial. Se quedan los ajustes (precios activados y su clave, tema, claves de IA).
    // keep: id de una copia que sí se conserva.
    startOver(owner, keep = '') {
      setBackups(backups().filter((b) => b.owner !== owner || b.id === keep))
      store.removeItem(SUSPECT_KEY)
      forgetLegacy(store)
      dropDamaged(store)
      resetDaily(store)
      store.removeItem(MARKS_KEY)
      store.removeItem(RUN_KEY)
      store.removeItem(UNDO_KEY)
      resetPad(store, soft(PROFILE_KEY)?.reset) // borradores: solo si también se borraron las notas
      if (store.getItem(PRICES_KEY)) savePrices({ ...loadPrices(store), quotes: {}, rates: {} }, store)
      announce()
    },
  }
}
