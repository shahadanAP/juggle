// POST /api/integrations/cohort/leave { cohortId } → { ok: true } (FR-16).
// Deletes the membership, so the student stops counting from the next dashboard load.
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import { requireUser } from '../../_lib/auth.js';
import { isUuid } from '../../_lib/cohorts.js';
import { deleteCohortMember } from '../../_lib/db.js';
import { allowMethods, handleError, parseBody, sendJson } from '../../_lib/http.js';

const Body = z.object({ cohortId: z.string().refine(isUuid) });

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!allowMethods(req, res, ['POST'])) return;
  res.setHeader('Cache-Control', 'no-store');
  try {
    const userId = await requireUser(req);
    const { cohortId } = parseBody(req.body, Body, 'Say which group to leave.');
    await deleteCohortMember(cohortId, userId);
    sendJson(res, 200, { ok: true });
  } catch (err) {
    handleError(res, err);
  }
}
