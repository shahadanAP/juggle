// Career-centre numbers (FR-16). Only group totals, and none at all for groups under 10 (PRD privacy rule).
import type { CohortStats, ISODate } from '../types/index.js';

/** Smallest group that gets any numbers. */
export const MIN_COHORT_SIZE = 10;
/** A week is a crunch week for the group when at least this share of members is red in it. */
export const CRUNCH_SHARE = 0.3;

export function cohortStats(cohortId: string, members: { onTrack: boolean; crunchWeeks: ISODate[] }[]): CohortStats {
  const count = members.length;
  if (count < MIN_COHORT_SIZE) return { cohortId, members: count, onTrackPct: null, crunchWeeks: [] };

  const onTrack = members.filter((m) => m.onTrack).length;
  const redCount = new Map<ISODate, number>();
  for (const m of members) {
    for (const week of new Set(m.crunchWeeks)) redCount.set(week, (redCount.get(week) ?? 0) + 1);
  }
  const crunchWeeks = [...redCount]
    .filter(([, n]) => n / count >= CRUNCH_SHARE - 1e-9)
    .map(([week]) => week)
    .sort();

  return { cohortId, members: count, onTrackPct: Math.round((onTrack / count) * 100), crunchWeeks };
}
