// POST /api/ai/syllabus: read a syllabus PDF or pasted text into an ExtractedSyllabus (FR-04).
// The student confirms every row before anything is saved. Paid plans only (credits.ts).
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getCaller } from './_lib/auth.js';
import { charge } from './_lib/credits.js';
import { TimeoutError, withTimeout } from './_lib/gemini.js';
import { allowPost, handleError, logError, parseBody, sendError, sendJson } from './_lib/http.js';
import { MESSAGES } from './_lib/messages.js';
import { clientIp } from './_lib/rateLimit.js';
import { syllabusRequestSchema } from './_lib/schemas.js';
import { readSyllabus } from './_lib/syllabus.js';

/** The client waits 60 s; answer before that. */
export const SYLLABUS_TIMEOUT_MS = 50_000;

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!allowPost(req, res)) return;
  try {
    const caller = await getCaller(req);
    const body = parseBody(syllabusRequestSchema, req.body, MESSAGES.syllabusBadRequest);
    // Paid plans only; the screen offers adding the course by hand (the manual path).
    // Shared: an outline a classmate already uploaded is answered at once from the shared cache.
    const share = { requester: caller?.userId ?? clientIp(req) };
    const paid = await charge(caller, 'syllabus', undefined, req);
    if (!paid.ok) {
      sendError(res, paid.status, paid.message);
      return;
    }
    const result = await withTimeout((signal) => readSyllabus(body, signal, share), SYLLABUS_TIMEOUT_MS).catch(async (err: unknown) => {
      await paid.refund(); // nothing was read, so nothing is charged
      throw err;
    });
    sendJson(res, 200, result);
  } catch (err) {
    if (err instanceof TimeoutError) {
      logError('syllabus', err);
      sendError(res, 504, MESSAGES.syllabusTimeout);
      return;
    }
    handleError(res, 'syllabus', err);
  }
}
