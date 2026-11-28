// "Make room" in words: what a suggestion changes, in the student's terms.
import { DateTime } from 'luxon';
import type { RoomCost, RoomPlan } from '../../../logic';
import { formatHours } from '../../../lib/format';
import type { HHMM } from '../../../types';

export const PLAN_NAME: Record<RoomPlan['id'], string> = {
  most: 'Fits the most',
  light: 'Lightest touch',
  no_personal: 'Keeps your own time',
  unlocked: 'Uses what you unlocked',
};

const clock = (time: HHMM) => {
  const t = DateTime.fromFormat(time, 'HH:mm', { locale: 'en-US' });
  return t.toFormat(t.minute === 0 ? 'h a' : 'h:mm a', { locale: 'en-US' }).toLowerCase();
};

const WEEKDAY: Record<string, string> = { MON: 'Mon', TUE: 'Tue', WED: 'Wed', THU: 'Thu', FRI: 'Fri', SAT: 'Sat', SUN: 'Sun' };

export function costText(cost: RoomCost): string {
  switch (cost.kind) {
    case 'extra_study':
      return `Study ${formatHours(cost.hours)} over your daily limit`;
    case 'outside_hours':
      return `Study ${formatHours(cost.hours)} earlier or later than usual`;
    case 'free_time':
      return `Use ${formatHours(cost.hours)} of your free time`;
    case 'move_protected': {
      const week = DateTime.fromISO(cost.move.weekStart).toFormat('LLL d', { locale: 'en-US' });
      return `Move ${cost.label} to ${WEEKDAY[cost.move.day]} ${clock(cost.move.start)} – ${clock(cost.move.end)}, week of ${week}`;
    }
  }
}
