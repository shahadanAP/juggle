// GET /api/integrations/calendar/:token: the user's plan as an .ics feed (FR-06).
// Public URL: the secret token is the only credential. Unknown, revoked or malformed → 404.
// Calendar apps poll this for every subscriber, forever, so each poll reads as little as it can:
// only the plan's blocks and time zone, and only a timestamp when the app already holds the current
// version (ETag → 304 Not Modified, no body). Freshness is unchanged: 60 s on the CDN.
import { createHash } from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { toICS } from '../../../../src/playbooks/index.js';
import type { PlannerInput } from '../../../../src/types/index.js';
import { getPlanBlocks, getStateUpdatedAt } from '../../_lib/db.js';
import { allowMethods, handleError, sendError } from '../../_lib/http.js';
import { verifyToken } from '../../_lib/tokens.js';

// Calendar apps and the CDN may reuse it for at most 60 s, so changes show within a minute.
const CACHE = 'public, max-age=60, s-maxage=60';

function notFound(res: VercelResponse): void {
  res.setHeader('Cache-Control', 'no-store');
  sendError(res, 404, 'Calendar not found.');
}

/**
 * The feed's version: changes whenever the saved plan changes (`updated_at`) or a new deployment
 * could render the same plan differently.
 */
export function feedEtag(updatedAt: string): string {
  const build = process.env.VERCEL_DEPLOYMENT_ID ?? process.env.VERCEL_GIT_COMMIT_SHA ?? '';
  return `W/"${createHash('sha256').update(`${build}|${updatedAt}`).digest('base64url').slice(0, 27)}"`;
}

/** True when an If-None-Match header names this ETag (weak comparison, RFC 9110) or is "*". */
export function etagMatches(header: unknown, etag: string): boolean {
  if (typeof header !== 'string' || !header) return false;
  const bare = (t: string) => t.trim().replace(/^W\//, '');
  return header.split(',').some((t) => t.trim() === '*' || bare(t) === bare(etag));
}

function notModified(res: VercelResponse, etag: string): void {
  res.setHeader('ETag', etag);
  res.setHeader('Cache-Control', CACHE);
  res.status(304).end();
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!allowMethods(req, res, ['GET', 'HEAD'])) return;
  try {
    const raw = req.query.token;
    const token = typeof raw === 'string' ? raw : null;
    const userId = await verifyToken(token, 'ics');
    if (!userId) return notFound(res);

    // The app says which version it has: compare a timestamp before reading any of the plan.
    const known = req.headers?.['if-none-match'];
    if (known) {
      const updatedAt = await getStateUpdatedAt(userId);
      if (!updatedAt) return notFound(res);
      if (etagMatches(known, feedEtag(updatedAt))) return notModified(res, feedEtag(updatedAt));
    }

    const plan = await getPlanBlocks(userId);
    if (!plan) return notFound(res);
    const etag = feedEtag(plan.updatedAt);
    if (known && etagMatches(known, etag)) return notModified(res, etag);

    // toICS reads only the blocks and the time zone (a test checks it matches the full-state output).
    const input = { profile: { timezone: plan.timezone ?? undefined } } as unknown as PlannerInput;
    const body = toICS({ blocks: plan.blocks, unplaced: [], options: [] }, input);
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Cache-Control', CACHE);
    res.setHeader('ETag', etag);
    res.setHeader('Content-Disposition', 'inline; filename="juggle.ics"');
    res.setHeader('X-Robots-Tag', 'noindex');
    res.status(200).send(body);
  } catch (err) {
    res.setHeader('Cache-Control', 'no-store');
    handleError(res, err);
  }
}
