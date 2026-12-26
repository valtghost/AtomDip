import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { appUrl, authError, mailError, readAuthLink } from './auth.js'
import { loadClient } from './client.js'
import { CLOUD } from './config.js'
import { emptyDoc } from './document.js'
import { createEngine } from './engine.js'
import { AUTH_KEY, createLocal, META_KEY } from './local.js'
import { createRemote } from './remote.js'
import { isValidCurrency } from '../fx.js'
import { mergeFood } from '../food.js'
import { mergeSleep } from '../../sleep/sleep.js'
import { importGoals } from '../goals.js'
import { importInvestments } from '../investments.js'
import { importDebts } from '../debts.js'
import { cleanName, importProfile } from '../profile.js'
import { createStartOver } from '../reset.js'
import { createYearActions } from '../yearActions.js'
import { createSocial } from '../social/remote.js'
import { clearMedia } from '../social/store.js'
import { normalizeUsername, signupHandle } from '../social/username.js'
import { tr } from '../i18n.js'

const FOCUS_EVERY = 10000 // al volver a la pestaña, como mucho una consulta cada 10 s
const link = CLOUD && typeof location !== 'undefined' ? readAuthLink(location.href) : null
const lock = (fn) => (navigator.locks ? navigator.locks.request(META_KEY, fn) : fn())

// Los datos de la app no se cambian con Dipas respondiendo ni con un formulario abierto (los modales de
// la propia sincronización llevan data-cloud).
const formOpen = () => !!document.querySelector('[data-overlay]:not([data-cloud] *):not([data-dipas-overlay])')

