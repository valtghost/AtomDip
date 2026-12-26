// Resumen anual, descargas y borrado manual del año sobre lo guardado en este navegador (sin React). Funciona con o sin cuenta.
// local: createLocal() · lock(fn): exclusión entre pestañas (la misma de la sincronización) · synced(): con sesión, sube y
// baja lo pendiente y dice si quedó al día (cloud.settled, en useCloud).
import { toKey } from './dates.js'
import { purgeStatus, purgeYear, restoreYear, yearView } from './purge.js'
import { buildBackup } from './useStore.js'
import { dueYear, summaryFrom, yearVerdict } from './years.js'
import { yearReport } from './yearReport.js'
import { tr } from './i18n.js'

const CHANGED = ['habits', 'finance', 'stats', 'years']

// Archivo anual: un respaldo completo (se puede importar como cualquiera) marcado con su año. Lleva notas, diario, alimentación y sueño en
// claro; nunca claves de IA ni conversaciones.
export function yearFile(doc, year, today, now = new Date()) {
  const { habits, finance, stats, goals, notes, years, investments, debts, profile, food, sleep } = doc
  const text = JSON.stringify(buildBackup(habits, { annual: { year, summary: yearView(doc, year, today) }, finance, stats, goals, notes, years, investments, debts, profile, food, sleep }, now), null, 2)
  return { name: `atomdip-anual-${year}.json`, text }
}

export function createYearActions({ local, lock = (fn) => fn(), synced = async () => true, today = () => toKey(new Date()) }) {
  // -> { ok, ... } | { ok: false, error }
  const attempt = async (fn) => {
    try {
      return { ok: true, ...(await fn()) }
    } catch (e) {
      return { ok: false, error: e.kind === 'quota' ? tr('No queda espacio en este navegador. No se cambió nada.') : e.kind ? tr('No se pueden leer los datos de este navegador. No se cambió nada.') : e.message }
    }
  }
  return {
    // Todo lo que muestra la pantalla: { year, summary, verdict: yearVerdict, downloadable, status: purgeStatus }.
    view: (year = dueYear(today())) => { const doc = local.read(); const summary = yearView(doc, year, today()); return { year, summary, verdict: yearVerdict(summary), downloadable: today() >= summaryFrom(year), status: purgeStatus(doc, year, today()) } },
    file: (year) => yearFile(local.read(), year, today()),
    // Resumen imprimible (HTML), sin notas ni diario: { name, text, type }.
    report: (year) => ({ name: `atomdip-resumen-${year}.html`, text: yearReport(yearView(local.read(), year, today())), type: 'text/html;charset=utf-8' }),
    // file: texto leído del archivo que el usuario eligió en su disco (nunca el que se acaba de generar).
    purge: (year, { file, confirm }) => attempt(async () => {
      if (!(await synced())) throw new Error(tr('Primero hay que sincronizar: así no se borra nada que otro dispositivo haya cambiado. Revisa tu conexión y prueba de nuevo.'))
      await lock(() => {
        const doc = local.read()
        const next = purgeYear(doc, { year, today: today(), file, confirm })
        const owner = local.meta()?.owner
        if (owner) { try { local.addBackup(owner, 'purge', doc) } catch {} } // copia extra si cabe; la que cuenta es el archivo ya comprobado
        local.write(next, { only: CHANGED })
      })
    }),
    restore: (file) => attempt(() => lock(() => { local.write(restoreYear(local.read(), file), { only: CHANGED }) })),
  }
}
