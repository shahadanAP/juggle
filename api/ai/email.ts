// POST /api/ai/email: read the dated items (shifts, deadlines, events) in one email the student
// pasted or opened. Juggle never reads an inbox. Works in the demo (no token, limited by IP) too.
// Returns { items, warnings }; the student confirms every row before anything is saved.
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getCaller } from './_lib/auth.js';
import { MAX_EMAIL_CHARS, readEmail } from './_lib/email.js';
import { TimeoutError, withTimeout } from './_lib/gemini.js';
import { allowPost, handleError, HttpError, logError, parseBody, sendError, sendJson } from './_lib/http.js';
import { MESSAGES } from './_lib/messages.js';
import { demoCallAllowed, userCallAllowed } from './_lib/rateLimit.js';
import { emailRequestSchema } from './_lib/schemas.js';

/** The client waits 30 s; answer before that. */
export const EMAIL_TIMEOUT_MS = 25_000;

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!allowPost(req, res)) return;
  try {
    const caller = await getCaller(req, { failOpen: true });
    const body = parseBody(emailRequestSchema, req.body, MESSAGES.emailBadRequest);
    if (body.text.trim().length > MAX_EMAIL_CHARS) throw new HttpError(413, MESSAGES.emailTextTooLong);
    // Over the demo limit, the screen offers adding it by hand (the manual path).
    if (!caller && !demoCallAllowed(req)) {
      sendError(res, 429, MESSAGES.demoLimit);
      return;
    }
    if (caller && !userCallAllowed(caller.userId, 'email')) {
      sendError(res, 429, MESSAGES.userLimit);
      return;
    }
    const result = await withTimeout((signal) => readEmail(body, signal), EMAIL_TIMEOUT_MS);
    sendJson(res, 200, result);
  } catch (err) {
    if (err instanceof TimeoutError) {
      logError('email', err);
      sendError(res, 504, MESSAGES.emailTimeout);
      return;
    }
    handleError(res, 'email', err);
  }
}
