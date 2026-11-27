// GET /api/integrations/buddy/:token → BuddyView (FR-19). Public: the secret token is the credential.
//   Only the display name, the week and a completion % ever leave; no courses, shifts or ids.
// DELETE /api/integrations/buddy/:token → 204. The owner (signed in) turns the link off.
// Unknown, revoked or malformed tokens → 404.
import type { VercelRequest, VercelResponse } from '@vercel/node';
import type { BuddyView } from '../../../../src/types/index.js';
import { requireUser } from '../../_lib/auth.js';
import { getUserState } from '../../_lib/db.js';
import { allowMethods, handleError, HttpError, sendJson } from '../../_lib/http.js';
import { buddyWeek } from '../../_lib/progress.js';
import { lookupToken, revokeOwnToken } from '../../_lib/tokens.js';

const NOT_FOUND = 'This buddy link is not active.';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!allowMethods(req, res, ['GET', 'DELETE'])) return;
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex');
  res.setHeader('Referrer-Policy', 'no-referrer');
  try {
    const token = typeof req.query.token === 'string' ? req.query.token : null;

    if (req.method === 'DELETE') {
      const userId = await requireUser(req);
      if (!(await revokeOwnToken(userId, token, 'buddy'))) throw new HttpError(404, NOT_FOUND);
      res.status(204).end();
      return;
    }

    const found = await lookupToken(token, 'buddy');
    if (!found) throw new HttpError(404, NOT_FOUND);
    const state = await getUserState(found.userId);
    if (!state?.input) throw new HttpError(404, NOT_FOUND);

    const { weekStart, completionPct } = buddyWeek(state, Date.now());
    const view: BuddyView = { displayName: found.displayName || 'Your buddy', weekStart, completionPct };
    sendJson(res, 200, view);
  } catch (err) {
    handleError(res, err);
  }
}
