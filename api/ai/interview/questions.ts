// POST /api/ai/interview/questions: role-specific practice questions, mixing behavioural (STAR)
// and role-knowledge questions (FR-09). On any error the screen uses its general questions.
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireUser } from '../_lib/auth.js';
import { TimeoutError, withTimeout } from '../_lib/gemini.js';
import { allowPost, handleError, logError, parseBody, sendError, sendJson } from '../_lib/http.js';
import { writeQuestions } from '../_lib/interview.js';
import { MESSAGES } from '../_lib/messages.js';
import { interviewQuestionsRequestSchema } from '../_lib/schemas.js';

/** The screen waits 15 s; answer before that. */
export const QUESTIONS_BUDGET_MS = 13_000;

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!allowPost(req, res)) return;
  try {
    await requireUser(req);
    const body = parseBody(interviewQuestionsRequestSchema, req.body, MESSAGES.questionsBadRequest);
    sendJson(res, 200, await withTimeout((signal) => writeQuestions(body, signal), QUESTIONS_BUDGET_MS));
  } catch (err) {
    if (err instanceof TimeoutError) {
      logError('interview/questions', err);
      sendError(res, 504, MESSAGES.questionsTimeout);
      return;
    }
    handleError(res, 'interview/questions', err);
  }
}
