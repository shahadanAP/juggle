import { formatWeekRange } from '../../lib/format';

export const MIN_MEMBERS = 10;

export type CohortShown = { enough: false } | { enough: true; members: number; onTrackPct: number; weeks: string[] };

/**
 * What the advisor may see. Under 10 members, or with no percentage, every other number is dropped
 * here, so nothing below the threshold can reach the screen. Null when the answer can't be used.
 */
export function readCohortStats(body: unknown): CohortShown | null {
  if (typeof body !== 'object' || body === null) return null;
  const b = body as Record<string, unknown>;
  if (typeof b.members !== 'number' || !Number.isFinite(b.members)) return null;
  if (b.members < MIN_MEMBERS || b.onTrackPct === null || b.onTrackPct === undefined) return { enough: false };
  if (typeof b.onTrackPct !== 'number' || !Number.isFinite(b.onTrackPct)) return null;
  const dates = Array.isArray(b.crunchWeeks) ? b.crunchWeeks.filter((w): w is string => typeof w === 'string') : [];
  const weeks = [...new Set(dates)].sort().map(formatWeekRange).filter((w) => w !== '–');
  return {
    enough: true,
    members: Math.round(b.members),
    onTrackPct: Math.round(Math.min(100, Math.max(0, b.onTrackPct))),
    weeks,
  };
}
