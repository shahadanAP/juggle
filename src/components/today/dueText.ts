import { DateTime } from 'luxon';
import { EXAM_SITTING_MIN } from '../../logic/exams';

/** How long until a deadline, in calm words: "in 40 min", "in 4 h" (to the nearest hour), or that its time has passed. */
export function timeLeft(due: string, now: string): string {
  const minutes = Math.floor((Date.parse(due) - Date.parse(now)) / 60_000);
  if (minutes < 0) return 'Time has passed';
  if (minutes < 60) return `in ${minutes} min`;
  return `in ${Math.max(1, Math.round(minutes / 60))} h`;
}

const SOON_MS = 3 * 3_600_000;

/**
 * A deadline today as a badge: its words, and how loud. Solid red only when it is under 3 hours away;
 * an end-of-day deadline further off just says "Tonight".
 */
export function dueBadge(due: string, now: string, tz: string, exam = false): { text: string; tone: 'passed' | 'soon' | 'today' | 'writing' } {
  const ms = Date.parse(due) - Date.parse(now);
  // An exam's due time is when the sitting starts: it is being written, then it's done.
  if (exam && ms <= 0) return -ms < EXAM_SITTING_MIN * 60_000 ? { text: 'Writing now', tone: 'writing' } : { text: 'Done', tone: 'passed' };
  if (ms < 0) return { text: 'Passed', tone: 'passed' };
  if (ms < SOON_MS) return { text: timeLeft(due, now), tone: 'soon' };
  const local = DateTime.fromISO(due, { zone: tz });
  return { text: local.hour === 23 && local.minute >= 59 ? 'Tonight' : timeLeft(due, now), tone: 'today' };
}

export const BADGE_TONE = {
  passed: 'bg-paper-sunk text-ink-soft',
  soon: 'bg-due-now text-due-now-ink',
  today: 'border border-over-line bg-over-bg text-over',
  writing: 'bg-brand-700 text-white',
} as const;
