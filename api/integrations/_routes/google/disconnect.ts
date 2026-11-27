// POST /api/integrations/google/disconnect → { ok: true } (FR-14). Revokes Juggle's access at Google
// and deletes the stored refresh token. The "Juggle" calendar stays in the student's Google account
// (they can delete it there); Juggle can no longer read or change it.
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireUser } from '../../_lib/auth.js';
import { deleteGoogleToken, getGoogleToken } from '../../_lib/db.js';
import { revokeAtGoogle } from '../../_lib/google.js';
import { allowMethods, handleError, sendJson } from '../../_lib/http.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!allowMethods(req, res, ['POST'])) return;
  res.setHeader('Cache-Control', 'no-store');
  try {
    const userId = await requireUser(req);
    const row = await getGoogleToken(userId);
    if (row) {
      await revokeAtGoogle(row.refresh_token);
      await deleteGoogleToken(userId);
    }
    sendJson(res, 200, { ok: true });
  } catch (err) {
    handleError(res, err);
  }
}
