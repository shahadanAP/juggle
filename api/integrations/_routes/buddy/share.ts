// POST /api/integrations/buddy/share { displayName } → { token, url } (FR-19).
// One active buddy link per student: making a new one turns the old one off.
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import { requireUser } from '../../_lib/auth.js';
import { allowMethods, handleError, parseBody, requireEnv, sendJson } from '../../_lib/http.js';
import { rotateToken } from '../../_lib/tokens.js';

// Printable text only (no control characters); the buddy page shows it as plain text.
const Body = z.object({
  displayName: z
    .string()
    .transform((s) => s.replace(/\s+/g, ' ').trim())
    .pipe(z.string().min(1).max(40).regex(/^[^\p{Cc}\p{Cf}<>]+$/u)),
});

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!allowMethods(req, res, ['POST'])) return;
  res.setHeader('Cache-Control', 'no-store');
  try {
    const userId = await requireUser(req);
    const { displayName } = parseBody(req.body, Body, 'Choose a name to show your buddy (up to 40 characters).');
    const appUrl = requireEnv('APP_URL').replace(/\/+$/, '');
    const token = await rotateToken(userId, 'buddy', displayName);
    sendJson(res, 200, { token, url: `${appUrl}/buddy/${token}`, displayName });
  } catch (err) {
    handleError(res, err);
  }
}
