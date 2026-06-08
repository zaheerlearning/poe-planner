import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Relative base so the static build works at any deploy sub-path.
// https://vite.dev/config/
export default defineConfig({
  base: './',
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
  },
})
