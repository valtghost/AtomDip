import { useEffect, useState, useSyncExternalStore } from 'react'
import { CLEARED } from '../../lib/social/store.js'
import { stillOf } from '../../lib/social/media.js'

const query = '(prefers-reduced-motion: reduce)'
const subscribe = (fn) => { const m = window.matchMedia(query); m.addEventListener('change', fn); return () => m.removeEventListener('change', fn) }
const useReducedMotion = () => useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => true)

// Blob ya comprobado -> dirección blob: para <img>. Un GIF queda en su primer fotograma si se prefiere menos movimiento o con `still`.
export function useImage(blob, still = false) {
  const reduced = useReducedMotion()
  const [src, setSrc] = useState('')
  useEffect(() => {
    if (!blob) return
    let url = ''
    let on = true
    const show = (b) => { if (on && b) setSrc(url = URL.createObjectURL(b)) }
    if (blob.type === 'image/gif' && (reduced || still)) stillOf(blob).then(show, () => {})
    else show(blob)
    return () => { on = false; setSrc(''); if (url) URL.revokeObjectURL(url) }
  }, [blob, reduced, still])
  return blob ? src : ''
}

const cache = new Map() // ruta -> promesa de un Blob o null; solo en memoria
globalThis.window?.addEventListener(CLEARED, () => cache.clear())
// Imagen de otra persona. download: social.download, que solo admite rutas de nuestro bucket y comprueba los bytes.
export function useRemote(path, download) {
  const [got, setGot] = useState({ path: '', blob: null })
  useEffect(() => {
    if (!path) return
    let on = true
    if (!cache.has(path)) {
      if (cache.size >= 40) cache.delete(cache.keys().next().value)
      cache.set(path, download(path).then((r) => { if (!r.ok) cache.delete(path); return r.ok ? r.data : null }))
    }
    cache.get(path).then((blob) => { if (on) setGot({ path, blob }) })
    return () => { on = false }
  }, [path, download])
  return got.path === path ? got.blob : null
}
