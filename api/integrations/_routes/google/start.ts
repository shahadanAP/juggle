// GET /api/integrations/google/start → { url } (FR-14). Called with fetch and the Bearer header;
// the front end then sends the browser to `url` (Google's consent screen). A signed `state` plus an
// HttpOnly cookie tie the callback to the browser and the Juggle user that started it.
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireUser } from '../../_lib/auth.js';
import { consentUrl, createState, stateCookie } from '../../_lib/google.js';
import { allowMethods, handleError, sendJson } from '../../_lib/http.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!allowMethods(req, res, ['GET'])) return;
  res.setHeader('Cache-Control', 'no-store');
  try {
    const userId = await requireUser(req);
    const { state, nonce } = createState(userId);
    const url = consentUrl(state);
    res.setHeader('Set-Cookie', stateCookie(nonce));
    sendJson(res, 200, { url });
  } catch (err) {
    handleError(res, err);
  }
}
