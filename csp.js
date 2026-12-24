// Política de seguridad de contenido (CSP). GitHub Pages no permite cabeceras propias, así que va en una
// etiqueta <meta> que se añade al compilar. Límite: `frame-ancestors` no funciona en <meta> (no evita que
// otra web muestre la app en un marco). En desarrollo no se aplica: Vite necesita scripts en línea.
import { createHash } from 'node:crypto'
import { PRICE_HOSTS } from './csp-hosts.js'

const AI = ['https://generativelanguage.googleapis.com', 'https://api.groq.com', 'https://api.anthropic.com']

// Solo se ejecutan los scripts publicados con la app y los de index.html, por su huella. El navegador
// normaliza los saltos de línea antes de calcularla.
export function buildCsp(html, { proxy = '', supabase = '', prices = '' } = {}) {
  const hashes = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${createHash('sha256').update(m[1].replace(/\r\n?/g, '\n')).digest('base64')}'`)
  const servers = [...new Set([...AI, ...PRICE_HOSTS, ...[proxy, supabase, prices].filter(Boolean).map((u) => new URL(u).origin)])]
  return [
    "default-src 'none'",
    `script-src 'self' ${hashes.join(' ')}`.trim(),
    "style-src 'self' 'unsafe-inline'", // colores y tamaños en línea de React y sugerencias de Google (iframe aislado)
    "img-src 'self' data: blob:", // blob: vista previa de la foto que se adjunta en Dipas
    'media-src blob:', // escuchar la nota de voz antes de enviarla
    "font-src 'self'",
    `connect-src 'self' ${servers.join(' ')}`,
    "worker-src 'self' blob:", // blob: el reloj de los temporizadores (lib/useTimers.js) crea su worker desde el propio código
    "manifest-src 'self'",
    "frame-src 'self'",
    "form-action 'none'",
    "base-uri 'none'",
  ].join('; ')
}

export const cspPlugin = (servers) => ({
  name: 'atomdip-csp',
  apply: 'build',
  transformIndexHtml: { order: 'post', handler: (html) => html.replace(/<meta charset="UTF-8" \/>/i, (m) => `${m}\n    <meta http-equiv="Content-Security-Policy" content="${buildCsp(html, servers)}" />`) },
})
