// POST /api/ai/posting: read a job posting from pasted text, or best-effort from a link (FR-04).
// Returns { company, role, deadline, hours, warnings }; the student confirms it before saving.
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireUser } from './_lib/auth.js';
import { charge } from './_lib/credits.js';
import { fetchPage, PageError } from './_lib/fetchPage.js';
import { TimeoutError, withTimeout } from './_lib/gemini.js';
import { allowPost, handleError, HttpError, logError, parseBody, sendError, sendJson } from './_lib/http.js';
import { MESSAGES } from './_lib/messages.js';
import { MAX_POSTING_CHARS, readPosting } from './_lib/posting.js';
import { userCallAllowed } from './_lib/rateLimit.js';
import { postingRequestSchema } from './_lib/schemas.js';

/** The client waits 30 s; answer before that (includes the up-to-5 s page fetch). */
export const POSTING_TIMEOUT_MS = 25_000;

async function postingText(body: { text: string } | { url: string }): Promise<string> {
  if ('text' in body) {
    const text = body.text.trim();
    if (text.length > MAX_POSTING_CHARS) throw new HttpError(413, MESSAGES.postingTextTooLong);
    return text;
  }
  try {
    const text = await fetchPage(body.url);
    if (text.trim() === '') throw new PageError('empty page');
    return text;
  } catch (err) {
    if (!(err instanceof PageError)) throw err;
    logError('posting', err);
    throw new HttpError(422, MESSAGES.postingLinkFailed);
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!allowPost(req, res)) return;
  try {
    const { userId } = await requireUser(req);
    const body = parseBody(postingRequestSchema, req.body, MESSAGES.postingBadRequest);
    if (!userCallAllowed(userId, 'posting')) {
      sendError(res, 429, MESSAGES.userLimit);
      return;
    }
    const paid = await charge({ userId }, 'posting');
    if (!paid.ok) {
      sendError(res, paid.status, paid.message);
      return;
    }
    const result = await withTimeout(async (signal) => readPosting(await postingText(body), signal), POSTING_TIMEOUT_MS).catch(async (err: unknown) => {
      await paid.refund(); // nothing was read, so nothing is charged
      throw err;
    });
    sendJson(res, 200, result);
  } catch (err) {
    if (err instanceof TimeoutError) {
      logError('posting', err);
      sendError(res, 504, MESSAGES.postingTimeout);
      return;
    }
    handleError(res, 'posting', err);
  }
}
