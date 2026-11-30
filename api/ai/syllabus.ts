// POST /api/ai/syllabus: read a syllabus PDF or pasted text into an ExtractedSyllabus (FR-04).
// The student confirms every row before anything is saved. Works in the demo (no token) too.
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getCaller } from './_lib/auth.js';
import { TimeoutError, withTimeout } from './_lib/gemini.js';
import { allowPost, handleError, logError, parseBody, sendError, sendJson } from './_lib/http.js';
import { recordUse, underLimit } from './_lib/limits.js';
import { MESSAGES } from './_lib/messages.js';
import { clientIp, demoCallAllowed } from './_lib/rateLimit.js';
import { syllabusRequestSchema } from './_lib/schemas.js';
import { readSyllabus } from './_lib/syllabus.js';

/** The client waits 60 s; answer before that. */
export const SYLLABUS_TIMEOUT_MS = 50_000;

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!allowPost(req, res)) return;
  try {
    const caller = await getCaller(req, { failOpen: true });
    const body = parseBody(syllabusRequestSchema, req.body, MESSAGES.syllabusBadRequest);
    // Over a limit, the screen offers adding the course by hand (the manual path).
    if (!caller && !demoCallAllowed(req)) {
      sendError(res, 429, MESSAGES.demoLimit);
      return;
    }
    if (!(await underLimit(caller, 'syllabus'))) {
      sendError(res, 429, MESSAGES.syllabusLimit);
      return;
    }
    // Shared: an outline a classmate already uploaded is answered at once from the shared cache.
    const share = { requester: caller?.userId ?? clientIp(req) };
    const result = await withTimeout((signal) => readSyllabus(body, signal, share), SYLLABUS_TIMEOUT_MS);
    await recordUse(caller, 'syllabus');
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
