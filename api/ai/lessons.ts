// POST /api/ai/lessons: topics and a study approach for up to 6 lecture PDFs (signed-in students).
// The browser measures each file and sets its level and hours; this only adds words. A slow or failed
// model answers with empty notes, never an error page.
import type { VercelRequest, VercelResponse } from '@vercel/node';
import type { LessonNotesRequest } from '../../src/types/index.js';
import { requireUser } from './_lib/auth.js';
import { generateStructured, withTimeout } from './_lib/gemini.js';
import { asData, GUARDRAILS } from './_lib/guardrails.js';
import { allowPost, handleError, logError, parseBody, sendJson } from './_lib/http.js';
import { LESSONS_INSTRUCTIONS, lessonLines, lessonNotesRequestSchema, modelLessonsJsonSchema, modelLessonsSchema, toLessonNotes } from './_lib/lessons.js';
import { MESSAGES } from './_lib/messages.js';

export const LESSONS_BUDGET_MS = 20_000;

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!allowPost(req, res)) return;
  let body: LessonNotesRequest;
  try {
    await requireUser(req);
    body = parseBody(lessonNotesRequestSchema, req.body, MESSAGES.lessonsBadRequest);
  } catch (err) {
    handleError(res, 'lessons', err);
    return;
  }

  let raw = null;
  try {
    raw = await withTimeout(
      (signal) =>
        generateStructured({
          scope: 'lessons',
          system: `${GUARDRAILS}\n\n${LESSONS_INSTRUCTIONS}`,
          parts: [{ text: asData('document', lessonLines(body)) }],
          schema: modelLessonsSchema,
          jsonSchema: modelLessonsJsonSchema,
          signal,
        }),
      LESSONS_BUDGET_MS,
    );
  } catch (err) {
    logError('lessons', err);
  }
  sendJson(res, 200, toLessonNotes(raw, body));
}
