import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { apiDevServer } from './vite.api-dev.ts'

/**
 * Anything named VITE_* is copied into the public browser bundle. Stop the build if a
 * server-only secret was given a VITE_ name by mistake (in .env or in Vercel's settings).
 */
function assertNoSecretsInBrowserEnv(mode: string) {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const secretName = /SECRET|SERVICE_ROLE|PRIVATE|PASSWORD|GEMINI|RESEND|STRIPE|CRON|REFRESH_TOKEN/i
  const problems: string[] = []
  for (const [name, value] of Object.entries(env)) {
    if (secretName.test(name)) problems.push(`${name} looks like a server-only secret`)
    if (/^(sb_secret_|sk_(live|test)_|rk_(live|test)_|whsec_|re_)/.test(value)) {
      problems.push(`${name} holds a secret key`)
    }
    if (isServiceRoleJwt(value)) problems.push(`${name} holds the Supabase service-role key`)
  }
  if (problems.length > 0) {
    throw new Error(
      `Refusing to build: these VITE_ variables would be exposed in the browser:\n- ${problems.join('\n- ')}\n` +
        'Rename them without the VITE_ prefix and read them only in api/ code.',
    )
  }
}

function isServiceRoleJwt(value: string): boolean {
  const parts = value.split('.')
  if (parts.length !== 3) return false
  try {
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as { role?: unknown }
    return payload.role === 'service_role'
  } catch {
    return false
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  assertNoSecretsInBrowserEnv(mode)
  return {
    build: { sourcemap: false },
    plugins: [
      react(),
      tailwindcss(),
      apiDevServer(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
        manifest: {
          name: 'Juggle',
          short_name: 'Juggle',
          description: 'Plan your semester around classes, shifts and internship applications.',
          theme_color: '#2746a6',
          background_color: '#f5f7fa',
          display: 'standalone',
          start_url: '/',
          icons: [
            { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
            { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
            { src: '/pwa-maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
      }),
    ],
  }
})
