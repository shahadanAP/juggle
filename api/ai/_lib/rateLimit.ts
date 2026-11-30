// Demo-mode rate limit (Task 8): about 20 AI calls per IP per hour, to protect the free Gemini key.
// Plus a far higher hourly ceiling per signed-in student on the readers that have no free-plan
// limit, so one account in a script can't run up the Gemini bill.
// Best effort by design: counts live only in this server instance's memory (nothing is stored or
// logged), so a fresh instance starts from zero. Free-plan limits are in limits.ts.
import type { VercelRequest } from '@vercel/node';
import { isIP } from 'node:net';

export const DEMO_CALLS_PER_HOUR = 20;
export const MAX_TRACKED_IPS = 5_000;
const WINDOW_MS = 60 * 60 * 1000;

/**
 * Calls per signed-in student per hour. Several times the busiest real use (setup with 60 lecture
 * PDFs is about 10 lessons calls; a burst of applications is a few posting reads), so no student
 * ever meets them; the screens' manual paths still work if they do.
 */
export const USER_CALLS_PER_HOUR = { roster: 30, posting: 60, email: 60, lessons: 120, draft: 60 } as const;
export type UserLimitKind = keyof typeof USER_CALLS_PER_HOUR;

/** Who → times of recent allowed calls. Map order = least recently used first. */
const recentCalls = new Map<string, number[]>();

/** Test-only: forget every count. */
export function __resetRateLimitsForTests(): void {
  recentCalls.clear();
}

function firstHeader(value: string | string[] | undefined): string | undefined {
  return (Array.isArray(value) ? value[0] : value)?.split(',')[0]?.trim() || undefined;
}

/** The caller's IP as Vercel reports it (Vercel overwrites these headers, so clients can't spoof them). */
export function clientIp(req: VercelRequest): string | null {
  return firstHeader(req.headers['x-forwarded-for']) ?? firstHeader(req.headers['x-real-ip']) ?? null;
}

/** The 8 groups of an IPv6 address ('::' expanded), or null when it has an embedded IPv4 part. */
function ipv6Groups(ip: string): string[] | null {
  if (ip.includes('.')) return null;
  const [head, tail] = ip.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const fill = ip.includes('::') ? Array<string>(8 - left.length - right.length).fill('0') : [];
  return [...left, ...fill, ...right];
}

/**
 * What the demo limit counts: an IPv4 address, or an IPv6 address's /64 network. One home or phone
 * gets a whole /64 and can use a new address from it for every request, so counting single IPv6
 * addresses would let one device skip the limit.
 */
export function limitKey(ip: string): string {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped) return mapped[1];
  if (isIP(ip) !== 6) return ip;
  const groups = ipv6Groups(ip.toLowerCase());
  return groups ? `${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':')}::/64` : ip;
}

/** True (and the call is counted) when `who` made fewer than `limit` calls in the last hour. */
function allow(who: string, limit: number, now: number): boolean {
  const recent = (recentCalls.get(who) ?? []).filter((t) => now - t < WINDOW_MS);
  recentCalls.delete(who);
  if (recent.length >= limit) {
    recentCalls.set(who, recent);
    return false;
  }
  recent.push(now);
  recentCalls.set(who, recent);
  // Keep memory bounded: forget the least recently seen first.
  for (const oldest of recentCalls.keys()) {
    if (recentCalls.size <= MAX_TRACKED_IPS) break;
    recentCalls.delete(oldest);
  }
  return true;
}

/**
 * True (and the call is counted) when this IP has made fewer than 20 demo AI calls in the last hour.
 * A request with no identifiable IP isn't limited; on Vercel every request has one.
 */
export function demoCallAllowed(req: VercelRequest, now: number = Date.now()): boolean {
  const ip = clientIp(req);
  if (!ip) return true;
  return allow(`ip:${limitKey(ip)}`, DEMO_CALLS_PER_HOUR, now);
}

/** True (and the call is counted) while this student is under the hourly ceiling for `kind`. */
export function userCallAllowed(userId: string, kind: UserLimitKind, now: number = Date.now()): boolean {
  return allow(`user:${userId}:${kind}`, USER_CALLS_PER_HOUR[kind], now);
}
