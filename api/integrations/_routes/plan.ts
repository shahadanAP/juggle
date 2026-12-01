// GET /api/integrations/plan: the signed-in student's plan and credits.
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { planStatus } from '../../ai/_lib/credits.js';
import { requireUser } from '../_lib/auth.js';
import { allowMethods, handleError, sendJson } from '../_lib/http.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!allowMethods(req, res, ['GET'])) return;
  res.setHeader('Cache-Control', 'no-store');
  try {
    const { plan, credits, used, renewsOn, dev } = await planStatus(await requireUser(req));
    sendJson(res, 200, { plan, credits, used, renewsOn, dev });
  } catch (err) {
    handleError(res, err);
  }
}
