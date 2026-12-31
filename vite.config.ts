import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Keep every font a real file: the CSP in vercel.json does not allow data: URLs.
  build: { assetsInlineLimit: 0 },
})
