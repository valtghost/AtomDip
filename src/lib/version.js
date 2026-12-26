// ¿Se publicó otra versión mientras esta pestaña seguía abierta? Las partes que se descargan al usarlas llevan un nombre distinto en cada versión:
// si ya no existen en el servidor (ni en la caché), reintentar no sirve; recargar, sí. Se compara el index.html publicado con el script de esta página.
export const entryOf = (html) => /<script type="module"[^>]*\ssrc="([^"]+)"/.exec(html)?.[1] || ''

export async function isStale() {
  try {
    const mine = document.querySelector('script[type="module"][src]')?.getAttribute('src')
    // El parámetro evita la copia del service worker y la del navegador.
    const res = await fetch(`./index.html?v=${Date.now()}`, { cache: 'no-store' })
    const now = res.ok && entryOf(await res.text())
    return !!now && !!mine && now !== mine
  } catch { return false } // sin conexión
}
