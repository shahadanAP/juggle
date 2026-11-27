// Weekly completion and "on track" for the career-centre dashboard (FR-16) and buddy links (FR-19).
// Reads the saved UserState only; the workload maths itself comes from src/logic (computeWeeklyLoad).
import { DateTime } from 'luxon';
import { computeWeeklyLoad } from '../../../src/logic/index.js';
import type { ISODate, PlanBlock, PlannerInput, UserState } from '../../../src/types/index.js';

const DEFAULT_TZ = 'America/Edmonton';
/** PRD north star: at least 65% of last week's blocks done. */
export const ON_TRACK_COMPLETION = 0.65;

export function zoneOf(input: PlannerInput | undefined): string {
  const zone = input?.profile?.timezone;
  return zone && DateTime.now().setZone(zone).isValid ? zone : DEFAULT_TZ;
}

/** The Monday (local date) of the week containing `ms`. */
export function mondayOf(ms: number, zone: string): ISODate {
  return DateTime.fromMillis(ms, { zone }).startOf('week').toISODate()!;
}

/** [start, end) of the local week that starts on `monday`, in ms. */
export function weekRange(monday: ISODate, zone: string): { startMs: number; endMs: number } {
  const start = DateTime.fromISO(monday, { zone }).startOf('day');
  return { startMs: start.toMillis(), endMs: start.plus({ weeks: 1 }).toMillis() };
}

export function blocksInWeek(blocks: PlanBlock[], monday: ISODate, zone: string): PlanBlock[] {
  const { startMs, endMs } = weekRange(monday, zone);
  return blocks.filter((b) => {
    const t = Date.parse(b.start);
    return Number.isFinite(t) && t >= startMs && t < endMs;
  });
}

/**
 * 1 if the block is marked done or answered "done", 0.5 for "partly", otherwise 0. Only answers
 * given on or after the block's own day count (block ids are reused when a plan is rebuilt).
 */
export function blockShare(input: PlannerInput, block: PlanBlock, zone: string): number {
  if (block.done) return 1;
  const day = DateTime.fromISO(block.start, { zone }).toISODate() ?? '';
  const answers: string[] = [];
  for (const c of input.checkins ?? []) if (c.date >= day && c.results?.[block.id]) answers.push(c.results[block.id]);
  for (const r of input.weeklyReviews ?? []) {
    const weekEnd = DateTime.fromISO(r.weekStart).plus({ days: 6 }).toISODate() ?? '';
    if (weekEnd >= day && r.results?.[block.id]) answers.push(r.results[block.id]);
  }
  if (answers.includes('done')) return 1;
  if (answers.some((a) => a === 'partly' || a === 'partial')) return 0.5;
  return 0;
}

/** Share (0..1) of these blocks that got done, or null when there were none. */
export function completion(input: PlannerInput, blocks: PlanBlock[], zone: string): number | null {
  if (blocks.length === 0) return null;
  return blocks.reduce((sum, b) => sum + blockShare(input, b, zone), 0) / blocks.length;
}

/** A graded item or application whose deadline fell in [fromMs, toMs) and wasn't finished. */
export function missedDeadline(input: PlannerInput, fromMs: number, toMs: number): boolean {
  const inWindow = (iso: string | null | undefined) => {
    const t = iso ? Date.parse(iso) : NaN;
    return Number.isFinite(t) && t >= fromMs && t < toMs;
  };
  for (const course of input.courses ?? []) {
    for (const d of course.deliverables ?? []) if (d.status !== 'done' && !d.softDeadline && inWindow(d.due)) return true;
  }
  for (const a of input.applications ?? []) {
    if (!a.submittedAt && a.stage === 'researching' && inWindow(a.deadline)) return true;
  }
  return false;
}

/** Red (overloaded) weeks from the workload model; [] if the saved input can't be read. */
export function redWeeks(input: PlannerInput): ISODate[] {
  try {
    return computeWeeklyLoad(input)
      .filter((w) => w.status === 'red')
      .map((w) => w.weekStart);
  } catch {
    return [];
  }
}

/**
 * One member's line for cohortStats(): on track this week = at least 65% of last week's blocks done
 * (a week with nothing planned counts as done) and no deadline missed since last Monday.
 */
export function memberSummary(state: UserState, nowMs: number): { onTrack: boolean; crunchWeeks: ISODate[] } {
  const input = state.input;
  const zone = zoneOf(input);
  const thisMonday = mondayOf(nowMs, zone);
  const lastMonday = DateTime.fromISO(thisMonday, { zone }).minus({ weeks: 1 }).toISODate()!;
  const lastWeek = blocksInWeek(state.schedule?.blocks ?? [], lastMonday, zone);
  const done = completion(input, lastWeek, zone) ?? 1;
  const { startMs } = weekRange(lastMonday, zone);
  const onTrack = done >= ON_TRACK_COMPLETION && !missedDeadline(input, startMs, nowMs);
  return { onTrack, crunchWeeks: redWeeks(input) };
}

/**
 * What a buddy sees (FR-19): this week's completion so far, counting only blocks that have already
 * started. Early in the week, before any block has started, it shows last week instead.
 */
export function buddyWeek(state: UserState, nowMs: number): { weekStart: ISODate; completionPct: number } {
  const input = state.input;
  const zone = zoneOf(input);
  const blocks = state.schedule?.blocks ?? [];
  const thisMonday = mondayOf(nowMs, zone);
  const started = blocksInWeek(blocks, thisMonday, zone).filter((b) => Date.parse(b.start) <= nowMs);
  let weekStart = thisMonday;
  let share = completion(input, started, zone);
  if (share === null) {
    weekStart = DateTime.fromISO(thisMonday, { zone }).minus({ weeks: 1 }).toISODate()!;
    share = completion(input, blocksInWeek(blocks, weekStart, zone), zone);
    if (share === null) weekStart = thisMonday;
  }
  return { weekStart, completionPct: Math.round(100 * (share ?? 0)) };
}
