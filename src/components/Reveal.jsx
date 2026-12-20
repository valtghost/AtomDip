import { useEffect, useState } from 'react'

// ---------- skeleton / reveal ----------
// Estado de carga tipo esqueleto: bloques grises (<Skeleton>) con un brillo que los recorre. Cuando
// llegan los datos (`loading` pasa a false), ese mismo brillo barre de izquierda a derecha y va
// descubriendo el contenido real (clip-path) mientras recorta el esqueleto por detrás: no hay salto
// brusco entre uno y otro. Esqueleto y contenido se apilan en la misma celda de grid, así que el alto
// es el del mayor de los dos: dale al esqueleto las medidas del contenido para que nada salte.
// Tiempos en index.css: --skeleton-shimmer y --reveal-dur. Con prefers-reduced-motion no hay brillo
// y el contenido aparece al instante.
//
// NO se usa todavía en la app: los datos de AtomDip son locales y síncronos (no hay carga real), y
// simular una carga solo retrasaría ver el disponible. Queda listo para cuando haya algo asíncrono
// (p. ej. una sincronización o importar un respaldo grande). Ejemplo:
//
//   <Reveal loading={!data} skeleton={<div className="card space-y-3 p-5">
//     <Skeleton className="h-4 w-32" /><Skeleton className="h-9 w-48" /><Skeleton className="h-4 w-full" />
//   </div>}>
//     <ResumenReal data={data} />
//   </Reveal>

export function Skeleton({ className = '' }) {
  return <span aria-hidden="true" className={`skeleton block ${className}`} />
}

export default function Reveal({ loading, skeleton, children, className = '' }) {
  const [phase, setPhase] = useState(loading ? 'loading' : 'shown') // loading → revealing → shown

  // Estado derivado: cuando llegan los datos empieza el barrido; si vuelve a cargar, esqueleto.
  if (loading && phase !== 'loading') setPhase('loading')
  if (!loading && phase === 'loading') setPhase('revealing')

  // Respaldo por si no llega animationend (pestaña oculta, reduced-motion con 0.01ms…).
  useEffect(() => {
    if (phase !== 'revealing') return
    const t = setTimeout(() => setPhase('shown'), 1500)
    return () => clearTimeout(t)
  }, [phase])

  const onEnd = (e) => { if (e.target === e.currentTarget && phase === 'revealing') setPhase('shown') }

  return (
    <div className={`reveal ${className}`} data-phase={phase} aria-busy={phase === 'loading' || undefined}>
      {phase !== 'loading' && <div className="reveal-content" onAnimationEnd={onEnd}>{children}</div>}
      {phase !== 'shown' && <div className="reveal-skeleton" aria-hidden="true">{skeleton}</div>}
      {phase === 'revealing' && <div className="reveal-shine" aria-hidden="true" />}
    </div>
  )
}
