// «Empezar de 0»: borra todo el historial y deja el nivel al mínimo, sin tocar la identidad (foto, nombre, región, @username, insignias, socios) ni
// las preferencias. Lógica pura más la acción sobre lo guardado (sin React). La marca de corte y sus garantías: epoch.js.
import { toKey } from './dates.js'
import { epochOf, healReset } from './epoch.js'
import { hasMoney } from './fx.js'
import { resolveGoals } from './goals.js'
import { profileOf } from './progress.js'
import { defaultProfile, validateProfile } from './profile.js'
import { defaultStats } from './stats.js'
import { emptyDoc } from './cloud/document.js'
import { resetSleep } from '../sleep/sleep.js'
import { m, tr } from './i18n.js'

export const CONFIRM_WORD = m('EMPEZAR')
export const confirmWord = () => tr(CONFIRM_WORD)
// Vale la palabra que se enseña y, en cualquier idioma, la española.
export const confirms = (text) => [CONFIRM_WORD, confirmWord()].includes(String(text || '').trim().toUpperCase())

// Lo que muestra el diálogo. Si se añade una sección al documento, decide aquí y en startOver qué le pasa (tests/reset.test.js lo exige).
export const ERASED = [
  m('Hábitos, carpetas y eventos, con todo lo marcado en el calendario'),
  m('Movimientos, ingresos y gastos fijos, suscripciones y etiquetas'),
  m('Inversiones, deudas y metas, y el saldo declarado de tu fondo de emergencia'),
  m('Alimentación: objetivo, peso, datos base e insumos'),
  m('Sueño: noches registradas, y las alarmas de tus hábitos'),
  m('Cierres mensuales, rachas y resúmenes anuales'),
  m('Conversaciones con Dipas, temporizadores en curso y las copias automáticas de este navegador'),
  m('Modo de conciencia y detonantes anotados'),
  m('Nivel y XP: vuelves al nivel 1'),
]
export const KEPT = [
  m('Foto o GIF, banner, @username y tu nombre'),
  m('Insignias ya desbloqueadas (no vuelven a dar XP)'),
  m('Socios y tu cuenta'),
  m('Tus alarmas propias, el objetivo de sueño, y tu país y zona horaria'),
  m('Tema, temas propios, sonidos de interfaz, cursor, idioma, moneda, porcentajes del método, meses del fondo de emergencia, modos y sabiduría diaria activados o no, sonido de enfoque, día de cierre y claves de IA'),
]

// doc -> el documento que queda. notes: también se borran notas y diario. Lanza Error si algo no cuadra.
export function startOver(doc, { today = toKey(new Date()), now = Date.now(), notes = false } = {}) {
  const blank = emptyDoc()
  const f = doc.finance
  // Lo ganado y aún sin guardar también se conserva.
  const { badges, photo, name, region } = profileOf({ ...doc, profile: healReset(doc.profile, today) }, resolveGoals(doc.goals, f, today), today)
  const n = epochOf(doc.profile) + 1
  return {
    ...blank,
    finance: { ...blank.finance, currency: f.currency, period: f.period, budgetSplit: f.budgetSplit, ...(f.currencySet || hasMoney(f) ? { currencySet: true } : {}), ...(f.rates ? { rates: f.rates } : {}), ...(f.pyramid?.months ? { pyramid: { months: f.pyramid.months } } : {}) },
    dipas: { ...doc.dipas, messages: [] },
    stats: { ...defaultStats(), closingDay: doc.stats.closingDay, closingDayAt: doc.stats.closingDayAt },
    look: doc.look,
    sleep: resetSleep(doc.sleep),
    notes: notes ? blank.notes : doc.notes,
    profile: validateProfile({
      ...defaultProfile(), badges, ...(photo ? { photo } : {}), ...(name ? { name } : {}), ...(region ? { region } : {}),
      reset: { n, day: today, at: now, notes: notes ? n : doc.profile.reset?.notes || 0, kept: Object.keys(badges) },
    }),
  }
}

const FAIL = {
  get word() { return tr('Escribe {confirmWord} para confirmar.', { confirmWord: confirmWord() }) },
  get sync() { return tr('Con la sesión iniciada hace falta conexión y estar al día: así se borra también en tu cuenta y en tus otros dispositivos. Revisa tu conexión, responde lo que esté pendiente en Ajustes y prueba de nuevo. No se cambió nada.') },
  get quota() { return tr('No queda espacio en este navegador. No se cambió nada.') },
  get read() { return tr('No se pueden leer los datos de este navegador. No se cambió nada.') },
}

// local, lock y synced: como en yearActions.js. -> ({ word, notes }) => { ok } | { ok: false, error }
export const createStartOver = ({ local, lock = (fn) => fn(), synced = async () => true, today = () => toKey(new Date()) }) => async ({ word, notes = false }) => {
  if (!confirms(word)) return { ok: false, error: FAIL.word }
  try {
    if (!(await synced())) return { ok: false, error: FAIL.sync }
    await lock(() => {
      local.write(startOver(local.read(), { today: today(), notes })) // todo o nada
      local.startOver(local.meta()?.owner)
    })
    return { ok: true }
  } catch (e) {
    return { ok: false, error: e.kind === 'quota' ? FAIL.quota : FAIL.read }
  }
}
