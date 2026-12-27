import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  base: './',
  server: {
    host: '127.0.0.1',
    proxy: { '/api': 'http://127.0.0.1:8313', '/chat': 'http://127.0.0.1:8313' },
  },
  build: {
    assetsInlineLimit: 150_000,
    modulePreload: false,
    cssCodeSplit: false,
  },
})
