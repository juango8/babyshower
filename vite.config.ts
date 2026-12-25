import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  base: '/babyshower/',
  plugins: [react()],
  build: {
    // Dos páginas: la invitación (sin React, muy liviana) y el panel.
    rollupOptions: { input: ['index.html', 'manage.html'] },
  },
})
