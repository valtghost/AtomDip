import { useEffect, useState, useSyncExternalStore } from 'react'
import { CLEARED } from '../../lib/social/store.js'
import { stillOf } from '../../lib/social/media.js'

const query = '(prefers-reduced-motion: reduce)'
const subscribe = (fn) => { const m = window.matchMedia(query); m.addEventListener('change', fn); return () => m.removeEventListener('change', fn) }
const useReducedMotion = () => useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => true)

function useUrl(blob) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    if (!blob) return
    const u = URL.createObjectURL(blob)
    setUrl(u)
    return () => { setUrl(''); URL.revokeObjectURL(u) }
  }, [blob])
  return blob ? url : ''
}

// Primer fotograma de cada GIF, calculado una vez mientras el GIF siga en memoria. null: no se pudo.
const stills = new WeakMap()
const stillFor = (blob) => { if (!stills.has(blob)) stills.set(blob, stillOf(blob).catch(() => null)); return stills.get(blob) }

// Blob ya comprobado -> dirección blob: para <img>. Un GIF no se puede pausar: con `still` (fuera de vista, tapado o en una lista) o si se prefiere
// menos movimiento, se muestra su primer fotograma. Tener la dirección lista no lo decodifica: eso solo pasa con lo que está en un <img>.
export function useImage(blob, still = false) {
  const reduced = useReducedMotion()
  const gif = blob?.type === 'image/gif'
  const [first, setFirst] = useState({ of: null, blob: null })
  useEffect(() => {
    if (!gif) return
    let on = true
    stillFor(blob).then((b) => { if (on) setFirst({ of: blob, blob: b }) })
    return () => { on = false }
  }, [blob, gif])
  const full = useUrl(blob)
  const frame = useUrl(gif && first.of === blob ? first.blob : null)
  return gif && (reduced || still) ? frame : full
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
