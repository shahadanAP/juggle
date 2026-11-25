// Who is calling? A signed-in user (Supabase access token) or the Vercel cron (CRON_SECRET).
import { timingSafeEqual } from 'node:crypto';
import type { VercelRequest } from '@vercel/node';
import { getDb } from './db.js';
import { HttpError, requireEnv } from './http.js';

/** The token from `Authorization: Bearer <token>`, or null. */
export function bearer(req: VercelRequest): string | null {
  const header = req.headers.authorization;
  if (typeof header !== 'string') return null;
  const match = /^Bearer\s+(\S+)\s*$/i.exec(header);
  return match ? match[1] : null;
}

/** Verifies the Supabase access token and returns the user's id. */
export async function requireUser(req: VercelRequest): Promise<string> {
  const jwt = bearer(req);
  if (!jwt) throw new HttpError(401, 'Please sign in again.');
  const { data, error } = await getDb().auth.getUser(jwt);
  if (error || !data?.user?.id) throw new HttpError(401, 'Please sign in again.');
  return data.user.id;
}

/** Only Vercel cron (which sends `Authorization: Bearer ${CRON_SECRET}`) may call cron endpoints. */
export function requireCron(req: VercelRequest): void {
  const secret = requireEnv('CRON_SECRET');
  const given = bearer(req);
  if (!given) throw new HttpError(401, 'Not allowed.');
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  if (a.length !== b.length || !timingSafeEqual(a, b)) throw new HttpError(401, 'Not allowed.');
}
