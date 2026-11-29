import type { SemesterWeek } from './semesterModel';

/**
 * How heavy a week is, in three words a student can plan around. Load is the week's work over its
 * free hours: low under 55%, moderate up to 85% (the radar's own "tight" line), high above that.
 * Weeks over 100% are still high, and are also flagged as overloaded.
 */
export type Tier = 'low' | 'moderate' | 'high';

export const LOW_MAX = 0.55;
export const MODERATE_MAX = 0.85;

export function tierOf(load: number): Tier {
  return load < LOW_MAX ? 'low' : load <= MODERATE_MAX ? 'moderate' : 'high';
}

const P = (n: number) => Math.round(n * 100);

export const TIER: Record<Tier, { word: string; bar: string; soft: string; text: string; hint: string }> = {
  low: { word: 'Low', bar: 'bg-brand-200', soft: 'bg-brand-50', text: 'text-brand-800', hint: `under ${P(LOW_MAX)}% of your free time` },
  moderate: { word: 'Moderate', bar: 'bg-brand-500', soft: 'bg-brand-100', text: 'text-brand-900', hint: `${P(LOW_MAX)}–${P(MODERATE_MAX)}% of your free time` },
  high: { word: 'High', bar: 'bg-brand-800', soft: 'bg-brand-700', text: 'text-white', hint: `over ${P(MODERATE_MAX)}% of your free time` },
};

export interface TierGroup {
  tier: Tier;
  weeks: SemesterWeek[];
  /** Of them, still to come (not past). */
  ahead: number;
  /** Over 100%: more work than free time. */
  overloaded: number;
}

/** The term's weeks grouped by tier (break weeks count by their load too). */
export function groupByTier(weeks: SemesterWeek[]): TierGroup[] {
  return (['low', 'moderate', 'high'] as const).map((tier) => {
    const these = weeks.filter((w) => tierOf(w.load) === tier);
    return { tier, weeks: these, ahead: these.filter((w) => w.timing !== 'past').length, overloaded: these.filter((w) => w.load > 1).length };
  });
}
