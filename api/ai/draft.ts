// POST /api/ai/draft: an editable manager shift-change message (FR-15) or application follow-up
// (FR-12). Slow, failed or unusable AI output falls back to a template; never an error page.
// The app never sends anything itself.
import type { VercelRequest, VercelResponse } from '@vercel/node';
import type { DraftRequest } from '../../src/types/index.js';
import { requireUser } from './_lib/auth.js';
import { contextLines, draftInstructions, toDraft } from './_lib/draft.js';
import { draftTemplate, pickContext } from './_lib/draftTemplate.js';
import { generateStructured, withTimeout } from './_lib/gemini.js';
import { asData, GUARDRAILS } from './_lib/guardrails.js';
import { allowPost, handleError, logError, parseBody, sendJson } from './_lib/http.js';
import { MESSAGES } from './_lib/messages.js';
import { draftRequestSchema, modelDraftJsonSchema, modelDraftSchema } from './_lib/schemas.js';

/** The client uses its own template after 8 s; answer (or send ours) before that. */
export const DRAFT_BUDGET_MS = 7_000;

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!allowPost(req, res)) return;
  let body: DraftRequest;
  try {
    await requireUser(req);
    body = parseBody(draftRequestSchema, req.body, MESSAGES.draftBadRequest);
  } catch (err) {
    handleError(res, 'draft', err);
    return;
  }

  const ctx = pickContext(body);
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
        }),
      DRAFT_BUDGET_MS,
    );
  } catch (err) {
    logError('draft', err);
  }
  sendJson(res, 200, raw ? toDraft(raw, body.kind, ctx) : draftTemplate(body.kind, ctx));
}
