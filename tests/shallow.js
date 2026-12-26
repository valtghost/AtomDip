// Pinta un componente sin navegador y deja usar sus controles: guarda el estado de sus hooks y devuelve el árbol de elementos tal cual lo pide.
// Los hijos no se ejecutan (cada uno se monta aparte con mount). Los efectos no corren: para lo que mide o enfoca hace falta un navegador.
import * as React from 'react'

const internals = React.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE
const kids = (n, out = []) => {
  if (Array.isArray(n)) n.forEach((x) => kids(x, out))
  else if (n && typeof n === 'object' && n.props) { out.push(n); for (const v of Object.values(n.props)) if (v && typeof v === 'object') kids(v, out) }
  return out
}

export function mount(element) {
  const cells = []
  let i = 0
  let props = element.props
  const cell = (make) => { const k = i++; if (!(k in cells)) cells[k] = make(); return cells[k] }
  const memo = (fn) => fn()
  const hooks = {
    useState: (init) => { const c = cell(() => ({ v: typeof init === 'function' ? init() : init })); return [c.v, (c.set ||= (x) => { c.v = typeof x === 'function' ? x(c.v) : x })] },
    useRef: (v) => cell(() => ({ current: v })),
    useMemo: memo, useCallback: (fn) => fn, useId: () => cell(() => ({ id: `:t${cells.length}:` })).id,
    useEffect() {}, useLayoutEffect() {}, useInsertionEffect() {}, useDebugValue() {},
    useContext: (c) => c._currentValue, useSyncExternalStore: (_s, get) => get(),
  }
  const tree = () => {
    const before = internals.H
    i = 0
    internals.H = hooks
    try { return element.type(props) } finally { internals.H = before }
  }
  const all = (pick) => kids(tree()).filter((e) => (typeof pick === 'function' ? pick(e) : (e.type?.name || e.type) === pick))
  const get = (pick) => { const [e] = all(pick); if (!e) throw new Error(`No está: ${pick}`); return e }
  return { all, get, has: (pick) => all(pick).length > 0, update: (p) => { props = { ...props, ...p } } }
}
