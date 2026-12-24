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
    plugins: [react(), devOnlyPlugin(), cspPlugin({ proxy: raw, supabase: cloud.config?.url, prices })],
    server: { host: true },
    preview: { host: true },
  }
})
