// GET /api/integrations/health: are the integration functions up and can they reach the database?
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { pingDb } from '../_lib/db.js';
import { allowMethods, sendJson } from '../_lib/http.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!allowMethods(req, res, ['GET'])) return;
  res.setHeader('Cache-Control', 'no-store');
  const ok = await pingDb();
  sendJson(res, ok ? 200 : 503, { ok, db: ok ? 'ok' : 'error', time: new Date().toISOString() });
}
