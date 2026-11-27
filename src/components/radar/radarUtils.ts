/** Small, display-only helpers for the Crunch Radar (no workload maths: that lives in src/logic). */
import { toLocalDate } from '../../lib/format';
import type { FixSuggestion, ISODate, PlannerInput, WeekLoad } from '../../types';

export type WeekTiming = 'past' | 'current' | 'upcoming';

export function weekTiming(weekStart: ISODate, currentWeekStart: ISODate): WeekTiming {
  if (weekStart < currentWeekStart) return 'past';
  if (weekStart === currentWeekStart) return 'current';
  return 'upcoming';
}

/** Titles of graded items due on each local date (for the same-day flags). */
export function dueItemsByDate(input: PlannerInput): Map<ISODate, string[]> {
  const tz = input.profile.timezone;
  const map = new Map<ISODate, string[]>();
  for (const course of input.courses) {
    for (const d of course.deliverables) {
      if (!d.due || d.status === 'done') continue;
      const day = toLocalDate(d.due, tz);
      const list = map.get(day) ?? [];
      list.push(`${course.code} ${d.title}`);
      map.set(day, list);
    }
  }
  return map;
}

/** Suggestions grouped by the red week they help. */
export function fixesByWeek(fixes: FixSuggestion[]): Map<ISODate, FixSuggestion[]> {
  const map = new Map<ISODate, FixSuggestion[]>();
  for (const f of fixes) {
    const list = map.get(f.weekStart) ?? [];
    list.push(f);
    map.set(f.weekStart, list);
  }
  return map;
}

export interface RadarSummaryData {
  /** Weeks from the current one to the end of term. */
  ahead: WeekLoad[];
  red: WeekLoad[];
  amber: WeekLoad[];
  estimated: number;
}

export function summarize(weeks: WeekLoad[], currentWeekStart: ISODate): RadarSummaryData {
  const ahead = weeks.filter((w) => w.weekStart >= currentWeekStart);
  return {
    ahead,
    red: ahead.filter((w) => w.status === 'red'),
    amber: ahead.filter((w) => w.status === 'amber'),
    estimated: ahead.filter((w) => w.confidence === 'estimated').length,
  };
}

export function plural(n: number, one: string, many: string = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

const URL_RE = /(https?:\/\/[^\s]+?)([.,;)]?)(?=\s|$)/g;

/** Splits a message into its text (URLs removed) and the URLs it contains. */
export function splitLinks(message: string): { text: string; urls: string[] } {
  const urls: string[] = [];
  const text = message
    .replace(URL_RE, (_m, url: string, trail: string) => {
      urls.push(url);
      return trail;
    })
    .replace(/\s+/g, ' ')
    .trim();
  return { text, urls };
}

/** The course a short item label belongs to ("FNCE 341 Midterm" → FNCE 341), by its code. Null for non-course items. */
export function courseForLabel<C extends { id: string; code: string }>(label: string, courses: C[]): C | null {
  const text = label.trim().toLowerCase();
  let best: C | null = null;
  for (const c of courses) {
    const code = c.code.trim().toLowerCase();
    if (code && (text === code || text.startsWith(`${code} `)) && (!best || code.length > best.code.length)) best = c;
  }
  return best;
}

/** Status → the strip colour in the summary (decorative; every week is listed with icon + word below). */
export const STRIP: Record<WeekLoad['status'], string> = {
  green: 'bg-ok/70',
  amber: 'bg-tight-line',
  red: 'bg-over',
};
