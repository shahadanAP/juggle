import { existsSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { join } from 'node:path'
import { loadEnv, type Plugin, type ViteDevServer } from 'vite'

/**
 * Runs the api/ functions inside `npm run dev`, so the whole app (sign-in, syllabus reading, imports,
 * integrations) works on localhost without deploying. It only exists in the dev server: production
 * still runs on Vercel. `vercel dev` does the same job but can't install its builders on Windows
 * without symlink rights.
 *
 * It copies what Vercel adds to Node's request and response: req.query, req.cookies, a parsed
 * req.body (unless the file exports config.api.bodyParser = false), and res.status/json/send/redirect.
 * Server-only variables come from .env and .env.local, like Vercel's.
 */
export function apiDevServer(): Plugin {
  let root = process.cwd()
  return {
    name: 'juggle-api-dev',
    apply: 'serve',
    configResolved(config) {
      root = config.root
      for (const [key, value] of Object.entries(loadEnv(config.mode, config.root, ''))) {
        if (process.env[key] === undefined) process.env[key] = value
      }
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const pathname = (req.url ?? '/').split('?')[0] ?? '/'
        const file = entryFor(root, pathname)
        if (!file) return next()
        void run(server, file, req, res)
      })
    },
  }
}

/** The function file a path runs, following vercel.json's rewrite for /api/integrations/*. */
function entryFor(root: string, pathname: string): string | null {
  if (/^\/api\/integrations(\/|$)/.test(pathname)) return '/api/integrations/router.ts'
  const m = /^\/api\/ai\/([a-z]+)\/?$/.exec(pathname)
  if (m && existsSync(join(root, 'api', 'ai', `${m[1]}.ts`))) return `/api/ai/${m[1]}.ts`
  return null
}

type Mod = {
  default: (req: IncomingMessage, res: ServerResponse) => unknown
  config?: { api?: { bodyParser?: boolean } }
}

async function run(server: ViteDevServer, file: string, req: IncomingMessage, res: ServerResponse) {
  try {
    const mod = (await server.ssrLoadModule(file)) as Mod
    const url = new URL(req.url ?? '/', 'http://localhost')
    const query: Record<string, string | string[]> = {}
    for (const key of new Set(url.searchParams.keys())) {
      const all = url.searchParams.getAll(key)
      query[key] = all.length > 1 ? all : (all[0] ?? '')
    }
    const extra: Record<string, unknown> = { query, cookies: parseCookies(req.headers.cookie) }
    if (mod.config?.api?.bodyParser !== false) extra.body = await readBody(req)
    Object.assign(req, extra)
    addResponseHelpers(res)
    await mod.default(req, res)
  } catch (err) {
    if (err instanceof Error) server.ssrFixStacktrace(err)
    server.config.logger.error(`[api] ${req.method} ${req.url} failed: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`)
    if (!res.headersSent) {
      res.statusCode = 500
      res.setHeader('content-type', 'application/json; charset=utf-8')
      res.end(JSON.stringify({ error: 'Local API error (see the terminal).' }))
    } else res.end()
  }
}

async function readBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : (chunk as Buffer))
  if (chunks.length === 0) return undefined
  const raw = Buffer.concat(chunks)
  const type = String(req.headers['content-type'] ?? '').toLowerCase()
  if (type.includes('application/json')) {
    try {
      return JSON.parse(raw.toString('utf8'))
    } catch {
      return raw.toString('utf8')
    }
  }
  if (type.includes('application/x-www-form-urlencoded')) return Object.fromEntries(new URLSearchParams(raw.toString('utf8')))
  if (type.startsWith('text/')) return raw.toString('utf8')
  return raw
}

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {}
  for (const part of (header ?? '').split(';')) {
    const i = part.indexOf('=')
    if (i < 1) continue
    const value = part.slice(i + 1).trim()
    try {
      out[part.slice(0, i).trim()] = decodeURIComponent(value)
    } catch {
      out[part.slice(0, i).trim()] = value
    }
  }
  return out
}

function addResponseHelpers(res: ServerResponse) {
  const r = res as ServerResponse & Record<string, unknown>
  r.status = (code: number) => {
    res.statusCode = code
    return r
  }
  r.json = (body: unknown) => {
    if (!res.getHeader('content-type')) res.setHeader('content-type', 'application/json; charset=utf-8')
    res.end(JSON.stringify(body))
    return r
  }
  r.send = (body: unknown) => {
    if (body === undefined || body === null) res.end()
    else if (typeof body === 'string' || Buffer.isBuffer(body)) res.end(body)
    else if (typeof body === 'object') return (r.json as (b: unknown) => unknown)(body)
    else res.end(String(body))
    return r
  }
  r.redirect = (a: number | string, b?: string) => {
    const [code, location] = typeof a === 'number' ? [a, b ?? '/'] : [307, a]
    res.statusCode = code
    res.setHeader('location', location)
    res.end()
    return r
  }
}
