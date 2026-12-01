// POST /api/ai/roster: read the signed-in student's own shifts from a roster photo (FR-04).
// The image is only sent to Gemini; it is never stored or logged. The student confirms every row.
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireUser } from './_lib/auth.js';
import { charge } from './_lib/credits.js';
import { TimeoutError, withTimeout } from './_lib/gemini.js';
import { allowPost, handleError, logError, parseBody, sendError, sendJson } from './_lib/http.js';
import { MESSAGES } from './_lib/messages.js';
import { userCallAllowed } from './_lib/rateLimit.js';
import { readRoster } from './_lib/roster.js';
import { rosterRequestSchema } from './_lib/schemas.js';

/** The client waits 60 s; answer before that. */
export const ROSTER_TIMEOUT_MS = 50_000;

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!allowPost(req, res)) return;
  try {
    const { userId } = await requireUser(req);
    const body = parseBody(rosterRequestSchema, req.body, MESSAGES.rosterBadRequest);
    if (!userCallAllowed(userId, 'roster')) {
      sendError(res, 429, MESSAGES.userLimit);
      return;
    }
    const paid = await charge({ userId }, 'roster');
    if (!paid.ok) {
      sendError(res, paid.status, paid.message);
      return;
    }
    const result = await withTimeout((signal) => readRoster(body, signal), ROSTER_TIMEOUT_MS).catch(async (err: unknown) => {
      await paid.refund(); // nothing was read, so nothing is charged
      throw err;
    });
    sendJson(res, 200, result);
  } catch (err) {
    if (err instanceof TimeoutError) {
      logError('roster', err);
      sendError(res, 504, MESSAGES.rosterTimeout);
      return;
    }
    handleError(res, 'roster', err);
  }
}
