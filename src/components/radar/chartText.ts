// The semester chart in words: dates, and each week's accessible name.
import { DateTime } from 'luxon';
import { formatHours, formatPercent, formatWeekRange } from '../../lib/format';
import { STATUS_WORD } from '../../lib/status';
import type { SemesterWeek } from './semesterModel';

export const shortDay = (date: string, format = 'LLL d') => DateTime.fromISO(date).toFormat(format, { locale: 'en-US' });

export const dueName = (d: SemesterWeek['due'][number]) => (d.kind === 'application' ? `${d.code} application` : `${d.code} ${d.title}`);

export function weekName(w: SemesterWeek): string {
  const parts = [
    `Week ${w.weekNumber}, ${formatWeekRange(w.weekStart)}`,
    w.timing === 'current' ? 'this week' : w.timing === 'past' ? 'past' : null,
    w.isBreak ? 'break week' : null,
    `${STATUS_WORD[w.status].toLowerCase()}, ${formatPercent(w.load)} of free time`,
    `${formatHours(w.demandH)} of work, ${formatHours(w.capacityH)} free`,
    w.overWorkCap ? 'over the 24 h work limit' : null,
    w.due.length > 0 ? `due: ${w.due.map(dueName).join(', ')}` : 'nothing due',
  ];
  return parts.filter(Boolean).join('. ');
}
