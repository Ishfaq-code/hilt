import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, loadEnv } from 'vite'
import { appLinks } from './appLinks.ts'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), ['VITE_', 'HILT_'])
  if (mode === 'mobile' || mode === 'mobile-local') {
    const webOrigin = URL.parse(env.VITE_HILT_WEB_ORIGIN)
    const apiOrigin = URL.parse(env.VITE_HILT_API_ORIGIN)
    if (
      webOrigin?.protocol !== 'https:' ||
      !apiOrigin ||
      (apiOrigin.protocol !== 'https:' &&
        !(mode === 'mobile-local' && apiOrigin.protocol === 'http:'))
    ) {
      throw new Error(
        'Set HTTPS origins in .env.mobile.local using .env.mobile.example.',
      )
    }
  }

  return {
    plugins: [react(), tailwindcss(), appLinks(env)],
    server: {
      host: '0.0.0.0',
      proxy: {
        '/api': process.env.HILT_DEV_API || 'http://backend:3000',
      },
    },
  }
})
