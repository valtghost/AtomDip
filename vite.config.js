import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { cleanProxyUrl } from './src/lib/dipas/providers/config.js'

// base './' => rutas relativas: funciona en GitHub Pages con cualquier nombre de repo
// (https://usuario.github.io/<repo>/) y también en la raíz de un dominio.
export default defineConfig(({ command, mode }) => {
  // El valor acaba en el código publicado: si no es una URL https (p. ej. una clave pegada por error),
  // la compilación se detiene, sin mostrar el valor.
  const raw = loadEnv(mode, process.cwd(), 'VITE_').VITE_DIPAS_PROXY_URL
  if (raw && !cleanProxyUrl(raw, { dev: command === 'serve' })) throw new Error('VITE_DIPAS_PROXY_URL no es una URL https válida (ejemplo: https://dipas-proxy.<cuenta>.workers.dev).')
  return {
    base: './',
    plugins: [react()],
    server: { host: true },
    preview: { host: true },
  }
})
