// Pure helpers for the Today screen: back-to-back sittings joined into runs, the hours the day
// ribbon covers, what to focus on, and how much of today's study is checked in as done.
import { DateTime } from 'luxon';
import { formatHours, formatTime } from '../../lib/format';
import type { ISODate, PlanBlock, PlannerInput } from '../../types';
import { examSittingsOn, sittingItem } from '../week/exams';
import { categoryOf, type Category } from '../week/category';
import type { WeekItem } from '../week/weekModel';
import type { CheckInAnswer } from './todayModel';

/** One stretch of the day spent on one thing: back-to-back sittings of the same task, joined. */
export interface Run {
  key: string;
  items: WeekItem[];
  category: Category;
  title: string;
  start: string;
  end: string;
}

const JOIN_GAP_MS = 30 * 60_000;

/** Items as runs, earliest first. Sittings of one thing at most 30 minutes apart become one run. */
export function mergeRuns(items: WeekItem[]): Run[] {
  const runs: Run[] = [];
  for (const item of [...items].sort((a, b) => Date.parse(a.start) - Date.parse(b.start))) {
    const category = categoryOf(item);
    const last = runs.at(-1);
    if (last && last.category === category && last.title === item.title && Date.parse(item.start) - Date.parse(last.end) <= JOIN_GAP_MS) {
      last.items.push(item);
      if (Date.parse(item.end) > Date.parse(last.end)) last.end = item.end;
    } else {
      runs.push({ key: item.id, items: [item], category, title: item.title, start: item.start, end: item.end });
    }
  }
  return runs;
}

/** The hours the ribbon shows, as epoch ms: 7 am to 10 pm, wider if something (or now) falls outside. */
export function dayRange(runs: Run[], date: ISODate, tz: string, now: string): { from: number; to: number } {
  const day = DateTime.fromISO(date, { zone: tz }).startOf('day');
  const hourOf = (ms: number) => (ms - day.toMillis()) / 3_600_000;
  const at = Date.parse(now);
  const nowHour = at >= day.toMillis() && at < day.plus({ days: 1 }).toMillis() ? [hourOf(at)] : [];
  const first = Math.min(7, ...nowHour.map(Math.floor), ...runs.map((r) => Math.floor(hourOf(Date.parse(r.start)))));
  const last = Math.max(22, ...nowHour.map((h) => Math.ceil(h + 0.01)), ...runs.map((r) => Math.ceil(hourOf(Date.parse(r.end)))));
  return { from: day.plus({ hours: Math.max(0, first) }).toMillis(), to: day.plus({ hours: Math.min(24, last) }).toMillis() };
}

/** The run to focus on: the one on now, else the next one; null once the day's plan is over. */
export function focusIndex(runs: Run[], now: string): number | null {
  const at = Date.parse(now);
  const i = runs.findIndex((r) => Date.parse(r.end) > at);
  return i === -1 ? null : i;
}

/** Overlapping runs get their own lane (greedy), so nothing on the ribbon hides another. */
export function lanesOf(runs: Run[]): { lane: number[]; count: number } {
  const ends: number[] = [];
  const lane = runs.map((r) => {
    const free = ends.findIndex((end) => end <= Date.parse(r.start));
    const i = free === -1 ? ends.length : free;
    ends[i] = Date.parse(r.end);
    return i;
  });
  return { lane, count: Math.max(1, ends.length) };
}

/**
 * Today's study and application time, and how much of it is checked in as done. A block counts only
 * when it is marked done or answered "done" ("partly" counts half). A block that is over but not
 * answered is never counted as done.
 */
export function studyProgress(blocks: PlanBlock[], answers: Record<string, CheckInAnswer>): { done: number; total: number; fraction: number } {
  let done = 0;
  let total = 0;
  for (const b of blocks) {
    const hours = (Date.parse(b.end) - Date.parse(b.start)) / 3_600_000;
    total += hours;
    if (b.done || answers[b.id] === 'done') done += hours;
    else if (answers[b.id] === 'partly') done += hours / 2;
  }
  return { done, total, fraction: total > 0 ? Math.min(1, done / total) : 0 };
}

/** Where an instant falls on the ribbon, 0..1 (clamped). */
export function position(ms: number, range: { from: number; to: number }): number {
  return Math.min(1, Math.max(0, (ms - range.from) / (range.to - range.from)));
}

/** Hours as a short number: 1.5, 6, 0.8. */
export function hoursNumber(hours: number): string {
  return String(Math.round(hours * 10) / 10);
}

/** "40 min", "1 h 10 min", "3 h" (rounded to the minute, at least 1 min). */
export function spanText(ms: number): string {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/** Stroke length to leave empty for a fraction of a ring with circumference `c`. */
export function ringOffset(fraction: number, c: number): number {
  return c * (1 - Math.min(1, Math.max(0, fraction)));
}

/** Blocks in a run that have started and have no answer yet (an unanswered block is never assumed done). */
export function unanswered(run: Run, answers: Record<string, CheckInAnswer>, now: string): number {
  return run.items.filter((i) => i.kind === 'block' && !i.block.done && !answers[i.block.id] && Date.parse(i.start) <= Date.parse(now)).length;
}

const READY_MS = 10 * 60_000;

/** Blocks in a run ready to check in: not answered, and over or ending within 10 minutes. */
export function readyToCheckIn(run: Run, answers: Record<string, CheckInAnswer>, now: string): number {
  const at = Date.parse(now) + READY_MS;
  return run.items.filter((i) => i.kind === 'block' && !i.block.done && !answers[i.block.id] && Date.parse(i.end) <= at).length;
}

/** Home's one line on today's study: "6 h planned · first at 3:30 pm" until a block has ended, then "1.5 of 6 h study done". */
export function studyLine(blocks: PlanBlock[], answers: Record<string, CheckInAnswer>, now: string, tz: string): string | null {
  if (blocks.length === 0) return null;
  const { done, total } = studyProgress(blocks, answers);
  if (!blocks.some((b) => Date.parse(b.end) <= Date.parse(now))) return `${formatHours(total)} planned · first at ${formatTime(blocks[0].start, tz)}`;
  return `${hoursNumber(done)} of ${hoursNumber(total)} h study done`;
}

/** A day's items plus its exam sittings (midterms and finals, drawn as the time spent writing them), by start. */
export function withSittings(items: WeekItem[], input: PlannerInput, date: ISODate): WeekItem[] {
  return [...items, ...examSittingsOn(input, date).map(sittingItem)].sort((a, b) => a.start.localeCompare(b.start));
}
