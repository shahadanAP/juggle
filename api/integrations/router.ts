// ALL /api/integrations/* requests land here (vercel.json rewrites them to ?path=...).
// Vercel Hobby allows 12 functions per deploy, so the endpoints live in `_routes/` (the leading
// underscore keeps them from becoming functions) and this one function picks the right handler.
import type { VercelRequest, VercelResponse } from '@vercel/node';
// Only the tiny http helpers load up front (never the Stripe, Resend or MCP SDKs).
import { handleError, readRawBody, sendError } from './_lib/http.js';

type Handler = (req: VercelRequest, res: VercelResponse) => unknown;
type Load = () => Promise<{ default: Handler }>;

interface Route {
  /** Path segments; a segment starting with `:` captures that part into `req.query`. */
  parts: string[];
  load: Load;
  /** The handler reads the body stream itself (Stripe checks the signature on the raw bytes). */
  rawBody?: boolean;
}

const route = (path: string, load: Load, rawBody = false): Route => ({ parts: path.split('/'), load, rawBody });

// Fixed paths come before `:param` ones with the same prefix (calendar/token before calendar/:token).
// Handlers load lazily, so a cold start only pays for the endpoint it serves.
export const ROUTES: Route[] = [
  route('health', () => import('./_routes/health.js')),
  route('nightly', () => import('./_routes/nightly.js')),
  route('unsubscribe', () => import('./_routes/unsubscribe.js')),
  route('upgrade-intent', () => import('./_routes/upgrade-intent.js')),
  route('ics-import', () => import('./_routes/ics-import.js')),
  route('calendar/token', () => import('./_routes/calendar/token.js')),
  route('calendar/:token', () => import('./_routes/calendar/[token].js')),
  route('plan', () => import('./_routes/plan.js')),
  route('dev', () => import('./_routes/dev.js')),
  route('stripe/portal', () => import('./_routes/stripe/portal.js')),
  route('stripe/checkout', () => import('./_routes/stripe/checkout.js')),
  route('stripe/webhook', () => import('./_routes/stripe/webhook.js'), true),
  route('google/start', () => import('./_routes/google/start.js')),
  route('google/callback', () => import('./_routes/google/callback.js')),
  route('google/sync', () => import('./_routes/google/sync.js')),
  route('google/disconnect', () => import('./_routes/google/disconnect.js')),
  route('cohort/create', () => import('./_routes/cohort/create.js')),
  route('cohort/join', () => import('./_routes/cohort/join.js')),
  route('cohort/leave', () => import('./_routes/cohort/leave.js')),
  route('cohort/:id/stats', () => import('./_routes/cohort/[id]/stats.js')),
  route('buddy/share', () => import('./_routes/buddy/share.js')),
  route('buddy/:token', () => import('./_routes/buddy/[token].js')),
  route('mcp/token', () => import('./_routes/mcp/token.js')),
  route('mcp', () => import('./_routes/mcp/index.js')),
];

/** The path segments after /api/integrations/, from the rewrite's `path` query or the URL itself. */
export function pathSegments(req: Pick<VercelRequest, 'query' | 'url'>): string[] {
  const raw = req.query?.path;
  let path = Array.isArray(raw) ? raw.join('/') : (raw ?? '');
  if (!path && req.url) {
    const pathname = req.url.split('?')[0] ?? '';
    path = pathname.replace(/^\/api\/integrations\/?/, '');
  }
  return path
    .split('/')
    .filter(Boolean)
    .map((s) => {
      try {
        return decodeURIComponent(s);
      } catch {
        return s;
      }
    });
}

/** The matching route plus the values its `:param` segments captured, or null. */
export function matchRoute(segments: string[]): { route: Route; params: Record<string, string> } | null {
  for (const r of ROUTES) {
    if (r.parts.length !== segments.length) continue;
    const params: Record<string, string> = {};
    const ok = r.parts.every((part, i) => {
      if (part.startsWith(':')) {
        params[part.slice(1)] = segments[i]!;
        return true;
      }
      return part === segments[i];
    });
    if (ok) return { route: r, params };
  }
  return null;
}

/** JSON routes get `req.body` filled from the stream, since body parsing is off for the webhook. */
async function fillBody(req: VercelRequest): Promise<void> {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return;
  let current: unknown;
  try {
    current = (req as { body?: unknown }).body;
  } catch {
    current = undefined; // Vercel's lazy parser throws on bad JSON; the handler's own check answers 400.
  }
  if (current !== undefined && typeof current !== 'string' && !Buffer.isBuffer(current)) return;

  const text = (await readRawBody(req)).toString('utf8');
  let body: unknown = text;
  if (text && /json/i.test(String(req.headers?.['content-type'] ?? 'application/json'))) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text; // handlers turn unparsable bodies into a 400 with their own message
    }
  }
  Object.defineProperty(req, 'body', { value: text ? body : undefined, writable: true, configurable: true });
}

// Body parsing stays off so the Stripe webhook still sees Stripe's exact bytes.
export const config = { api: { bodyParser: false } };

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    const found = matchRoute(pathSegments(req));
    if (!found) return sendError(res, 404, 'Not found.');

    const query = { ...(req.query ?? {}) };
    delete query.path;
    Object.assign(query, found.params);
    req.query = query;

    // Load the handler while the body streams in; neither waits for the other.
    const [mod] = await Promise.all([found.route.load(), found.route.rawBody ? undefined : fillBody(req)]);
    return await mod.default(req, res);
  } catch (err) {
    handleError(res, err);
  }
}
