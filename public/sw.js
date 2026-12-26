// Service worker de AtomDip: guarda la versión entera para usarla sin conexión.
// Rutas relativas al scope, así funciona en cualquier subruta (GitHub Pages).
//
// UNA VERSIÓN, UNA CACHÉ. swPlugin (vite.config.js) escribe aquí, al compilar, la lista de archivos y una huella: con cada publicación cambia este
// archivo, el navegador lo instala y la caché nueva se llena de una vez, o no se instala nada. No se guarda nada por el camino, así que la app sin
// conexión nunca es mitad de una versión y mitad de otra. Los nombres de assets/ llevan su propia huella: el mismo nombre es el mismo contenido.
const BUILD = { id: 'dev', entry: '', assets: [] }
const PREFIX = 'atomdip-'
const CACHE = PREFIX + BUILD.id
const KEEP = 2 // versiones anteriores que se guardan: una pestaña abierta desde antes aún puede pedir sus partes, que en el servidor ya no están
const SHELL = ['./', './index.html', './manifest.webmanifest', './manifest.en.webmanifest', './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png']

async function install() {
  try {
    const cache = await caches.open(CACHE)
    await Promise.all(SHELL.map(async (url) => {
      const res = await fetch(url, { cache: 'no-cache' })
      if (!res.ok) throw new Error(url)
      // El servidor puede tardar en repartir la publicación: con el index.html de otra versión no se instala, y se vuelve a intentar más tarde.
      if (url === './' || url === './index.html') { if (!(await res.clone().text()).includes(BUILD.entry)) throw new Error('version') }
      await cache.put(url, res)
    }))
    // De dos en dos: pidiéndolo todo a la vez, lo que la página necesitaba en ese momento (el bloc abierto, la tarjeta del día) esperaba segundos en la cola.
    const left = [...BUILD.assets]
    const next = async () => {
      for (let name = left.shift(); name; name = left.shift()) {
        const url = `./assets/${name}`
        const res = (await caches.match(url, { ignoreVary: true })) || (await fetch(url)) // lo que no cambió desde la versión anterior no se vuelve a descargar
        if (!res.ok) throw new Error(url)
        await cache.put(url, res)
      }
    }
    await Promise.all([next(), next()])
  } catch (e) {
    await caches.delete(CACHE)
    throw e
  }
  await self.skipWaiting()
}

// Solo las cachés de esta app: en el mismo dominio puede haber otras. caches.keys() las da de la más antigua a la más nueva.
async function activate() {
  const old = (await caches.keys()).filter((k) => k.startsWith(PREFIX) && k !== CACHE)
  await Promise.all(old.slice(0, Math.max(0, old.length - KEEP)).map((k) => caches.delete(k)))
  await self.clients.claim()
}

self.addEventListener('install', (event) => event.waitUntil(install()))
self.addEventListener('activate', (event) => event.waitUntil(activate()))

// Al tocar la notificación de una alarma: la app que ya está abierta, o una nueva.
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((all) => (all[0] ? all[0].focus() : self.clients.openWindow('./'))))
})

// ignoreVary: hay servidores que responden «Vary: Origin», y el script de la página se pide con Origin y aquí se guardó sin él. Son los mismos bytes.
const same = { ignoreVary: true }
const saved = async (req) => (await (await caches.open(CACHE)).match(req, same)) || caches.match(req, same)

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return
  // Navegación: red primero (para recibir versiones nuevas), caché si no hay conexión. Lo demás: caché primero.
  if (req.mode === 'navigate') event.respondWith(fetch(req).catch(async () => (await saved('./index.html')) || Response.error()))
  else event.respondWith(saved(req).then((hit) => hit || fetch(req)))
})
