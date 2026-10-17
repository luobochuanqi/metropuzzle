import { fileURLToPath, URL } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: {
    host: true,
    proxy: { '/api': 'http://localhost:8080', '/media': 'http://localhost:8080', '/uploads': 'http://localhost:8080' },
  },
  // 产物由 Go embed 进单二进制
  build: { outDir: '../server/internal/webui/dist', emptyOutDir: true, chunkSizeWarningLimit: 700 },
})
