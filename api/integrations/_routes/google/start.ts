// GET /api/integrations/google/start → { url } (FR-14). Called with fetch and the Bearer header;
// the front end then sends the browser to `url` (Google's consent screen). A signed `state` plus an
// HttpOnly cookie tie the callback to the browser and the Juggle user that started it.
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireUser } from '../../_lib/auth.js';
import { consentUrl, createState, stateCookie } from '../../_lib/google.js';
import { HttpError, allowMethods, handleError, sendJson } from '../../_lib/http.js';

/** Shown when the Google OAuth client isn't set up on this deployment (no retry will help). */
export const GOOGLE_OFF = "Google Calendar sync isn't switched on for Juggle yet. Use the calendar feed link above instead.";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!allowMethods(req, res, ['GET'])) return;
  res.setHeader('Cache-Control', 'no-store');
  try {
    const userId = await requireUser(req);
    if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) throw new HttpError(503, GOOGLE_OFF);
    const { state, nonce } = createState(userId);
    const url = consentUrl(state);
    res.setHeader('Set-Cookie', stateCookie(nonce));
    sendJson(res, 200, { url });
  } catch (err) {
    handleError(res, err);
  }
}
