// Los tonos viven en src/index.css (:root = claro, .dark = oscuro, [data-theme] = tema); aquí solo se les da nombre.
const v = (name) => `rgb(var(--${name}) / <alpha-value>)`

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  // Las variables internas de Tailwind (sombras, anillos, transform…) van solo en lo que las usa y no en cada elemento: al recalcular la página, un cuarto menos de trabajo.
  experimental: { optimizeUniversalDefaults: true },
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: { sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'] },
      colors: {
        // Fondo, superficie, relieve y bordes del tema oscuro (se usan con dark:)
        ink: { 950: v('ink-950'), 900: v('ink-900'), 800: v('ink-800'), 700: v('ink-700'), 600: v('ink-600') },
        frost: v('frost'),
        // Fondo, relieve y bordes del modo claro, y texto (600-900: los de Tailwind, salvo en un tema propio).
        slate: Object.fromEntries([50, 100, 200, 300, 400, 500, 600, 700, 800, 900].map((n) => [n, v(`slate-${n}`)])),
        // Por significado: cambian solos con el tema (sin dark:). `on-*` es el texto sobre ese color.
        accent: v('accent'), 'accent-hover': v('accent-hover'), 'on-accent': v('on-accent'),
        ok: v('ok'), 'on-ok': v('on-ok'),
        danger: v('danger'), 'danger-text': v('danger-text'), 'danger-hover': v('danger-hover'), 'on-danger': v('on-danger'),
        warn: v('warn'),
        info: v('info'),
        dipas: v('dipas'), 'dipas-text': v('dipas-text'),
      },
      // Como texto y como borde, el acento usa su variante: legible en pequeño (-text) y más suave sin neón (--edge).
      textColor: { accent: v('accent-text'), ok: v('ok-text'), danger: v('danger-text') },
      borderColor: { accent: 'rgb(var(--accent) / calc(<alpha-value> * var(--edge)))', danger: v('danger-text'), slate: { 200: v('line') }, ink: { 700: v('line') } },
      backgroundColor: { white: v('paper') }, ringOffsetColor: { white: v('paper') },
      // Solo lo que se compone sin repintar: `transition` y `transition-transform` no arrastran colores, sombras ni filtros.
      transitionProperty: { DEFAULT: 'transform, opacity', all: 'transform, opacity', transform: 'transform' },
      transitionDuration: { DEFAULT: '200ms' }, transitionTimingFunction: { DEFAULT: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      boxShadow: { glow: 'var(--glow)', 'glow-strong': 'var(--glow-strong)', 'glow-danger': 'var(--glow-danger)' },
    },
  },
  plugins: [],
}
