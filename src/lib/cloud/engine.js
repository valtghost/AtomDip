// Motor de sincronización (sin React ni red propia: todo llega por parámetros, ver tests/cloud-sync).
//
// - localStorage manda: aquí solo se copia a la nube en segundo plano, o de la nube a localStorage.
// - La ficha `meta` recuerda de qué cuenta son los datos locales y cuál fue la última versión común
//   (huella por sección). Con ella se sabe quién cambió: solo local -> subir; solo la nube -> bajar;
//   secciones distintas -> unir; la misma sección en ambos -> preguntar (Estadísticas no:
//   los cierres de los dos lados se unen; tampoco Metas, Notas y diario, Resúmenes anuales, Inversiones, Deudas, Perfil, Alimentación ni Sueño).
// - Si solo uno de los dos lados borró un año, antes de comparar se ajusta lo local (reconcilePurge, en purge.js).
// - «Empezar de 0» sube la época del perfil (epoch.js) y manda la mayor, sin preguntar: lo de una época anterior no se une ni se sube.
//   Con la cuenta ya enlazada; al entrar por primera vez, la época que vale es la de la cuenta.
// - La apariencia va aparte: siempre queda la última elegida, y nunca provoca una pregunta, un aviso ni una copia.
// - Toda escritura en la nube exige que siga en la versión conocida. Sin ficha (primer inicio de sesión)
//   no se sube nada sin haber descargado antes, y si hay datos en los dos lados se pregunta.
// - Cada versión la genera quien escribe y se apunta en `sending` antes de enviarla: si la respuesta se
//   pierde, la próxima vez se reconoce como propia y no como un conflicto.
//
// Preguntas (state.choice.kind): 'first' primer inicio de sesión con datos · 'conflict' cambió lo mismo en
// los dos lados · 'foreign' los datos locales son de otra cuenta · 'gone' los datos de la nube se borraron ·
// 'emptied' lo local quedó vacío o dañado y la nube tiene datos.
import { baseOf, changedSections, differing, emptyDoc, isEmptyDoc, parseRow, SCHEMA, SECTIONS, summarize } from './document.js'
import { stable } from '../digest.js'
import { mergeLook, sameLook } from '../look.js'
import { mergeStats } from '../stats.js'
import { DEFAULT_CURRENCY, validateFinance } from '../finance.js'
import { hasMoney } from '../fx.js'
import { mergeGoals } from '../goals.js'
import { mergeInvestments } from '../investments.js'
import { mergeDebts } from '../debts.js'
import { mergeNotes } from '../notes.js'
import { mergeFood } from '../food.js'
import { mergeSleep } from '../../sleep/sleep.js'
import { importProfile, mergeProfile } from '../profile.js'
import { epochOf } from '../epoch.js'
import { mergeYears } from '../years.js'
import { purgedOf, reconcilePurge } from '../purge.js'

export const DEBOUNCE = 2500
// Secciones que se unen solas. (base: marcas de la última versión común)
const UNION = {
  stats: mergeStats,
  goals: (a, b, base) => mergeGoals(a, b, base?.goals),
  notes: (a, b, base) => mergeNotes(a, b, base),
  years: mergeYears,
  investments: (a, b, base) => mergeInvestments(a, b, base?.investments),
  debts: (a, b, base) => mergeDebts(a, b, base?.debts),
  profile: mergeProfile,
  food: (a, b, base) => mergeFood(a, b, base?.food),
  sleep: (a, b, base) => mergeSleep(a, b, base?.sleep),
}
const RETRY = [5000, 15000, 60000, 300000]
const BLOCKED_RETRY = 3000
const randomVersion = () => {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID()
  const h = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('')
  return h.replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-')
}

