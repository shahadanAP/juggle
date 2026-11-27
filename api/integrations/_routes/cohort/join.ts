// POST /api/integrations/cohort/join { joinCode } → { cohortId, name } (FR-16).
// Joining is the student's explicit opt-in to be counted in the group's anonymous numbers.
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import { requireUser } from '../../_lib/auth.js';
import { normalizeJoinCode } from '../../_lib/cohorts.js';
import { getCohortByCode, upsertCohortMember } from '../../_lib/db.js';
import { allowMethods, handleError, HttpError, parseBody, sendJson } from '../../_lib/http.js';

const Body = z.object({ joinCode: z.string().max(40) });

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!allowMethods(req, res, ['POST'])) return;
  res.setHeader('Cache-Control', 'no-store');
  try {
    const userId = await requireUser(req);
    const { joinCode } = parseBody(req.body, Body, 'Enter the 8-character join code.');
    const code = normalizeJoinCode(joinCode);
    if (!code) throw new HttpError(400, 'Enter the 8-character join code.');

    const cohort = await getCohortByCode(code);
    if (!cohort) throw new HttpError(404, 'No group has that code. Check it with your advisor.');
    await upsertCohortMember(cohort.id, userId);
    sendJson(res, 200, { cohortId: cohort.id, name: cohort.name });
  } catch (err) {
    handleError(res, err);
  }
}
