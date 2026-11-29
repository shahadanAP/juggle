import type { ExtractedRoster, Weekday } from '../../types';
import { blankShift, type ShiftRow } from './model';

const DAYS: Weekday[] = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

/** The read shifts as a usual week: one row per weekday and time, in weekday order. Pure. */
export function usualWeekFromRoster(read: ExtractedRoster, weekStart: string, jobLabel: string): ShiftRow[] {
  const monday = Date.parse(`${weekStart}T00:00:00Z`);
  const seen = new Set<string>();
  const rows: ShiftRow[] = [];
  for (const s of read.shifts) {
    const offset = Math.round((Date.parse(`${s.date}T00:00:00Z`) - monday) / 86_400_000);
    const day = DAYS[((offset % 7) + 7) % 7];
    const key = `${day}|${s.start}|${s.end}`;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push({ ...blankShift(jobLabel), day, start: s.start, end: s.end });
  }
  return rows.sort((a, b) => DAYS.indexOf(a.day) - DAYS.indexOf(b.day) || a.start.localeCompare(b.start));
}