// Cuenta y sincronización. `data`: valores cuyo cambio indica que hay algo que subir.
// dipas: { busy, stop }. clearTimers: descarta las cuentas en curso.
export function useCloud({ data, dipas, clearTimers }) {
  // La sesión guardada se lee ya en el primer render: así el Perfil no enseña el formulario un instante a quien ya entró.
  const [user, setUser] = useState(() => (CLOUD ? createLocal().sessionUser() : null)) // { id, email }
  const [entering, setEntering] = useState(!!link && !link.error) // vuelve de un enlace del correo que aún no se leyó
  const [sync, setSync] = useState({ phase: 'off', choice: null, error: '', at: 0 })
  const [recovery, setRecovery] = useState(false)
  const [notice, setNotice] = useState(null) // { tone, text }
  const [backups, setBackups] = useState([])
  const live = useRef({})
  live.current = { dipas, clearTimers, user }
  const mine = useRef(false) // el cierre de sesión en curso lo pidió esta pestaña

  // Una sola vez. Sin variables de Supabase no se crea nada.
  const core = useMemo(() => {
    if (!CLOUD) return null
    const local = createLocal()
    let ready = null
    let engine = null
    const ensure = () => {
      ready ??= loadClient(CLOUD).then((client) => {
        engine = createEngine({ remote: createRemote(client), local, lock, canApply: () => !live.current.dipas.busy && !formOpen(), onState: setSync })
        core.engine = engine
        client.auth.onAuthStateChange((event, session) => setTimeout(() => onAuth(event, session), 0))
        return client
      }).catch((e) => { ready = null; throw e })
      return ready
    }
    let recovering = link?.type === 'recovery' && !link.error
    const enter = (u) => {
      if (live.current.user?.id !== u.id) setUser({ id: u.id, email: u.email || '' })
      if (recovering) setRecovery(true)
      else engine.setUser(u.id)
    }
    const onAuth = (event, session) => {
      setEntering(false)
      // Primer aviso: el SDK ya leyó el enlace. Se quitan de la dirección sus restos (errores, # vacío).
      if (event === 'INITIAL_SESSION' && link) history.replaceState(history.state, '', appUrl(location.href))
      if (event === 'SIGNED_OUT') {
        recovering = false
        setRecovery(false)
        engine.setUser(null)
        if (live.current.user && !mine.current) setNotice({ tone: 'warn', text: tr('La sesión se cerró. Tus datos siguen en este navegador, sin sincronizar.') })
        setUser(null)
        return
      }
      if (session?.user) {
        enter(session.user)
        if (event === 'TOKEN_REFRESHED' && engine.state.error === 'auth') engine.sync()
        return
      }
      // Sin conexión y con el acceso vencido, el SDK no entrega la sesión, pero sigue guardada.
      const saved = local.sessionUser()
      if (saved) return enter(saved)
      if (live.current.user) setNotice({ tone: 'warn', text: tr('Tu sesión venció. Inicia sesión de nuevo; tus datos siguen en este navegador.') })
      setUser(null)
    }
    return { local, ensure, engine: null, endRecovery: () => { recovering = false } }
  }, [])

  const refreshBackups = useCallback(() => {
    const owner = core && (live.current.user?.id || core.local.meta()?.owner)
    setBackups(owner ? core.local.backups(owner) : [])
  }, [core])
  useEffect(refreshBackups, [refreshBackups, user, sync.phase])

  // Arranque: sesión guardada o vuelta de un enlace. Si el SDK no se pudo descargar, al volver la conexión.
  useEffect(() => {
    if (!core) return
    const { local } = core
    const start = () => {
      const saved = local.sessionUser()
      if (!saved && !link) return
      if (saved) setUser((u) => u || saved)
      // Sin red, el SDK puede tardar en rendirse: mientras, se dice que está pendiente.
      setTimeout(() => setSync((s) => (s.phase === 'off' && local.sessionUser() ? { ...s, phase: 'pending', error: 'network' } : s)), 5000)
      return core.ensure().then(() => {
        if (!link) return
        if (link.error) setNotice({ tone: 'error', text: authError({ code: link.error, status: 400 }) })
        else if (link.type === 'signup') setNotice({ tone: 'ok', text: tr('Correo confirmado: ya iniciaste sesión.') })
      }).catch(() => { setEntering(false); setSync((s) => ({ ...s, phase: 'pending', error: 'network' })) })
    }
    start()
    let last = Date.now()
    const onBack = () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < FOCUS_EVERY) return
      last = Date.now()
      core.engine?.sync()
    }
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') { if (core.engine?.state.phase !== 'off' && core.engine?.unsynced()) core.engine.flush() }
      else onBack()
    }
    const onOnline = () => { if (core.engine) core.engine.sync(); else start() }
    // Otra pestaña respondió una pregunta, sincronizó o inició sesión.
    const onStorage = (e) => {
      if (e.key === AUTH_KEY && e.newValue && !core.engine) start()
      if (e.key === META_KEY && core.engine?.state.choice) core.engine.sync()
      refreshBackups()
    }
    window.addEventListener('focus', onBack)
    window.addEventListener('online', onOnline)
    window.addEventListener('storage', onStorage)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('focus', onBack)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('storage', onStorage)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [core, refreshBackups])

  useEffect(() => { core?.engine?.changed() }, data) // eslint-disable-line react-hooks/exhaustive-deps

  // -> { ok, error?, data? }
  const auth = useCallback(async (fn) => {
    try {
      const client = await core.ensure()
      const { data: out, error } = await fn(client.auth)
      return error ? { ok: false, code: error.code, error: authError(error) } : { ok: true, data: out }
    } catch (e) {
      return { ok: false, error: authError(e) }
    }
  }, [core])

  const signIn = useCallback((email, password) => auth((a) => a.signInWithPassword({ email, password })), [auth])
  // currency: moneda principal, obligatoria. Viaja en los datos del usuario porque el correo se puede confirmar en otro
  // navegador; se aplica al entrar por primera vez si no hay montos ni en la nube ni aquí (engine.js).
  // username: el @ con el que se creará su perfil público al entrar (takeUsername). Aquí no se comprueba si está libre: habría que dejar
  // que cualquiera sin sesión preguntara qué nombres existen.
  const signUp = useCallback(async (email, password, currency, name = '', username = '') => {
    if (!isValidCurrency(currency)) return { ok: false, error: tr('Elige tu moneda principal.') }
    const r = await auth((a) => a.signUp({ email, password, options: { emailRedirectTo: appUrl(location.href), data: { currency, ...(cleanName(name) ? { name: cleanName(name) } : {}), ...(username ? { username: normalizeUsername(username) } : {}) } } }))
    return r.ok ? { ok: true, confirm: !r.data.session } : r
  }, [auth])
  // Entrega, una sola vez por cuenta, el @username pedido al crearla. Se lee del servidor (la sesión guardada en otro dispositivo puede
  // ser vieja) y se quita ANTES de usarlo: si después se deja de ser visible, nada lo vuelve a publicar. -> { ok, name }
  const takeUsername = useCallback(async () => {
    const r = await auth((a) => a.getUser())
    const name = r.ok ? signupHandle(r.data.user) : ''
    if (!name) return { ok: r.ok, name: '' }
    const cleared = await auth((a) => a.updateUser({ data: { username: null } }))
    return cleared.ok ? { ok: true, name } : { ok: false, name: '' }
  }, [auth])
  // Piden un correo. La respuesta no dice si la cuenta existe (mailError).
  const mail = useCallback((fn) => auth(async (a) => { const { error } = await fn(a); const text = mailError(error); return { data: null, error: text ? error : null } }), [auth])
  const resend = useCallback((email) => mail((a) => a.resend({ type: 'signup', email, options: { emailRedirectTo: appUrl(location.href) } })), [mail])
  const resetPassword = useCallback((email) => mail((a) => a.resetPasswordForEmail(email, { redirectTo: appUrl(location.href) })), [mail])

  // Contraseña nueva tras el enlace de recuperación. Las demás sesiones de la cuenta se cierran.
  const setPassword = useCallback(async (password) => {
    const r = await auth((a) => a.updateUser({ password }))
    if (!r.ok) return r
    await auth((a) => a.signOut({ scope: 'others' }))
    core.endRecovery()
    setRecovery(false)
    setNotice({ tone: 'ok', text: tr('Contraseña cambiada.') })
    core.engine.setUser(live.current.user.id)
    return r
  }, [auth, core])

  // Cambiarla con la sesión iniciada: primero se comprueba la actual (una sesión olvidada abierta no basta para quedarse con la cuenta).
  const changePassword = useCallback(async (current, password) => {
    const known = await auth((a) => a.signInWithPassword({ email: live.current.user.email, password: current }))
    if (!known.ok) return known.code === 'invalid_credentials' ? { ok: false, error: tr('La contraseña actual no es correcta.') } : known
    const r = await auth((a) => a.updateUser({ password, current_password: current }))
    if (!r.ok) return r
    await auth((a) => a.signOut({ scope: 'others' }))
    setNotice({ tone: 'ok', text: tr('Contraseña cambiada. Se cerró la sesión en tus otros dispositivos.') })
    return r
  }, [auth])

  const quiet = useCallback(async () => {
    live.current.dipas.stop()
    for (let i = 0; i < 60 && live.current.dipas.busy; i++) await new Promise((r) => setTimeout(r, 50))
  }, [])

  const leave = useCallback(async () => {
    mine.current = true
    core.engine?.setUser(null)
    try { await auth((a) => a.signOut({ scope: 'local' })) } finally { mine.current = false }
    core.endRecovery()
    setRecovery(false)
    setUser(null)
  }, [auth, core])

  // Intenta subir lo pendiente antes de preguntar cómo cerrar. -> { unsynced }
  const prepareSignOut = useCallback(async () => {
    await core.engine?.flush()
    return { unsynced: core.engine ? core.engine.unsynced({ lookToo: false }) : true }
  }, [core])

  // wipe: quita los datos de este navegador. wipeKeys: también las claves de IA.
  const signOut = useCallback(async ({ wipe = false, wipeKeys = false } = {}) => {
    const owner = live.current.user?.id
    if (wipe) await quiet()
    await leave()
    if (!wipe) return { ok: true }
    try {
      await lock(() => {
        core.local.write(emptyDoc(), { wipeKeys })
        core.local.forget(owner)
      })
      await clearMedia() // el GIF y el banner de este navegador
      live.current.clearTimers()
      return { ok: true }
    } catch {
      return { ok: false, error: tr('La sesión se cerró, pero no se pudieron quitar los datos de este navegador.') }
    }
  }, [core, leave, quiet])

  // Borra el perfil público y la fila de la nube y cierra la sesión (si no, se volvería a ofrecer subirla).
  const deleteCloud = useCallback(async () => {
    try {
      const client = await core.ensure()
      const { id } = live.current.user
      core.engine.setUser(null)
      if (core.local.signupUsername() && !(await takeUsername()).ok) throw new Error('username') // que no se publique solo al volver
      await createSocial(client).wipe(id) // perfil público, sus imágenes y la lista de socios
      await lock(async () => {
        await createRemote(client).remove(id)
        core.local.setMeta(null)
      })
      await leave()
      setNotice({ tone: 'ok', text: tr('Tus datos se borraron de la nube. Los de este navegador siguen aquí.') })
      return { ok: true }
    } catch {
      if (live.current.user) core.engine?.setUser(live.current.user.id)
      return { ok: false, error: tr('No se pudieron borrar los datos de la nube. Revisa tu conexión y prueba de nuevo.') }
    }
  }, [core, leave, takeUsername])

  const resolve = useCallback(async (pick, opts) => {
    const foreign = core.engine.state.choice?.kind === 'foreign'
    await quiet()
    const r = await core.engine.resolve(pick, opts)
    if (foreign && r === 'done') live.current.clearTimers()
    refreshBackups()
    return r
  }, [core, quiet, refreshBackups])

  // Volver a una copia. Lo actual se guarda antes como otra copia; después se sincroniza como un cambio.
  const restoreBackup = useCallback(async (b) => {
    await quiet()
    try {
      await lock(() => {
        const now = core.local.read()
        core.local.addBackup(b.owner, 'restore', now)
        // Restaurar no reabre ni quita metas, ni quita inversiones, deudas, comidas, noches ni lo ganado en el perfil: se unen con lo de ahora.
        const { goals, investments, debts, profile, food, sleep } = b.doc
        core.local.write({ ...b.doc, ...(goals ? { goals: importGoals(now.goals, goals) } : {}), ...(investments ? { investments: importInvestments(now.investments, investments) } : {}), ...(debts ? { debts: importDebts(now.debts, debts) } : {}), ...(profile ? { profile: importProfile(now.profile, profile) } : {}), ...(food ? { food: mergeFood(now.food, food) } : {}), ...(sleep ? { sleep: mergeSleep(now.sleep, sleep) } : {}) })
      })
      live.current.clearTimers()
      refreshBackups()
      return { ok: true }
    } catch {
      refreshBackups()
      return { ok: false, error: tr('No se pudo restaurar: no hay espacio en este navegador. No se cambió nada.') }
    }
  }, [core, quiet, refreshBackups])
  // Resumen anual y borrado manual del año (yearActions.js), con o sin cuenta. Con sesión, borrar exige estar al día.
  const synced = useCallback(async () => { if (!live.current.user) return true; await core.engine?.sync(); return core.engine?.state.phase === 'synced' }, [core])
  const year = useMemo(() => createYearActions({ local: core?.local || createLocal(), lock, synced }), [core, synced])
  // «Empezar de 0» (reset.js). Con sesión exige estar al día y lo sube enseguida.
  const startOver = useCallback(async (opts) => {
    await quiet()
    const r = await createStartOver({ local: core?.local || createLocal(), lock, synced })(opts)
    refreshBackups()
    if (!r.ok) return r
    live.current.clearTimers()
    setNotice({ tone: 'ok', text: tr('Listo: empiezas de 0. Tu perfil y tus insignias siguen aquí.') })
    if (live.current.user) core.engine.sync()
    return r
  }, [core, quiet, refreshBackups, synced])
  const removeBackup = useCallback((id) => { core.local.removeBackup(id); refreshBackups() }, [core, refreshBackups])

  return {
    available: !!CLOUD,
    user, sync, recovery, notice, backups, entering,
    known: useMemo(() => !!core?.local.meta()?.owner, [core, user]), // eslint-disable-line react-hooks/exhaustive-deps -- en este navegador ya entró una cuenta
    askedUsername: () => core?.local.signupUsername() || '', takeUsername,
    clearNotice: useCallback(() => setNotice(null), []),
    signIn, signUp, resend, resetPassword, setPassword, changePassword,
    prepareSignOut, signOut, deleteCloud,
    syncNow: useCallback(() => core.engine?.sync(), [core]),
    resolve,
    dismissChoice: useCallback(() => core.engine.dismiss(), [core]),
    reopenChoice: useCallback(() => core.engine.reopen(), [core]),
    restoreBackup, removeBackup, year, startOver,
    client: core?.ensure, // para la parte social (lib/social)
  }
}
