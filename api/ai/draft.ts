// POST /api/ai/draft: an editable application follow-up email, or a short reply to a manager about a shift
// (FR-12). Slow, failed or unusable AI output falls back to a template; never an error page.
// The app never sends anything itself.
import type { VercelRequest, VercelResponse } from '@vercel/node';
import type { DraftRequest } from '../../src/types/index.js';
import { charge } from './_lib/credits.js';
import { requireUser } from './_lib/auth.js';
import { contextLines, draftInstructions, toDraft } from './_lib/draft.js';
import { draftTemplate, pickContext } from './_lib/draftTemplate.js';
import { generateStructured, withTimeout } from './_lib/gemini.js';
import { asData, GUARDRAILS } from './_lib/guardrails.js';
import { allowPost, handleError, logError, parseBody, sendJson } from './_lib/http.js';
import { MESSAGES } from './_lib/messages.js';
import { userCallAllowed } from './_lib/rateLimit.js';
import { draftRequestSchema, modelDraftJsonSchema, modelDraftSchema } from './_lib/schemas.js';

/** The client uses its own template after 8 s; answer (or send ours) before that. */
export const DRAFT_BUDGET_MS = 7_000;
/** A short message: a model that hasn't answered in 3 s is busy, so the next one gets its turn. */
export const DRAFT_ATTEMPT_MS = 3_000;
/** A draft is at most 1,500 characters (about 400 tokens) plus thinking; this only stops a runaway answer. */
export const DRAFT_MAX_OUTPUT_TOKENS = 4_096;

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!allowPost(req, res)) return;
  let body: DraftRequest;
  let userId: string;
  try {
    userId = (await requireUser(req)).userId;
    body = parseBody(draftRequestSchema, req.body, MESSAGES.draftBadRequest);
  } catch (err) {
    handleError(res, 'draft', err);
    return;
  }

  const ctx = pickContext(body);
  // Over the hourly ceiling the student still gets a draft: the template.
  if (!userCallAllowed(userId, 'draft')) {
    sendJson(res, 200, draftTemplate(body.kind, ctx));
    return;
  }
  // Without a paid plan, or with the credits used up, it's the template too.
  const paid = await charge({ userId }, 'draft');
  if (!paid.ok) {
    sendJson(res, 200, draftTemplate(body.kind, ctx));
    return;
  }
  let raw = null;
  try {
    raw = await withTimeout(
      (signal) =>
        generateStructured({
          scope: 'draft',
          system: `${GUARDRAILS}\n\n${draftInstructions(body.kind)}`,
          parts: [{ text: asData('data', contextLines(ctx)) }],
          schema: modelDraftSchema,
          jsonSchema: modelDraftJsonSchema,
          signal,
          attemptMs: DRAFT_ATTEMPT_MS,
          maxOutputTokens: DRAFT_MAX_OUTPUT_TOKENS,
        }),
      DRAFT_BUDGET_MS,
    );
  } catch (err) {
    logError('draft', err);
  }
  if (!raw) await paid.refund();
  sendJson(res, 200, raw ? toDraft(raw, body.kind, ctx) : draftTemplate(body.kind, ctx));
}
