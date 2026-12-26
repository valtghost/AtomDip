// Service worker de AtomDip: cachea la app shell para uso offline.
// Rutas relativas al scope, así funciona en cualquier subruta (GitHub Pages).
const VERSION = 'atomdip-v5'
const SHELL = ['./', './index.html', './manifest.webmanifest', './manifest.en.webmanifest', './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png']

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION).then(async (cache) => {
      await cache.addAll(SHELL)
      // Precachea también los assets con hash referenciados por index.html.
      try {
        const html = await (await fetch('./index.html', { cache: 'no-cache' })).text()
        const assets = [...html.matchAll(/(?:src|href)="(\.\/assets\/[^"]+)"/g)].map((m) => m[1])
        await cache.addAll(assets)
        // Los diccionarios de idioma (en-<hash>.json) los nombra el JS, no el HTML: así cambiar de idioma funciona sin conexión.
        const code = await Promise.all(assets.filter((a) => a.endsWith('.js')).map((a) => cache.match(a).then((r) => r.text())))
        await cache.addAll([...new Set(code.join('\n').match(/\b[a-z]{2}-[\w-]{8}\.json\b/g))].map((n) => `./assets/${n}`))
        // Lo que se carga al usarlo (el creador de temas y las pantallas de Sueño): lo nombra el JS como import("./Nombre-<hash>.js").
        await cache.addAll([...new Set(code.join('\n').match(/\b(?:ThemeStudio|SleepView|SleepWeek|Bedside|RegionPicker)-[\w-]{8}\.js\b/g))].map((n) => `./assets/${n}`))
      } catch {}
    })
  )
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  )
})

// Al tocar la notificación de una alarma: la app que ya está abierta, o una nueva.
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((all) => (all[0] ? all[0].focus() : self.clients.openWindow('./'))))
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return

  // Navegación: red primero (para recibir versiones nuevas), caché si no hay conexión.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone()
          caches.open(VERSION).then((c) => c.put('./index.html', copy))
          return res
        })
        .catch(() => caches.match('./index.html').then((r) => r || caches.match('./')))
    )
    return
  }

  // Resto (JS/CSS con hash, iconos): caché primero, y se guarda lo nuevo.
  event.respondWith(
    caches.match(req).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone()
            caches.open(VERSION).then((c) => c.put(req, copy))
          }
          return res
        })
    )
  )
})
