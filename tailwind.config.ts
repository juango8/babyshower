import type { Config } from 'tailwindcss'

// Solo para el panel. Los nombres vienen del panel de la boda; los colores son los de la invitación.
export default {
  content: ['./manage.html', './src/manage/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        rose: { blush: '#C9B49A', DEFAULT: '#6E7F63', dark: '#56664C' },
        // Lista de regalos: verdes y arenas de la página de regalos.
        sage: { light: '#DCE3D3', DEFAULT: '#5F7055', dark: '#4C5B43' },
        sand: { light: '#F4EDE1', DEFAULT: '#E9DFCF', dark: '#836A4E' },
        paper: '#FFFDF8',
        warm: { text: '#6B5444', muted: '#86705D', light: '#FBF6EC' },
      },
      fontFamily: {
        serif: ['Nunito', 'system-ui', 'sans-serif'],
        sans: ['Nunito', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
} satisfies Config
