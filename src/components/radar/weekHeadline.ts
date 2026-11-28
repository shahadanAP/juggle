// The plain-words answer to "is a heavy week coming?", worked out from the weekly forecast.
import { DateTime } from 'luxon';
import { formatHours } from '../../lib/format';
import type { WeekLoad } from '../../types';
import type { IconName } from '../ui';

export interface WeekHeadline {
  alarm: boolean; // something needs action
  /** What the action is for: an overloaded week has fixes; too many work hours opens that week. */
  fix?: { kind: 'overload' | 'cap'; weekStart: string };
  icon: IconName;
  title: string;
  detail: string;
}

const day = (weekStart: string) => DateTime.fromISO(weekStart).toFormat('LLL d', { locale: 'en-US' });
const when = (i: number) => (i === 0 ? '' : ` · in ${i} ${i === 1 ? 'week' : 'weeks'}`);

/**
 * `weeks` are the weeks from now to the end of term; `current` is this week's Monday (before the
 * term starts, the first week is still weeks away). The first overloaded week wins, then the work
 * limit, then a tight week.
 */
export function weekHeadline(weeks: WeekLoad[], current: string = weeks[0]?.weekStart ?? ''): WeekHeadline {
  const away = (w: WeekLoad) => {
    const n = DateTime.fromISO(w.weekStart).diff(DateTime.fromISO(current), 'weeks').weeks;
    return Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0;
  };
  const i = weeks.findIndex((w) => w.status === 'red');
  if (i >= 0) {
    const w = weeks[i];
    const over = w.demandH - w.capacityH;
    return {
      alarm: true,
      fix: { kind: 'overload', weekStart: w.weekStart },
      icon: 'alert',
      title: away(w) === 0 ? 'This week is overloaded' : `Week of ${day(w.weekStart)} looks overloaded`,
      detail: `${over > 0 ? `${formatHours(over)} more work than free time` : 'No spare time left'}${when(away(w))}`,
    };
  }
  const cap = weeks.findIndex((w) => w.overWorkCap);
  if (cap >= 0) {
    const w = weeks[cap];
    return {
      alarm: true,
      fix: { kind: 'cap', weekStart: w.weekStart },
      icon: 'alert',
      title: away(w) === 0 ? `${formatHours(w.offCampusH)} of shifts this week` : `${formatHours(w.offCampusH)} of shifts the week of ${day(w.weekStart)}`,
      detail: 'Your study permit allows 24 h off campus during classes.',
    };
  }
  const t = weeks.findIndex((w) => w.status === 'amber');
  if (t >= 0) {
    const now = away(weeks[t]) === 0;
    return {
      alarm: false,
      icon: 'tight',
      title: now ? 'This week is tight' : `A tight week is coming`,
      detail: now ? 'Nearly all your free time is spoken for' : `Week of ${day(weeks[t].weekStart)}${when(away(weeks[t]))}`,
    };
  }
  return { alarm: false, icon: 'check-circle', title: 'No heavy weeks in sight', detail: `All ${weeks.length} weeks ahead fit your free time` };
}
