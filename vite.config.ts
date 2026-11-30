import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin, type Rolldown } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { SCREEN_FILES } from './src/components/nav/screenFiles.ts'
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

/**
 * Every screen but Home loads on demand. A deep link (/week, /today…) would otherwise fetch the
 * screen's code only after the app's own code had run. This adds a few lines to index.html that ask
 * for the current screen's files straight away, in parallel with the app's.
 */
function screenPreloads(): Plugin {
  let base = '/'
  return {
    name: 'juggle-screen-preloads',
    apply: 'build',
    configResolved(config) {
      base = config.base
    },
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        const bundle = ctx.bundle
        if (!bundle) return
        const chunks = Object.values(bundle).filter((c): c is Rolldown.OutputChunk => c.type === 'chunk')
        const byName = new Map(chunks.map((c) => [c.fileName, c]))
        const closure = (start: Rolldown.OutputChunk[]) => {
          const seen = new Set<string>()
          const walk = (c: Rolldown.OutputChunk) => {
            if (seen.has(c.fileName)) return
            seen.add(c.fileName)
            for (const f of c.imports) {
              const next = byName.get(f)
              if (next) walk(next)
            }
          }
          start.forEach(walk)
          return seen
        }
        // Already in index.html as <script>/<link rel="modulepreload">.
        const eager = closure(chunks.filter((c) => c.isEntry))
        const files: string[] = []
        const map: Record<string, number[]> = {}
        for (const [segment, page] of Object.entries(SCREEN_FILES)) {
          const chunk = chunks.find((c) => c.isDynamicEntry && c.facadeModuleId?.replaceAll('\\', '/').endsWith(`/src/pages/${page}.tsx`))
          if (!chunk) throw new Error(`screenPreloads: no chunk for src/pages/${page}.tsx (SCREEN_FILES in src/components/nav/screenFiles.ts)`)
          map[segment] = [...closure([chunk])]
            .filter((f) => !eager.has(f))
            .map((f) => {
              const at = files.indexOf(f)
              return at === -1 ? files.push(f) - 1 : at
            })
        }
        const script =
          `(function(){var f=${JSON.stringify(files)},m=${JSON.stringify(map)},s=location.pathname.split('/')[1]||'';` +
          `if(!Object.prototype.hasOwnProperty.call(m,s))return;m[s].forEach(function(i){var l=document.createElement('link');` +
          `l.rel='modulepreload';l.crossOrigin='';l.href=${JSON.stringify(base)}+f[i];document.head.appendChild(l);});})();`
        // Right after <meta charset> (which must stay in the first 1024 bytes) and before any
        // stylesheet, since a script after a stylesheet waits for it to load.
        if (!CHARSET.test(html)) throw new Error('screenPreloads: <meta charset="UTF-8" /> not found in index.html')
        return html.replace(CHARSET, (m) => `${m}    <script>${script}</script>\n`)
      },
    },
    // With build.chunkImportMap, Vite puts the import map just before the first module <script>, which
    // is below the script above. The map has to be read before any module starts loading (the
    // modulepreloads that script adds included), so it moves up to sit right after <meta charset>.
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        // The same map is inlined into index.html; nothing fetches this copy.
        delete bundle['importmap.json']
        const page = bundle['index.html']
        if (page?.type !== 'asset') return
        const html = typeof page.source === 'string' ? page.source : new TextDecoder().decode(page.source)
        const importMap = /[ \t]*<script type="importmap">[\s\S]*?<\/script>\r?\n?/.exec(html)
        if (!importMap) throw new Error('screenPreloads: no <script type="importmap"> in index.html (build.chunkImportMap)')
        page.source = html.replace(importMap[0], '').replace(CHARSET, (m) => `${m}    ${importMap[0].trim()}\n`)
      },
    },
  }
}

const CHARSET = /<meta charset="UTF-8" \/>\r?\n/i

/** Libraries get chunks of their own, so a deploy that only changes Juggle's code keeps them cached. */
const vendor = (name: string, packages: string[], priority = 10) => ({
  name,
  test: (id: string) => packages.some((p) => id.replaceAll('\\', '/').includes(`/node_modules/${p}/`)),
  priority,
})

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  assertNoSecretsInBrowserEnv(mode)
  return {
    build: {
      sourcemap: false,
      // Chunks find each other through an import map in index.html instead of by file name, so a file's
      // name (its hash) changes only when its own code does. Without it, one changed line renamed the
      // entry and ~25 screens that import from it, and every returning student re-downloaded them all
      // (~290 KB) after each deploy. Import maps work in every browser Tailwind 4 and Vite 8 support.
      chunkImportMap: true,
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              vendor('vendor-react', ['react', 'react-dom', 'scheduler', 'react-router', 'react-router-dom', 'cookie', 'set-cookie-parser'], 30),
              vendor('vendor-motion', ['motion', 'motion-dom', 'motion-utils', 'framer-motion', 'lenis'], 20),
              vendor('vendor-supabase', ['@supabase', 'iceberg-js']),
              vendor('vendor-luxon', ['luxon']),
              // Only loaded for a voice call or a PDF; not precached (see workbox below).
              vendor('vendor-genai', ['@google/genai', 'p-retry', 'retry']),
              vendor('vendor-pdfjs', ['pdfjs-dist']),
            ],
          },
        },
      },
    },
    plugins: [
      react(),
      tailwindcss(),
      apiDevServer(),
      screenPreloads(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
        workbox: {
          // Voice calls (Gemini Live) and PDF reading are rarely used and need a connection anyway,
          // so installing the app doesn't download them. Once used, they are kept for offline use,
          // the PDF reader's worker included (it was never cached before).
          globIgnores: ['**/assets/vendor-genai-*.js', '**/assets/vendor-pdfjs-*.js'],
          runtimeCaching: [
            {
              urlPattern: ({ sameOrigin, url }) =>
                sameOrigin && /^\/assets\/(vendor-genai-|vendor-pdfjs-|pdf\.worker)[^/]*\.m?js$/.test(url.pathname),
              handler: 'CacheFirst',
              options: { cacheName: 'juggle-on-demand', expiration: { maxEntries: 12 } },
            },
          ],
        },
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
