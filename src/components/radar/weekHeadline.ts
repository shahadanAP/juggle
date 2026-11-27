// The plain-words answer to "is a heavy week coming?", worked out from the weekly forecast.
import { DateTime } from 'luxon';
import { formatHours } from '../../lib/format';
import type { WeekLoad } from '../../types';
import type { IconName } from '../ui';

export interface WeekHeadline {
  alarm: boolean; // something needs action
  /** What the action is for: an overloaded week has fixes; too many work hours means asking to swap a shift. */
  fix?: { kind: 'overload' | 'cap'; weekStart: string };
  icon: IconName;
  title: string;
  detail: string;
}

const day = (weekStart: string) => DateTime.fromISO(weekStart).toFormat('LLL d', { locale: 'en-US' });
const when = (i: number) => (i === 0 ? '' : ` · in ${i} ${i === 1 ? 'week' : 'weeks'}`);

/** `weeks` start with this week. The first overloaded week wins, then the work limit, then a tight week. */
export function weekHeadline(weeks: WeekLoad[]): WeekHeadline {
  const i = weeks.findIndex((w) => w.status === 'red');
  if (i >= 0) {
    const w = weeks[i];
    const over = w.demandH - w.capacityH;
    return {
      alarm: true,
      fix: { kind: 'overload', weekStart: w.weekStart },
      icon: 'alert',
      title: i === 0 ? 'This week is overloaded' : `Week of ${day(w.weekStart)} looks overloaded`,
      detail: `${over > 0 ? `${formatHours(over)} more work than free time` : 'No spare time left'}${when(i)}`,
    };
  }
  const cap = weeks.findIndex((w) => w.overWorkCap);
  if (cap >= 0) {
    const w = weeks[cap];
    return {
      alarm: true,
      fix: { kind: 'cap', weekStart: w.weekStart },
      icon: 'alert',
      title: cap === 0 ? 'Work is over 24 h this week' : `Work goes over 24 h the week of ${day(w.weekStart)}`,
      detail: `${formatHours(w.offCampusH)} off campus${when(cap)}`,
    };
  }
  const t = weeks.findIndex((w) => w.status === 'amber');
  if (t >= 0) {
    return {
      alarm: false,
      icon: 'tight',
      title: t === 0 ? 'This week is tight' : `A tight week is coming`,
      detail: `${t === 0 ? '' : `Week of ${day(weeks[t].weekStart)}`}${t === 0 ? 'Nearly all your free time is spoken for' : when(t)}`,
    };
  }
  return { alarm: false, icon: 'check-circle', title: 'No heavy weeks in sight', detail: `All ${weeks.length} weeks ahead fit your free time` };
}
