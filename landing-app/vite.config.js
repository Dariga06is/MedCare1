import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  base: '/welcome/',
  server: { port: 5174, proxy: { '/api': 'http://localhost:3000' } },
})
