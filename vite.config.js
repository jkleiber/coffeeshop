import { fileURLToPath, URL } from 'node:url'

import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueDevTools from 'vite-plugin-vue-devtools'
import { readBrand } from './shared/brand.js'

const escapeHtml = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const brand = readBrand(loadEnv(mode, process.cwd(), 'VITE_'))
  return {
    plugins: [
      vue(),
      vueDevTools(),
      // Puts the brand in index.html's <title>, so link previews show it before the app loads
      { name: 'brand-title', transformIndexHtml: (html) => html.replaceAll('%BRAND_NAME%', escapeHtml(brand.name)) },
    ],
    server: {
      // /api functions run on Vercel in production; locally via `npm run dev:api`
      proxy: { '/api': 'http://127.0.0.1:3001' },
    },
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url))
      },
    },
  }
})
