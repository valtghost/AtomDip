import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { cleanProxyUrl } from './src/lib/dipas/providers/config.js'
import { readCloudConfig } from './src/lib/cloud/config.js'
import { cspPlugin } from './csp.js'

// dev/ (modo prueba del perfil) no se publica. import.meta.env.DEV ya lo quita, pero depende de NODE_ENV, que se puede cambiar por fuera:
// si aun así llegara a la compilación, se detiene.
const DEV_DIR = fileURLToPath(new URL('./dev/', import.meta.url)).replaceAll('\\', '/')
const devOnlyPlugin = () => ({
  name: 'atomdip-dev-only',
  apply: 'build',
  load(id) {
    if (id.replaceAll('\\', '/').startsWith(DEV_DIR)) this.error('dev/ es solo para desarrollo y no se puede publicar. Compila sin NODE_ENV=development.')
  },
})

// Escribe en sw.js qué archivos tiene esta versión y su huella (ver public/sw.js). Si cambia cualquier archivo publicado, cambia sw.js y los navegadores
// instalan la versión nueva entera.
const swPlugin = () => ({
  name: 'atomdip-sw',
  apply: 'build',
  writeBundle: { order: 'post', handler({ dir }, bundle) {
    const file = join(dir, 'sw.js')
    const code = readFileSync(file, 'utf8')
    const slot = /const BUILD = \{.*\}/
    const entry = Object.values(bundle).find((c) => c.isEntry)?.fileName
    if (!entry || !slot.test(code)) this.error('No se pudo escribir la lista de archivos en sw.js.')
    const assets = readdirSync(join(dir, 'assets')).sort()
    const hash = createHash('sha256')
    for (const f of readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name)).sort()) hash.update(readFileSync(f))
    writeFileSync(file, code.replace(slot, () => `const BUILD = ${JSON.stringify({ id: hash.digest('hex').slice(0, 12), entry, assets })}`))
  } },
})

// base './' => rutas relativas: funciona en GitHub Pages con cualquier nombre de repo
// (https://usuario.github.io/<repo>/) y también en la raíz de un dominio.
export default defineConfig(({ command, mode }) => {
  // El valor acaba en el código publicado: si no es una URL https (p. ej. una clave pegada por error),
  // la compilación se detiene, sin mostrar el valor.
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const raw = (env.VITE_DIPAS_PROXY_URL || '').trim()
  if (raw && !cleanProxyUrl(raw, { dev: command === 'serve' })) throw new Error('VITE_DIPAS_PROXY_URL no es una URL https válida (ejemplo: https://dipas-proxy.<cuenta>.workers.dev).')
  const prices = (env.VITE_PRICES_URL || '').trim()
  if (prices && !cleanProxyUrl(prices, { dev: command === 'serve' })) throw new Error('VITE_PRICES_URL no es una URL https válida: solo la dirección de tu servidor de precios, sin clave.')
  // Igual con Supabase: una clave secreta publicada daría acceso a los datos de todos.
  const cloud = readCloudConfig(env, { dev: command === 'serve' })
  if (cloud.error) throw new Error(cloud.error)
  return {
    base: './',
    plugins: [react(), devOnlyPlugin(), cspPlugin({ proxy: raw, supabase: cloud.config?.url, prices }), swPlugin()],
    server: { host: true },
    preview: { host: true },
  }
})
