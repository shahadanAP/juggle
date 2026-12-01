// POST /api/integrations/dev: developer accounts (every feature, nothing charged).
//   { action: 'unlock', code }   with the team's DEV_ACCESS_CODE
//   { action: 'view', as }       look at the app as a plan; { action: 'reset' } credits; { action: 'leave' }
import { createHash, timingSafeEqual } from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import { planStatus, resetCredits, setDevView } from '../../ai/_lib/credits.js';
import { requireUser } from '../_lib/auth.js';
import { allowMethods, handleError, HttpError, parseBody, sendJson } from '../_lib/http.js';

const Body = z.discriminatedUnion('action', [
  z.object({ action: z.literal('unlock'), code: z.string().max(200) }),
  z.object({ action: z.literal('view'), as: z.enum(['dev', 'free', 'starter', 'plus', 'max']) }),
  z.object({ action: z.literal('reset') }),
  z.object({ action: z.literal('leave') }),
]);

/** A short code could be guessed, so one under this length switches the developer section off. */
const MIN_CODE = 16;
const TRIES_PER_HOUR = 5;
const tries = new Map<string, number[]>();

const hash = (s: string) => createHash('sha256').update(s).digest();

function codeMatches(given: string): boolean {
  const code = process.env.DEV_ACCESS_CODE?.trim() ?? '';
  return code.length >= MIN_CODE && timingSafeEqual(hash(given.trim()), hash(code));
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!allowMethods(req, res, ['POST'])) return;
  res.setHeader('Cache-Control', 'no-store');
  try {
    const userId = await requireUser(req);
    const body = parseBody(req.body, Body, 'That request could not be used.');
    if (body.action === 'unlock') {
      const recent = (tries.get(userId) ?? []).filter((t) => Date.now() - t < 3_600_000);
      if (recent.length >= TRIES_PER_HOUR) throw new HttpError(429, 'Too many tries. Wait an hour.');
      tries.set(userId, [...recent, Date.now()]);
      if (!codeMatches(body.code)) throw new HttpError(403, "That code isn't right.");
      await setDevView(userId, 'dev');
    } else {
      if (!(await planStatus(userId)).dev) throw new HttpError(403, 'Developer accounts only.');
      if (body.action === 'view') await setDevView(userId, body.as);
      else if (body.action === 'reset') await resetCredits(userId);
      else await setDevView(userId, null);
    }
    const { plan, credits, used, renewsOn, dev } = await planStatus(userId);
    sendJson(res, 200, { plan, credits, used, renewsOn, dev });
  } catch (err) {
    handleError(res, err);
  }
}
