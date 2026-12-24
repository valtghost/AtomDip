// Fotogramas de `from` a `to` ({ left, width }), relativos a `to`. En la dirección del movimiento, el borde delantero va por delante.
export function slideFrames(from, to) {
  const at = (left, width) => `translate3d(${(left - to.left).toFixed(2)}px, 0, 0) scaleX(${(width / to.width).toFixed(4)})`
  const reach = 0.85 // cuánto ha avanzado el borde delantero cuando el trasero lleva poco más de un tercio
  const mix = (a, b, k) => a + (b - a) * k
  const [l0, r0, l1, r1] = [from.left, from.left + from.width, to.left, to.left + to.width]
  const right = l1 >= l0
  const left = mix(l0, l1, right ? 0.35 : reach)
  const end = mix(r0, r1, right ? reach : 0.35)
  return [{ transform: at(l0, from.width) }, { transform: at(left, end - left), offset: 0.4 }, { transform: at(l1, to.width) }]
}
