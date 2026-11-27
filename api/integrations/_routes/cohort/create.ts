// POST /api/integrations/cohort/create { name } → { id, joinCode } (FR-16).
// The caller (a career advisor) becomes the owner. Students join with the code.
import { randomUUID } from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import { requireUser } from '../../_lib/auth.js';
import { newJoinCode } from '../../_lib/cohorts.js';
import { insertCohort } from '../../_lib/db.js';
import { allowMethods, handleError, HttpError, parseBody, sendJson } from '../../_lib/http.js';

const Body = z.object({ name: z.string().trim().min(1).max(80) });

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!allowMethods(req, res, ['POST'])) return;
  res.setHeader('Cache-Control', 'no-store');
  try {
    const userId = await requireUser(req);
    const { name } = parseBody(req.body, Body, 'Give the group a name (up to 80 characters).');
    for (let attempt = 0; attempt < 5; attempt++) {
      const id = randomUUID();
      const joinCode = newJoinCode();
      if (await insertCohort({ id, name, join_code: joinCode, owner_id: userId })) {
        return sendJson(res, 201, { id, joinCode, name });
      }
    }
    throw new HttpError(503, 'Could not create a join code. Try again.');
  } catch (err) {
    handleError(res, err);
  }
}
