// Relleno de una barra de progreso (dentro de un carril con overflow-hidden). Cambia con scaleX: animar el ancho obligaría a recolocar.
export default function Fill({ pct, className = '', color }) {
  return <div className={`bar-fill ${className}`} style={{ transform: `scaleX(${Math.max(0, Math.min(100, pct)) / 100})`, ...(color ? { backgroundColor: color } : {}) }} />
}
