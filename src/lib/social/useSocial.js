import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { sameStats, statsForCard, trimStats } from './card.js'
import { bannerBlob, bytesOf, fileNameOf, gifBlob, isGif, MAX_FILE, photoToBlob } from './media.js'
import { chooseMedia } from './own.js'
import { createSocial, socialError } from './remote.js'
import { CLEARED, dropMedia, FLAG, readMedia, saveMedia } from './store.js'
import { makePhoto } from '../photo.js'
import { tr } from '../i18n.js'

const SAVE_AFTER = 4000
const flag = () => { try { return localStorage.getItem(FLAG) } catch { return null } }
const setFlag = (uid) => { try { if (uid) localStorage.setItem(FLAG, uid); else localStorage.removeItem(FLAG) } catch {} }

// Perfil público, socios, y el GIF y el banner propios. open: la pestaña Perfil está a la vista.
// status: 'none' (instalación sin nube) | 'guest' | 'loading' | 'setup' | 'error' | 'ready'. me: mi ficha, o null si no soy visible.
export function useSocial({ cloud, profile, stats, open }) {
  const uid = cloud.user?.id || ''
  const { today, streak } = stats.metrics
  const mine = useMemo(() => statsForCard({ level: profile.level, streak, badges: profile.view.badges, today }), [profile.level, streak, profile.view.badges, today])
  const photoAt = profile.profile.photo?.at || 0
  const [state, setState] = useState({ uid: '', status: 'loading', me: null, partners: [] })
  const [recs, setRecs] = useState({})
  const [mediaError, setMediaError] = useState('')
  const [tries, setTries] = useState(0)
  const current = state.uid === uid ? state : { uid, status: 'loading', me: null, partners: [] }
  const { me } = current
  const live = useRef({})
  live.current = { uid, me, status: current.status, recs, photo: profile.photo, photoAt }

  useEffect(() => {
    const read = () => { readMedia().then(setRecs) }
    read()
    window.addEventListener(CLEARED, read)
    return () => window.removeEventListener(CLEARED, read)
  }, [])

  // fn(api, uid) -> { ok, data } | { ok: false, error }. Si la cuenta cambia mientras tanto, el resultado se descarta.
  const run = useCallback(async (fn) => {
    const id = live.current.uid
    if (!id || !cloud.client) return { ok: false, error: tr('Inicia sesión para usar esta parte.') }
    try {
      const data = await fn(createSocial(await cloud.client()), id)
      return live.current.uid === id ? { ok: true, data } : { ok: false, error: '' }
    } catch (e) {
      if (e.kind === 'gone') { setFlag(''); setState((s) => (s.uid === id ? { ...s, me: null } : s)) }
      return { ok: false, kind: e.kind, error: e.kind ? socialError(e) : e.message || socialError(e) }
    }
  }, [cloud.client])
  const patch = useCallback((change) => setState((s) => (s.uid === live.current.uid ? { ...s, ...change } : s)), [])

  // El @username pedido al crear la cuenta: se intenta una vez por sesión, en cuanto los datos de aquí ya son los de la cuenta.
  // claim: null | { uid, busy } | { uid, name, error } (no se pudo: Username lo ofrece otra vez, sin bloquear nada)
  const [claimed, setClaim] = useState(null)
  const claim = claimed?.uid === uid ? claimed : null
  const asking = !!uid && !claim && !!cloud.askedUsername?.()
  const wanted = !!uid && (open || asking || flag() === uid)
  const load = useCallback(async () => {
    const id = live.current.uid
    const r = await run(async (api) => { const card = await api.mine(id); return { me: card, partners: live.current.open ? await api.partners() : [] } })
    if (live.current.uid !== id) return
    if (r.ok) setFlag(r.data.me ? id : flag() === id ? '' : flag())
    setState((s) => (r.ok ? { uid: id, status: 'ready', ...r.data } : { ...(s.uid === id ? s : { me: null, partners: [] }), uid: id, status: r.kind === 'setup' ? 'setup' : 'error' }))
  }, [run])
  live.current.open = open
  useEffect(() => { if (wanted) load() }, [wanted, uid, open, tries, load])
  useEffect(() => {
    const again = () => setTries((n) => n + 1)
    window.addEventListener('online', again)
    return () => window.removeEventListener('online', again)
  }, [])

  // Nivel, racha e insignias al día, solo cuando lo de aquí ya coincide con la cuenta.
  const synced = cloud.sync.phase === 'synced'
  useEffect(() => {
    if (!me || !synced || sameStats(me, me.partial ? trimStats(mine, me.partial) : mine)) return // partial: el SQL de la cuenta no admite las insignias nuevas
    const t = setTimeout(async () => { const r = await run((api, id) => api.saveStats(id, mine)); if (r.ok) patch({ me: r.data }) }, SAVE_AFTER)
    return () => clearTimeout(t)
  }, [me, mine, synced, tries, run, patch])

  // ---------- Avatar y banner ----------

  const keep = useCallback(async (rec) => { await saveMedia(rec); setRecs((r) => ({ ...r, [rec.id]: rec })) }, [])
  const busy = useRef(false)
  // Publica lo pendiente de este dispositivo.
  useEffect(() => {
    if (current.status !== 'ready' || busy.current) return
    const next = ['avatar', 'banner'].map((k) => recs[k]).find((r) => r?.pending && (!r.owner || r.owner === uid))
    if (!next) return
    if (!me) { keep({ ...next, pending: false }).catch(() => {}); return } // sin perfil público se queda aquí
    // La foto de un cambio reciente puede no haber llegado aún a este render.
    const blob = next.blob || (next.id === 'avatar' && live.current.photo ? photoToBlob(live.current.photo) : null)
    busy.current = true
    run(async (api, id) => { const name = blob ? await fileNameOf(blob) : ''; return { name, me: await api.setMedia(id, me, next.id, name, blob) } }).then(async (r) => {
      busy.current = false
      if (!r.ok) { if (r.error) setMediaError(tr('La imagen está guardada aquí, pero no se publicó: {error}', { error: r.error })); return }
      setMediaError('')
      if (live.current.recs[next.id]?.at === next.at) await keep({ ...next, file: r.data.name, pending: false }).catch(() => {})
      patch({ me: r.data.me })
    })
  }, [current.status, me, recs, uid, tries, run, keep, patch])

  // Lo que se cambió desde otro dispositivo se descarga una vez.
  const [avatar, banner] = ['avatar', 'banner'].map((kind) => chooseMedia({ kind, rec: recs[kind], me, uid, photoAt }))
  const asked = useRef(new Set())
  useEffect(() => { asked.current.clear() }, [uid, tries])
  useEffect(() => {
    if (current.status !== 'ready' || !me) return
    for (const [id, from] of [['avatar', avatar], ['banner', banner]]) {
      const file = me[id]
      if (from !== 'remote' || asked.current.has(id + file)) continue
      asked.current.add(id + file)
      run((api) => api.download(`${me.folder}/${file}`)).then((r) => {
        if (r.ok && live.current.me?.[id] === file && !live.current.recs[id]?.pending) keep({ id, blob: r.data, photoAt: live.current.photoAt, owner: uid, file, pending: false, at: Date.now() }).catch(() => {})
      })
    }
  }, [current.status, me, avatar, banner, uid, tries, run, keep])
  // Con los datos de otra cuenta ya en pantalla, las imágenes de la anterior no se guardan más.
  useEffect(() => {
    if (synced && uid) for (const r of Object.values(recs)) if (r.owner && r.owner !== uid) { dropMedia(r.id); setRecs(({ [r.id]: _r, ...rest }) => rest) }
  }, [synced, uid, recs])

  const record = (id, blob, at) => keep({ id, blob, photoAt: at, owner: live.current.uid, file: '', pending: !!live.current.uid && (live.current.status !== 'ready' || !!live.current.me), at: Date.now() })
  // Elegir un archivo. -> { ok, error?, heavy? }
  const { savePhoto } = profile
  const pick = async (kind, file) => {
    setMediaError('')
    try {
      if (!file?.size) throw new Error(tr('Ese archivo está vacío.'))
      const gif = isGif(new Uint8Array(await file.slice(0, 6).arrayBuffer()))
      if (gif && file.size > 5 * MAX_FILE) throw new Error(tr('Ese GIF pesa demasiado. Elige uno más ligero.'))
      const blob = gif ? gifBlob(await bytesOf(file), kind) : kind === 'banner' ? await bannerBlob(file) : null
      let at = 0
      if (kind === 'avatar') {
        const r = savePhoto(await makePhoto(blob || file, { checked: gif })) // de un GIF, su primer fotograma
        if (!r.ok) return r
        at = r.value.photo.at
        live.current.photo = r.value.photo.data
      }
      await record(kind, blob, at)
      return { ok: true, gif, size: blob?.size || 0 }
    } catch (e) { return { ok: false, error: e.message } }
  }
  const remove = async (kind) => {
    setMediaError('')
    try {
      if (kind === 'avatar') { const r = savePhoto(''); if (!r.ok) return r; live.current.photo = '' }
      await record(kind, null, 0)
      return { ok: true }
    } catch (e) { return { ok: false, error: e.message } }
  }

  // ---------- Perfil público y socios ----------

  const create = (name) => run(async (api, id) => {
    const card = await api.create(id, name, mine)
    setFlag(id)
    return card
  }).then(async (r) => {
    if (!r.ok) return r
    patch({ me: r.data })
    // Se publican la foto (o el GIF) y el banner que se ven ahora.
    try {
      if (live.current.photo) await keep({ id: 'avatar', at: Date.now(), ...(avatar === 'local' ? recs.avatar : { blob: null, photoAt }), owner: uid, file: '', pending: true })
      if (banner === 'local') await keep({ ...recs.banner, owner: uid, file: '', pending: true })
    } catch {}
    return r
  })
  const { takeUsername } = cloud
  live.current.create = create // tras las esperas de abajo vale la de ese momento, con las imágenes ya leídas
  useEffect(() => {
    if (!asking || !synced || current.status !== 'ready') return
    if (me) { setClaim({ uid }); takeUsername(); return } // ya tiene perfil público: el pedido se descarta
    setClaim({ uid, busy: true })
    ;(async () => {
      const { ok, name } = await takeUsername()
      if (!name || live.current.uid !== uid) return setClaim(ok ? { uid } : { uid, error: '' })
      const r = await live.current.create(name)
      if (r.ok) return setClaim({ uid })
      const mineNow = await run((api, id) => api.mine(id)) // quizá lo creó otra pestaña
      if (mineNow.ok && mineNow.data) { patch({ me: mineNow.data }); return setClaim({ uid }) }
      setClaim({ uid, name, error: r.kind === 'taken' || r.kind === 'reserved' ? tr('@{name} ya no está disponible. Tu cuenta está creada: elige otro.', { name }) : tr('No se pudo crear @{name}. {error} Prueba otra vez.', { name, error: r.error }) })
    })()
  }, [asking, synced, current.status, me, uid]) // eslint-disable-line react-hooks/exhaustive-deps
  const rename = async (name) => { const r = await run((api, id) => api.rename(id, name)); if (r.ok) patch({ me: r.data }); return r }
  const hide = async () => {
    // Un @username pedido y sin usar volvería a publicar el perfil: antes se descarta.
    if (cloud.askedUsername?.() && !(await cloud.takeUsername()).ok) return { ok: false, error: socialError({ kind: 'network' }) }
    const r = await run((api, id) => api.hide(id, me))
    if (r.ok) {
      setFlag('')
      for (const x of Object.values(recs)) await keep({ ...x, file: '', pending: false }).catch(() => {})
      patch({ me: null })
    }
    return r
  }
  const refresh = (api) => api.partners().then((partners) => patch({ partners }))
  const add = async (name) => {
    const r = await run(async (api) => { const out = await api.add(name); if (out === 'ok') await refresh(api); return out })
    if (!r.ok || r.data === 'ok') return r
    return { ok: false, error: { missing: tr('Ese perfil ya no existe.'), self: tr('Ese perfil es el tuyo.'), limit: tr('Llegaste al máximo de 100 socios. Elimina alguno para agregar otro.') }[r.data] || tr('No se pudo agregar.') }
  }
  const drop = (name) => run(async (api) => { await api.remove(name); await refresh(api) })

  return {
    status: !cloud.available ? 'none' : !uid ? 'guest' : current.status, me, claim, partners: current.partners,
    card: me && { ...me, avatar: me.avatar && `${me.folder}/${me.avatar}`, banner: me.banner && `${me.folder}/${me.banner}` },
    gif: avatar === 'local' ? recs.avatar.blob : null, banner: banner === 'local' ? recs.banner.blob : null,
    mediaError, pick, remove, reload: load, create, rename, hide, add, drop,
    available: useCallback((name) => run((api) => api.available(name)), [run]),
    find: useCallback((name) => run((api) => api.find(name)), [run]),
    download: useCallback((path) => run((api) => api.download(path)), [run]),
  }
}
