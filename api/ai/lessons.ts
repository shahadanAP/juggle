// POST /api/ai/lessons: topics and a study approach for up to 6 lecture PDFs (signed-in students).
// The browser measures each file and sets its level and hours; this only adds words. A slow or failed
// model answers with empty notes, never an error page. Lessons a classmate already read come from
// the shared cache (same D2L file → same answer, at once).
import type { VercelRequest, VercelResponse } from '@vercel/node';
import type { LessonNotesRequest } from '../../src/types/index.js';
import { charge } from './_lib/credits.js';
import { requireUser } from './_lib/auth.js';
import { allowPost, handleError, logError, parseBody, sendError, sendJson } from './_lib/http.js';
import { lessonNotesRequestSchema, readLessonNotes, toLessonNotes } from './_lib/lessons.js';
import { MESSAGES } from './_lib/messages.js';
import { userCallAllowed } from './_lib/rateLimit.js';

export const LESSONS_BUDGET_MS = 20_000;

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!allowPost(req, res)) return;
  let body: LessonNotesRequest;
  let userId: string;
  try {
    userId = (await requireUser(req)).userId;
    body = parseBody(lessonNotesRequestSchema, req.body, MESSAGES.lessonsBadRequest);
  } catch (err) {
    handleError(res, 'lessons', err);
    return;
  }
  // Notes are extra: over the hourly ceiling the lessons still come back, just without them.
  if (!userCallAllowed(userId, 'lessons')) {
    sendJson(res, 200, toLessonNotes(null, body));
    return;
  }

  const paid = await charge({ userId }, 'lessons');
  if (!paid.ok) {
    sendError(res, paid.status, paid.message);
    return;
  }

  let raw = null;
  try {
    raw = await readLessonNotes(body, LESSONS_BUDGET_MS);
  } catch (err) {
    logError('lessons', err);
  }
  if (!raw) await paid.refund();
  sendJson(res, 200, toLessonNotes(raw, body));
}
