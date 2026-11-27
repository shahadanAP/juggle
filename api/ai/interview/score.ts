// POST /api/ai/interview/score: rubric feedback (Structure/STAR, Specificity, Relevance, Clarity,
// each 1–5) plus one rewrite suggestion, within 15 s (FR-09). Never comments on the student's chances.
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireUser } from '../_lib/auth.js';
import { TimeoutError, withTimeout } from '../_lib/gemini.js';
import { allowPost, handleError, logError, parseBody, sendError, sendJson } from '../_lib/http.js';
import { scoreAnswer } from '../_lib/interview.js';
import { MESSAGES } from '../_lib/messages.js';
import { interviewScoreRequestSchema } from '../_lib/schemas.js';

/** The PRD promises feedback within 15 s. */
export const SCORE_BUDGET_MS = 14_000;

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!allowPost(req, res)) return;
  try {
    await requireUser(req);
    const body = parseBody(interviewScoreRequestSchema, req.body, MESSAGES.scoreBadRequest);
    sendJson(res, 200, await withTimeout((signal) => scoreAnswer(body, signal), SCORE_BUDGET_MS));
  } catch (err) {
    if (err instanceof TimeoutError) {
      logError('interview/score', err);
      sendError(res, 504, MESSAGES.scoreTimeout);
      return;
    }
    handleError(res, 'interview/score', err);
  }
}