// remote: createRemote() · local: createLocal() · lock(fn): exclusión entre pestañas
// canApply(): ¿se pueden cambiar ya los datos de la pantalla? · onState(state)
export function createEngine({ remote, local, lock = (fn) => fn(), canApply = () => true, onState = () => {}, timers = globalThis }) {
  let user = null
  let state = { phase: 'off', choice: null, error: '', at: 0 }
  let running = null
  let again = false
  let timer = 0
  let fails = 0

  const set = (patch) => { state = { ...state, ...patch }; onState(state) }
  const current = (uid) => user === uid && local.sessionUser()?.id === uid
  const later = (ms) => { timers.clearTimeout(timer); timer = timers.setTimeout(() => sync(), ms) }

  // Hay datos por bajar pero la pantalla está ocupada (un formulario abierto, Dipas respondiendo).
  const waitToApply = () => { timers.clearTimeout(timer); timer = timers.setTimeout(() => (canApply() ? sync() : waitToApply()), BLOCKED_RETRY) }

  const adopt = (uid, version, base, empty) => {
    local.setMeta({ owner: uid, version, ...base, empty, at: Date.now() })
    local.clearSuspect()
  }
  const adoptDoc = (uid, version, doc) => adopt(uid, version, baseOf(doc), isEmptyDoc(doc))

  // -> false si la nube cambió entre medias.
  async function push(uid, doc, prev) {
    const version = randomVersion()
    const sent = { version, ...baseOf(doc), empty: isEmptyDoc(doc) }
    const meta = local.meta()
    if (meta?.owner === uid) local.setMeta({ ...meta, sending: [sent, ...(meta.sending || [])].slice(0, 5) })
    set({ phase: 'syncing' })
    if (!(await remote.write(uid, doc, version, prev))) return false
    if (current(uid)) adopt(uid, version, sent, sent.empty)
    return true
  }

  const ask = (kind, doc, row, cloud, extra = {}) => {
    const version = row?.version ?? null
    const same = state.choice?.kind === kind && state.choice.version === version
    set({ phase: 'choice', error: '', choice: { kind, version, local: summarize(doc), cloud: summarize(cloud), cloudEmpty: isEmptyDoc(cloud), cloudAt: row?.updated_at || null, sections: dataOnly(SECTIONS), dismissed: same && state.choice.dismissed, ...extra } })
    return 'choice'
  }

  // Secciones con datos del usuario (todas menos la apariencia).
  const dataOnly = (sections) => sections.filter((s) => s !== 'look')
  const merge = (sections, a, b) => Object.fromEntries(SECTIONS.map((s) => [s, sections.includes(s) ? a[s] : b[s]]))

  // Un intento. -> 'done' | 'choice' | 'again' | 'blocked' | 'stop'
  async function step(uid, decision) {
    if (!current(uid)) return 'stop'
    let meta = local.meta()
    let doc = local.read()
    const linked = meta?.owner === uid
    let emptied = false
    if (linked && !decision) {
      const dirty = changedSections(doc, meta)
      // Quedar vacío por «Empezar de 0» es a propósito. Y con una época menor que la ya vista (marca perdida) no se sube sin mirar la nube.
      const cleared = epochOf(doc.profile) > (meta.epoch || 0)
      emptied = dataOnly(dirty).length > 0 && ((isEmptyDoc(doc) && !meta.empty && !cleared) || local.suspect())
      if (!dirty.length) {
        local.clearSuspect()
        const head = await remote.head(uid)
        if ((head?.version ?? null) === meta.version) return 'done'
      } else if (!emptied && epochOf(doc.profile) >= (meta.epoch || 0) && await push(uid, doc, meta.version)) return 'done'
    }

    const row = await remote.fetch(uid)
    if (!current(uid)) return 'stop'
    if (row && row.schema_version > SCHEMA) throw Object.assign(new Error('sync'), { kind: 'outdated' })
    let cloud
    try { cloud = row ? parseRow(row.data) : emptyDoc() } catch { throw Object.assign(new Error('sync'), { kind: 'invalid' }) }
    const version = row?.version ?? null
    // Desde aquí hasta escribir en localStorage no hay esperas: lo leído sigue vigente.
    meta = local.meta()
    doc = local.read()
    if ((meta?.owner === uid) !== linked) return 'again'

    if (linked) {
      const mine = meta.sending?.find((s) => s.version === version)
      if (mine && version !== meta.version) {
        adopt(uid, version, { prints: mine.prints, processed: mine.processed, stamps: mine.stamps, purged: mine.purged, epoch: mine.epoch }, mine.empty)
        return 'again'
      }
    }

    const pick = decision && decision.version === version ? decision.pick : null
    const load = (target, opts) => {
      if (!canApply()) return false
      // Llega un año borrado en otro dispositivo: lo que se va de aquí queda como copia, si cabe.
      if (linked && ['habits', 'finance'].some((s) => purgedOf(target)[s] > purgedOf(doc)[s])) { try { local.addBackup(uid, 'purge', doc) } catch {} }
      local.write(target, opts)
      return true
    }
    const [here, there] = [epochOf(doc.profile), epochOf(cloud.profile)]
    if (linked && row && here !== there) {
      const profile = mergeProfile(doc.profile, cloud.profile)
      // Aquí ya se había aplicado ese corte y se perdió la marca (datos dañados, una pestaña con la app anterior): se repone.
      if (here < there && (meta.epoch || 0) >= there) return load({ ...doc, profile }) ? 'again' : 'blocked'
      const [last, old] = here > there ? [doc, cloud] : [cloud, doc]
      const notes = last.profile.reset.notes > epochOf(old.profile) ? last.notes : mergeNotes(doc.notes, cloud.notes, meta.stamps)
      const next = { ...last, look: mergeLook(doc.look, cloud.look), notes, profile }
      if (here > there) {
        // Se empezó de 0 en este dispositivo (sin sesión, o mientras otro subía algo): lo de la nube es de antes.
        if (version !== meta.version) local.addBackup(uid, 'cloud', cloud)
        if (differing(next, doc).length && !load(next)) return 'blocked'
        return (await push(uid, next, version)) ? 'done' : 'again'
      }
      // Se empezó de 0 en otro dispositivo. Lo que aquí no se había subido queda como copia, que solo vuelve si el usuario la restaura.
      if (!canApply()) return 'blocked'
      const unsent = changedSections(doc, meta).some((s) => !['look', 'profile'].includes(s))
      const copy = unsent ? local.addBackup(uid, 'reset', doc) : ''
      load(next)
      local.startOver(uid, copy)
      adoptDoc(uid, version, cloud)
      return 'again'
    }
    if (linked && row) {
      const fixed = reconcilePurge(doc, cloud, meta.purged)
      if (fixed !== doc) return load(fixed) ? 'again' : 'blocked'
    }
    // La apariencia que queda. Con datos de otra cuenta aquí, la de esta: la de la otra no se le pasa.
    const look = meta && !linked ? cloud.look : mergeLook(doc.look, cloud.look)
    const best = { ...cloud, look }
    // Lo local ya es lo de la nube, salvo quizá la apariencia: si la de aquí es más nueva, la próxima vuelta la sube.
    const settled = () => { adoptDoc(uid, version, cloud); return sameLook(look, cloud.look) ? 'done' : 'again' }
    // Cuenta nueva: la moneda elegida al crearla vale si aquí aún no hay montos; si los hay, manda la suya.
    const signup = !linked && !meta && !row && !hasMoney(doc.finance) && !doc.investments.items.length && !doc.debts.items.length ? local.signupCurrency?.() || '' : ''
    const wanted = signup && (signup !== doc.finance.currency || !doc.finance.currencySet) ? { ...doc.finance, currency: signup, currencySet: true, rates: signup === doc.finance.currency ? doc.finance.rates : undefined } : doc.finance
    // El nombre y la región no cuentan como dato (no hace falta preguntar por ellos): si falta en un lado, llega del otro. Escrito al crear la cuenta, vale
    // mientras no se ponga otro (at: 1). El de otra cuenta no se le pasa a esta.
    const alias = !linked && !meta && !row && !doc.profile.name ? local.signupName?.() || '' : ''
    const { name: _name, region: _region, ...unnamed } = doc.profile
    const own = meta && !linked ? unnamed : alias ? { ...unnamed, name: { text: alias, at: 1 } } : doc.profile
    const sameName = (a, b) => stable([a.name || null, a.region || null]) === stable([b.name || null, b.region || null])
    // Bajar la nube a este navegador sin perder el nombre ni la región puestos aquí.
    const adoptCloud = () => {
      const profile = own.name || own.region ? mergeProfile({ ...cloud.profile, name: own.name || cloud.profile.name, region: own.region || cloud.profile.region }, cloud.profile) : cloud.profile
      if (!load({ ...best, profile })) return 'blocked'
      const r = settled()
      return sameName(profile, cloud.profile) ? r : 'again'
    }
    const pushLocal = async (prev) => {
      // Elegir lo de este dispositivo no quita insignias, XP ni foto que ya estaban en la cuenta.
      // Tampoco cambia cuándo empezó de 0 la cuenta: si fue después, lo que se sube no vuelve a dar XP.
      const profile = !row ? own : linked ? mergeProfile(own, cloud.profile) : importProfile(cloud.profile, own)
      const next = { ...doc, look, finance: validateFinance(wanted), profile }
      if ((!sameLook(look, doc.look) || wanted !== doc.finance || stable(profile) !== stable(doc.profile)) && !load(next)) return 'blocked'
      return (await push(uid, next, prev)) ? 'done' : 'again'
    }

    if (row && !dataOnly(differing(doc, cloud)).length) {
      if (!sameLook(look, doc.look) && !load({ ...doc, look })) return 'blocked'
      return settled()
    }

    if (!linked) {
      const foreign = !!meta && !isEmptyDoc(doc)
      if (foreign) {
        const unsynced = !!meta.sending?.length || dataOnly(changedSections(doc, meta)).length > 0
        if (pick !== 'cloud') return ask('foreign', doc, row, cloud, { unsynced })
        if (!canApply()) return 'blocked'
        if (unsynced) local.addBackup(meta.owner, 'account', doc)
        local.write(best, { wipeKeys: !!decision.wipeKeys })
        local.forgetLegacy() // la copia anterior era de la otra cuenta
        return settled()
      }
      if (wanted !== doc.finance && isEmptyDoc({ ...doc, finance: { ...doc.finance, currency: DEFAULT_CURRENCY } })) return pushLocal(null)
      if (isEmptyDoc(doc)) {
        // Desde la 10, una moneda guardada en una cuenta vacía es la que se eligió.
        const chosen = row?.schema_version >= 10 && (cloud.finance.currency !== doc.finance.currency || (cloud.finance.currencySet && !doc.finance.currencySet))
        if (isEmptyDoc(cloud) && !chosen && !cloud.profile.reset) {
          if (!sameLook(look, cloud.look) || !sameName(own, cloud.profile) || !sameName(own, doc.profile)) return pushLocal(version) // solo se eligió un tema, un nombre o una región
          if (!sameLook(look, doc.look) && !load({ ...doc, look })) return 'blocked'
          adoptDoc(uid, version, { ...doc, look })
          return 'done'
        }
        return adoptCloud()
      }
      if (!pick || (pick === 'cloud' && isEmptyDoc(cloud))) return ask('first', doc, row, cloud, cloud.profile.reset?.n && epochOf(doc.profile) < epochOf(cloud.profile) ? { resetAt: cloud.profile.reset.at } : {})
      if (pick === 'cloud') {
        if (!canApply()) return 'blocked'
        local.addBackup(uid, 'local', doc)
        return adoptCloud()
      }
      local.addBackup(uid, 'cloud', cloud)
      return pushLocal(version)
    }

    if (!row && meta.version !== null) {
      if (pick !== 'local') return ask('gone', doc, row, cloud)
      return pushLocal(null)
    }

    const dirty = dataOnly(changedSections(doc, meta))
    const theirs = changedSections(cloud, meta)
    const differ = differing(doc, cloud)
    if (!pick && dirty.length && ((isEmptyDoc(doc) && !meta.empty) || local.suspect())) return ask('emptied', doc, row, cloud)
    if (state.choice?.kind === 'emptied' && pick) {
      if (pick === 'local') {
        local.addBackup(uid, 'cloud', cloud)
        return pushLocal(version)
      }
      if (!canApply()) return 'blocked'
      local.addBackup(uid, 'local', doc)
      load(best)
      return settled()
    }
    const clash = dirty.filter((s) => theirs.includes(s) && differ.includes(s))
    const both = clash.filter((s) => !UNION[s])
    if (both.length && !pick) return ask('conflict', doc, row, cloud, { sections: both })
    if (!canApply()) return 'blocked'
    if (both.length) local.addBackup(uid, pick === 'local' ? 'cloud' : 'local', pick === 'local' ? cloud : doc)
    else if (isEmptyDoc(cloud)) local.addBackup(uid, 'local', doc)
    // Secciones que se quedan como están aquí; el resto viene de la nube.
    const keep = dirty.filter((s) => !both.includes(s) || pick === 'local')
    load({ ...merge(keep, doc, cloud), ...Object.fromEntries(clash.filter((s) => UNION[s]).map((s) => [s, UNION[s](doc[s], cloud[s], meta.stamps)])), look })
    const r = settled()
    return keep.length ? 'again' : r
  }

  async function pass(uid, decision) {
    let r = 'again'
    // La decisión solo vale para el primer intento: si algo cambió, se vuelve a preguntar.
    for (let i = 0; i < 5 && r === 'again'; i++) r = await step(uid, i ? null : decision)
    return r
  }

  async function run(decision) {
    const uid = user
    if (!uid) return
    timers.clearTimeout(timer)
    if (state.phase !== 'choice') set({ phase: 'syncing' })
    try {
      const r = await lock(() => pass(uid, decision))
      if (user !== uid) return
      fails = 0
      if (r === 'done') set({ phase: 'synced', choice: null, error: '', at: Date.now() })
      else if (r === 'again' || r === 'blocked') {
        set({ phase: state.choice ? 'choice' : 'pending', error: '' })
        if (r === 'blocked') waitToApply()
        else later(BLOCKED_RETRY)
      } else if (r === 'stop') set({ phase: 'pending' })
      return r
    } catch (e) {
      if (user !== uid) return
      const kind = e?.kind || 'server'
      set({ phase: state.choice ? 'choice' : kind === 'network' ? 'pending' : 'error', error: kind })
      if (kind === 'network' || kind === 'server') later(RETRY[Math.min(fails++, RETRY.length - 1)])
      return 'error'
    }
  }

  // Una pasada cada vez; si se pide otra mientras tanto, se encadena.
  function sync() {
    if (!user) return Promise.resolve()
    if (running) { again = true; return running }
    return start()
  }

  function start(decision) {
    running = (async () => {
      let r
      try {
        do {
          again = false
          r = await run(decision)
          decision = null
        } while (again && user && state.phase !== 'choice' && r !== 'error' && r !== 'blocked')
        return r
      } finally { running = null }
    })()
    return running
  }

  return {
    get state() { return state },
    setUser(uid) {
      if (uid === user) return
      user = uid
      fails = 0
      timers.clearTimeout(timer)
      set({ phase: uid ? 'syncing' : 'off', choice: null, error: '', at: 0 })
      if (!uid) return
      sync() // si aún termina una pasada de la cuenta anterior, esta va detrás
    },
    // Los datos locales cambiaron.
    changed() { if (user && state.phase !== 'choice') later(DEBOUNCE) },
    sync,
    // Sube ya lo pendiente (ocultar la pestaña, cerrar sesión). Con una pregunta abierta no hace nada.
    async flush() { if (state.phase !== 'choice') await sync() },
    // pick: 'local' | 'cloud'. wipeKeys: también borra las claves de IA (cambio de cuenta).
    async resolve(pick, { wipeKeys = false } = {}) {
      if (!state.choice) return 'stop'
      if (running) await running
      if (!state.choice) return 'done'
      return start({ pick, wipeKeys, version: state.choice.version })
    },
    dismiss() { if (state.choice) set({ choice: { ...state.choice, dismissed: true } }) },
    reopen() { if (state.choice) set({ choice: { ...state.choice, dismissed: false } }) },
    // ¿Hay algo aquí que la nube no tenga? lookToo: false = solo datos (avisar por un tema sin subir sería ruido).
    unsynced({ lookToo = true } = {}) {
      const meta = local.meta()
      let doc
      try { doc = local.read() } catch { return true }
      if (!meta || meta.owner !== user) return !isEmptyDoc(doc)
      const changed = changedSections(doc, meta)
      return (lookToo ? changed : dataOnly(changed)).length > 0
    },
  }
}

