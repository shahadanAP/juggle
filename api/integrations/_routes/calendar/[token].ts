// GET /api/integrations/calendar/:token: the user's plan as an .ics feed (FR-06).
// Public URL: the secret token is the only credential. Unknown, revoked or malformed → 404.
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { toICS } from '../../../../src/playbooks/index.js';
import type { ScheduleResult } from '../../../../src/types/index.js';
import { getUserState } from '../../_lib/db.js';
import { allowMethods, handleError, sendError } from '../../_lib/http.js';
import { verifyToken } from '../../_lib/tokens.js';

const EMPTY: ScheduleResult = { blocks: [], unplaced: [], options: [] };

function notFound(res: VercelResponse): void {
  res.setHeader('Cache-Control', 'no-store');
  sendError(res, 404, 'Calendar not found.');
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!allowMethods(req, res, ['GET', 'HEAD'])) return;
  try {
    const raw = req.query.token;
    const token = typeof raw === 'string' ? raw : null;
    const userId = await verifyToken(token, 'ics');
    if (!userId) return notFound(res);

    const state = await getUserState(userId);
    if (!state) return notFound(res);

    const body = toICS(state.schedule ?? EMPTY, state.input);
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    // Calendar apps and the CDN may reuse it for at most 60 s, so changes show within a minute.
    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=60');
    res.setHeader('Content-Disposition', 'inline; filename="juggle.ics"');
    res.setHeader('X-Robots-Tag', 'noindex');
    res.status(200).send(body);
  } catch (err) {
    res.setHeader('Cache-Control', 'no-store');
    handleError(res, err);
  }
}
