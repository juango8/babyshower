import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  base: '/babyshower/',
  plugins: [react()],
  build: {
    // Tres páginas: la invitación y los regalos (sin React, muy livianas) y el panel.
    rollupOptions: { input: ['index.html', 'regalos.html', 'manage.html'] },
  },
})
