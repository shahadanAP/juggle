// Signed unsubscribe tokens for email links: `<userId>.<HMAC>`. No table needed; the signature
// (keyed by CRON_SECRET, with a purpose prefix) is the credential. Rotating CRON_SECRET voids old links.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { requireEnv } from './http.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function sign(userId: string): string {
  return createHmac('sha256', requireEnv('CRON_SECRET')).update(`unsubscribe:${userId}`).digest('base64url');
}

export function unsubscribeToken(userId: string): string {
  return `${userId}.${sign(userId)}`;
}

/** The userId if the token is genuine, otherwise null. */
export function verifyUnsubscribeToken(token: unknown): string | null {
  if (typeof token !== 'string' || token.length > 200) return null;
  const dot = token.indexOf('.');
  if (dot < 0) return null;
  const userId = token.slice(0, dot);
  if (!UUID_RE.test(userId)) return null;
  const given = Buffer.from(token.slice(dot + 1));
  const expected = Buffer.from(sign(userId));
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  return userId;
}

/** The full link put in every email (and in the List-Unsubscribe header). */
export function unsubscribeUrl(userId: string): string {
  const base = requireEnv('APP_URL').replace(/\/+$/, '');
  return `${base}/api/integrations/unsubscribe?token=${encodeURIComponent(unsubscribeToken(userId))}`;
}
