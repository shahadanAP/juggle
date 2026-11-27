// Short words for the Today card: when the next thing starts, and its title without the course code.
import { DateTime } from 'luxon';
import type { WeekItem } from '../week/weekModel';

/** "now", "in 25 min", "in 2 h", or "at 8 pm" when it's further away. */
export function whenText(item: WeekItem, now: string, tz: string): string {
  const start = Date.parse(item.start);
  const nowMs = Date.parse(now);
  if (start <= nowMs) return 'On now';
  const minutes = Math.round((start - nowMs) / 60_000);
  if (minutes < 60) return `In ${Math.max(1, minutes)} min`;
  if (minutes < 180) return `In ${Math.round(minutes / 60)} h`;
  return `At ${DateTime.fromISO(item.start, { zone: tz }).toFormat('h:mm a').replace(':00', '').toLowerCase()}`;
}

/** "weekly coursework" → "Weekly coursework" (titles lose their course code, and with it the capital). */
export function capFirst(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The course code is shown in its own chip, so the title doesn't repeat it. */
export function shortTitle(item: WeekItem, code: string | undefined): string {
  return code && item.title.startsWith(`${code} `) ? capFirst(item.title.slice(code.length + 1)) : item.title;
}
