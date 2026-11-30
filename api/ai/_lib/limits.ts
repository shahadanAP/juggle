// Free-plan AI limits (PRD): 3 AI explanations per week and 5 syllabus extractions per term.
// Pro and licensed students are unlimited; PILOT_UNLOCK=true turns limits off. Over the limit, the
// endpoint uses its template or manual path, never an error page. Demo callers are rate-limited
// separately (by IP, Task 8). If the database can't be reached, the call is allowed (fail open).
import { DateTime } from 'luxon';
import type { Caller } from './auth.js';
import { getTier, getUsageCount, setUsageCount } from './db.js';
import { logError } from './http.js';
import { CALGARY_ZONE } from './time.js';

export type LimitKind = 'explain' | 'syllabus';

export const FREE_LIMITS: Record<LimitKind, number> = { explain: 3, syllabus: 5 };

/**
 * The counter period, in Calgary time: an ISO week for explanations ('2026-W48'), a calendar term
 * for syllabi ('2026-winter' Jan–Apr, '2026-spring' May–Aug, '2026-fall' Sep–Dec).
 */
export function periodKey(kind: LimitKind, now: DateTime = DateTime.now()): string {
  const local = now.setZone(CALGARY_ZONE);
  if (kind === 'explain') return `${local.weekYear}-W${String(local.weekNumber).padStart(2, '0')}`;
  const term = local.month <= 4 ? 'winter' : local.month <= 8 ? 'spring' : 'fall';
  return `${local.year}-${term}`;
}

function pilotUnlocked(): boolean {
  return process.env.PILOT_UNLOCK === 'true';
}

/** True when this caller may use the AI for `kind` right now. */
export async function underLimit(caller: Caller | null, kind: LimitKind, now?: DateTime): Promise<boolean> {
  if (!caller || pilotUnlocked()) return true;
  try {
    // Both reads at once: one database round trip instead of two before every free-plan AI call.
    const [tier, used] = await Promise.all([getTier(caller.userId), getUsageCount(caller.userId, periodKey(kind, now), kind)]);
    if (tier !== 'free') return true;
    return used < FREE_LIMITS[kind];
  } catch (err) {
    logError('limits', err);
    return true;
  }
}

/**
 * Counts one AI use for a signed-in caller (every tier, so the counters also show usage).
 * Read-then-write: two simultaneous calls can both count as one. That's acceptable for a soft limit.
 */
export async function recordUse(caller: Caller | null, kind: LimitKind, now?: DateTime): Promise<void> {
  if (!caller) return;
  try {
    const period = periodKey(kind, now);
    const used = await getUsageCount(caller.userId, period, kind);
    await setUsageCount(caller.userId, period, kind, used + 1);
  } catch (err) {
    logError('limits', err);
  }
}
