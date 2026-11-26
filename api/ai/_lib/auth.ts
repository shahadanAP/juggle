// Who is calling? A signed-in student (Supabase access token) or, where allowed, the demo.
import type { VercelRequest } from '@vercel/node';
import { DbError, verifyAccessToken } from './db.js';
import { HttpError, logError } from './http.js';
import { MESSAGES } from './messages.js';

export interface Caller {
  userId: string;
}

/** The token from `Authorization: Bearer <token>`, or null. */
export function bearer(req: VercelRequest): string | null {
  const header = req.headers.authorization;
  if (typeof header !== 'string') return null;
  const match = /^Bearer\s+(\S+)\s*$/i.exec(header);
  return match ? match[1] : null;
}

/**
 * No token → null (demo mode). A token that doesn't verify → 401.
 * With `failOpen`, a Supabase outage is logged and treated as an uncounted caller (null) instead
 * of an error, so syllabus and explain keep working (limits are skipped during the outage).
 */
export async function getCaller(req: VercelRequest, opts: { failOpen?: boolean } = {}): Promise<Caller | null> {
  const jwt = bearer(req);
  if (!jwt) return null;
  let userId: string | null;
  try {
    userId = await verifyAccessToken(jwt);
  } catch (err) {
    if (!opts.failOpen || !(err instanceof DbError)) throw err;
    logError('auth', err);
    return null;
  }
  if (!userId) throw new HttpError(401, MESSAGES.signInAgain);
  return { userId };
}

/** Like getCaller, but signing in is required. */
export async function requireUser(req: VercelRequest): Promise<Caller> {
  const caller = await getCaller(req);
  if (!caller) throw new HttpError(401, MESSAGES.signInAgain);
  return caller;
}
