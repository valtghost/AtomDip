import { useEffect, useState } from 'react'

// El valor, cuando lleva `ms` sin cambiar: el campo responde al momento y la lista se filtra después. Vaciarlo no espera.
export function useDebounced(value, ms = 160) {
  const [late, setLate] = useState(value)
  useEffect(() => {
    if (value === late) return
    const t = setTimeout(() => setLate(value), value === '' ? 0 : ms)
    return () => clearTimeout(t)
  }, [value, late, ms])
  return value === '' ? '' : late
}
