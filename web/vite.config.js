import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Dev: proxy /api và /hubs (SignalR, WebSocket) sang backend .NET chạy ở cổng 5088 (launchSettings profile http)
const API = process.env.VITE_API_URL || 'http://localhost:5088'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      '/api': { target: API, changeOrigin: true },
      '/hubs': { target: API, changeOrigin: true, ws: true },
    },
  },
})
