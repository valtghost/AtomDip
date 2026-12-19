/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: { sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'] },
      colors: {
        ink: { 950: '#0b0d10', 900: '#111418', 800: '#181c21', 700: '#222830', 600: '#2d343d' },
      },
    },
  },
  plugins: [],
}
