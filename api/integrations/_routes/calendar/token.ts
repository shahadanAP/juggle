// POST /api/integrations/calendar/token: create (or regenerate) the caller's secret .ics feed token.
// Regenerating revokes the old token, so any old calendar subscription stops working.
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireUser } from '../../_lib/auth.js';
import { allowMethods, handleError, sendJson } from '../../_lib/http.js';
import { rotateToken } from '../../_lib/tokens.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!allowMethods(req, res, ['POST'])) return;
  res.setHeader('Cache-Control', 'no-store');
  try {
    const userId = await requireUser(req);
    const token = await rotateToken(userId, 'ics');
    sendJson(res, 200, { token, path: `/api/integrations/calendar/${token}` });
  } catch (err) {
    handleError(res, err);
  }
}
