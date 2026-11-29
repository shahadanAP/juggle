// Demo-mode rate limit (Task 8): about 20 AI calls per IP per hour, to protect the free Gemini key.
// Best effort by design: counts live only in this server instance's memory (nothing is stored or
// logged), so a fresh instance starts from zero. Signed-in students have their own limits (limits.ts).
import type { VercelRequest } from '@vercel/node';

export const DEMO_CALLS_PER_HOUR = 20;
export const MAX_TRACKED_IPS = 5_000;
const WINDOW_MS = 60 * 60 * 1000;

/** IP → times of recent allowed calls. Map order = least recently used first. */
const recentCalls = new Map<string, number[]>();

function firstHeader(value: string | string[] | undefined): string | undefined {
  return (Array.isArray(value) ? value[0] : value)?.split(',')[0]?.trim() || undefined;
}

/** The caller's IP as Vercel reports it (Vercel overwrites these headers, so clients can't spoof them). */
export function clientIp(req: VercelRequest): string | null {
  return firstHeader(req.headers['x-forwarded-for']) ?? firstHeader(req.headers['x-real-ip']) ?? null;
}

/**
 * True (and the call is counted) when this IP has made fewer than 20 demo AI calls in the last hour.
 * A request with no identifiable IP isn't limited; on Vercel every request has one.
 */
export function demoCallAllowed(req: VercelRequest, now: number = Date.now()): boolean {
  const ip = clientIp(req);
  if (!ip) return true;
  const recent = (recentCalls.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  recentCalls.delete(ip);
  if (recent.length >= DEMO_CALLS_PER_HOUR) {
    recentCalls.set(ip, recent);
    return false;
  }
  recent.push(now);
  recentCalls.set(ip, recent);
  // Keep memory bounded: forget the least recently seen IPs first.
  for (const oldest of recentCalls.keys()) {
    if (recentCalls.size <= MAX_TRACKED_IPS) break;
    recentCalls.delete(oldest);
  }
  return true;
}
