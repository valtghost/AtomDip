import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// base './' => rutas relativas: funciona en GitHub Pages con cualquier nombre de repo
// (https://usuario.github.io/<repo>/) y también en la raíz de un dominio.
export default defineConfig({
  base: './',
  plugins: [react()],
  server: { host: true },
  preview: { host: true },
})
