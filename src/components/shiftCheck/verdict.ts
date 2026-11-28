/**
 * "Can I take this shift?" (ROADMAP §1). The verdict is plain code: a shift either clashes with
 * something that can't move (No), puts the week or a deadline at risk (Risky), moves study time
 * (Yes, but) or simply fits (Yes). The AI only reads the manager's text; it never decides.
 */
import { DateTime } from 'luxon';
import { computeWeeklyLoad, rebalance, buildPlanSchedule } from '../../lib/engine';
import { formatDate, formatHours, formatTime, formatTimeRange } from '../../lib/format';
import { EXAM_SITTING_MIN } from '../../logic/exams';
import { protectedIn } from '../../logic/limits';
import { addDays, dayInWeek, instantAt, isBreakWeek, mondayOf, occursInWeek, weekNumberOf } from '../../logic/time';
import type { ChangeEvent, ISODate, ISODateTime, PlannerInput, RebalanceDiff, RebalanceResult, ScheduleResult, Shift, WeekLoad, WeeklySlot } from '../../types';
import { tzOf, weekHasConfirmedShifts } from '../week/weekModel';

export type VerdictLevel = 'yes' | 'yes_but' | 'risky' | 'no';

export interface Verdict {
  level: VerdictLevel;
  /** Plain sentences, the deciding ones first. */
  reasons: string[];
}

/** What the plan would look like with the shift: the shift's week before and after, and what moves. */
export interface ShiftSim {
  before: WeekLoad[];
  after: WeekLoad[];
  diff: RebalanceDiff;
  /** Study hours that no longer fit anywhere because of the shift. */
  unplacedH: number;
  /** Study planned during the shift, which has to move: hours per block title. */
  displaced: { title: string; hours: number }[];
}

/** Off-campus hours allowed in a week while classes are on (IRCC, unchanged in 2026). */
export const WORK_CAP_H = 24;

const ms = (t: ISODateTime) => DateTime.fromISO(t).toMillis();
const DAY_MS = 86_400_000;

interface Busy {
  startMs: number;
  endMs: number;
  text: string;
}

const overlaps = (a: { startMs: number; endMs: number }, b: { startMs: number; endMs: number }) => a.startMs < b.endMs && b.startMs < a.endMs;

/** The local Monday of the week a shift starts in. */
export function shiftWeek(shift: Shift, tz: string): ISODate {
  return mondayOf(DateTime.fromISO(shift.start, { zone: tz }).toISODate() as ISODate);
}

function slotOn(date: ISODate, slot: WeeklySlot, tz: string) {
  const endDate = slot.end < slot.start ? addDays(date, 1) : date;
  return { startMs: instantAt(date, slot.start, tz), endMs: instantAt(endDate, slot.end, tz) };
}

/** Everything a shift may never overlap, around the shift's own week. */
function fixedTimes(input: PlannerInput, shift: Shift): Busy[] {
  const tz = tzOf(input);
  const week = shiftWeek(shift, tz);
  const out: Busy[] = [];
  // The week before too, for a Sunday-night slot running past midnight.
  for (const w of [addDays(week, -7), week, addDays(week, 7)]) {
    const n = weekNumberOf(input, w);
    const inTerm = w >= mondayOf(input.semesterStart) && w <= mondayOf(input.semesterEnd) && !isBreakWeek(input, w);
    if (inTerm) {
      for (const c of input.courses) {
        for (const m of c.classMeetings) {
          if (!occursInWeek(m, n)) continue;
          const at = slotOn(dayInWeek(w, m.day), m, tz);
          out.push({ ...at, text: `It overlaps your ${c.code} class (${formatTimeRange(new Date(at.startMs).toISOString(), new Date(at.endMs).toISOString(), tz)}).` });
        }
      }
    }
    for (const p of protectedIn(input, w)) {
      if (!occursInWeek(p, n)) continue;
      out.push({ ...slotOn(dayInWeek(w, p.day), p, tz), text: `It overlaps ${p.label}, which you protected.` });
    }
  }
  for (const c of input.courses) {
    for (const d of c.deliverables) {
      if (d.status !== 'scheduled' || !d.due || (d.type !== 'midterm' && d.type !== 'final')) continue;
      const startMs = ms(d.due);
      if (!Number.isFinite(startMs)) continue;
      out.push({ startMs, endMs: startMs + EXAM_SITTING_MIN * 60_000, text: `It overlaps your ${c.code} ${d.title} (${formatDate(d.due, tz)}, ${formatTime(d.due, tz)}).` });
    }
  }
  for (const s of input.shifts) {
    if (s.id === shift.id) continue;
    out.push({ startMs: ms(s.start), endMs: ms(s.end), text: `You're already working ${s.jobLabel} then (${formatTimeRange(s.start, s.end, tz)}).` });
  }
  for (const e of input.oneOffEvents) {
    out.push({ startMs: ms(e.start), endMs: ms(e.end), text: `It overlaps ${e.title} (${formatTimeRange(e.start, e.end, tz)}).` });
  }
  return out;
}

/** The clashes that make a shift a hard No, without simulating anything. */
export function clashes(input: PlannerInput, shift: Shift): string[] {
  const span = { startMs: ms(shift.start), endMs: ms(shift.end) };
  return [...new Set(fixedTimes(input, shift).filter((b) => overlaps(b, span)).map((b) => b.text))];
}

/** Graded items due from the shift's start to a day after it ends. */
function deadlinesNear(input: PlannerInput, shift: Shift): string[] {
  const tz = tzOf(input);
  const from = ms(shift.start);
  const to = ms(shift.end) + DAY_MS;
  return input.courses.flatMap((c) =>
    c.deliverables
      .filter((d) => d.due && d.status !== 'done' && d.weightPct > 0 && ms(d.due) >= from && ms(d.due) <= to)
      .map((d) => `${c.code} ${d.title} is due within a day of it (${formatDate(d.due as string, tz)}, ${formatTime(d.due as string, tz)}).`),
  );
}

const weekOf = (weeks: WeekLoad[], weekStart: ISODate) => weeks.find((w) => w.weekStart === weekStart) ?? null;

/** Study planned during the shift (not done yet), as hours per title. */
export function displacedBy(schedule: ScheduleResult | null, shift: Shift): { title: string; hours: number }[] {
  const span = { startMs: ms(shift.start), endMs: ms(shift.end) };
  const byTitle = new Map<string, number>();
  for (const b of schedule?.blocks ?? []) {
    const at = { startMs: ms(b.start), endMs: ms(b.end) };
    if (b.done || !overlaps(at, span)) continue;
    const h = (Math.min(at.endMs, span.endMs) - Math.max(at.startMs, span.startMs)) / 3_600_000;
    byTitle.set(b.title, (byTitle.get(b.title) ?? 0) + h);
  }
  return [...byTitle].map(([title, hours]) => ({ title, hours }));
}

/** "A", "A and B", "A, B and 2 more" */
function titles(list: string[]): string {
  if (list.length <= 2) return list.join(' and ');
  return `${list.slice(0, 2).join(', ')} and ${list.length - 2} more`;
}

/** Only the changes in the shift's week: the rest of a replan is noise for this question. */
export function weekDiff(diff: RebalanceDiff, shift: Shift, tz: string): RebalanceDiff {
  const week = shiftWeek(shift, tz);
  const inWeek = (t: ISODateTime) => mondayOf(DateTime.fromISO(t, { zone: tz }).toISODate() as ISODate) === week;
  return {
    ...diff,
    moved: diff.moved.filter((m) => inWeek(m.from.start) || inWeek(m.to.start)),
    added: diff.added.filter((b) => inWeek(b.start)),
    removed: diff.removed.filter((b) => inWeek(b.start)),
  };
}

/** The verdict, from the shift, the plan and what the plan would look like with it. */
export function verdict(shift: Shift, input: PlannerInput, sim: ShiftSim): Verdict {
  const tz = tzOf(input);
  const week = shiftWeek(shift, tz);
  const before = weekOf(sim.before, week);
  const after = weekOf(sim.after, week);

  const no = clashes(input, shift);
  if (shift.offCampus && after?.overWorkCap) {
    no.push(`It takes your off-campus work to ${formatHours(after.offCampusH)} that week, over the ${WORK_CAP_H} h limit for international students while classes are on.`);
  }

  const risky: string[] = [];
  if (after?.status === 'red') {
    risky.push(before?.status === 'red' ? 'That week is already overloaded, and this adds to it.' : 'That week would turn overloaded: more work than free time.');
  }
  if (sim.unplacedH > 0.01) risky.push(`${formatHours(sim.unplacedH)} of study wouldn't fit anywhere before it's due.`);
  risky.push(...deadlinesNear(input, shift));

  const moved = sim.displaced.length > 0;
  const info: string[] = [];
  if (moved) {
    const h = sim.displaced.reduce((sum, d) => sum + d.hours, 0);
    info.push(`It moves ${formatHours(h)} of study planned then (${titles(sim.displaced.map((d) => d.title))}) to other times.`);
  }
  if (after && after.status === 'amber' && before?.status === 'green') info.push('The week gets tight, but it still fits.');

  if (no.length > 0) return { level: 'no', reasons: [...no, ...risky] };
  if (risky.length > 0) return { level: 'risky', reasons: [...risky, ...info] };
  if (moved) return { level: 'yes_but', reasons: [...info, 'The week stays on track.'] };
  return { level: 'yes', reasons: ['It fits. Nothing in your plan moves.', ...info] };
}

/** The change "Take it" applies. Marked confirmed only when its week already has the real roster, so the usual shifts still count otherwise. */
export function shiftChange(input: PlannerInput, shift: Shift): ChangeEvent {
  const confirmed = weekHasConfirmedShifts(input, shiftWeek(shift, tzOf(input)));
  return { type: 'add_shift', shift: { ...shift, confirmed } };
}

const unplacedSum = (s: ScheduleResult | null) => (s?.unplaced ?? []).reduce((sum, u) => sum + u.hours, 0);

/** Tries the shift on the plan without saving anything. Throws when the scheduler fails. */
export function simulate(input: PlannerInput, schedule: ScheduleResult | null, shift: Shift, now: ISODateTime): ShiftSim & { result: RebalanceResult } {
  const current = schedule ?? buildPlanSchedule(input, { from: now });
  const tried = rebalance(input, current, shiftChange(input, shift), now);
  return {
    before: computeWeeklyLoad(input),
    after: computeWeeklyLoad(tried.input),
    diff: weekDiff(tried.result.diff, shift, tzOf(input)),
    unplacedH: Math.max(0, unplacedSum(tried.result.schedule) - unplacedSum(current)),
    displaced: displacedBy(current, shift),
    result: tried.result,
  };
}

export interface Alternative {
  shift: Shift;
  verdict: Verdict;
}

/**
 * Up to `count` other times in the same week that are a Yes: the same length, at the job's usual
 * start times and at the asked start time on the other days. Falls back to "Yes, but" times, then
 * to Risky ones (in a week that is already overloaded, every time is), but never a clash.
 */
export function alternatives(input: PlannerInput, schedule: ScheduleResult | null, shift: Shift, now: ISODateTime, count = 2): Alternative[] {
  const tz = tzOf(input);
  const week = shiftWeek(shift, tz);
  const lengthMs = ms(shift.end) - ms(shift.start);
  const asked = DateTime.fromISO(shift.start, { zone: tz }).toFormat('HH:mm');
  const starts = [...new Set([...input.shiftPatterns.filter((p) => p.jobLabel === shift.jobLabel).map((p) => p.start), asked])].sort();
  const candidates: Shift[] = [];
  for (let i = 0; i < 7; i++) {
    const date = addDays(week, i);
    for (const time of starts) {
      const startMs = instantAt(date, time, tz);
      if (startMs === ms(shift.start) || startMs < ms(now)) continue;
      candidates.push({ ...shift, id: `${shift.id}-alt-${date}-${time.replace(':', '')}`, start: new Date(startMs).toISOString(), end: new Date(startMs + lengthMs).toISOString() });
    }
  }
  const yes: Alternative[] = [];
  const maybe: Alternative[] = [];
  const risky: Alternative[] = [];
  for (const c of candidates) {
    if (yes.length >= count) break;
    if (clashes(input, c).length > 0) continue;
    const v = verdict(c, input, simulate(input, schedule, c, now));
    if (v.level === 'yes') yes.push({ shift: c, verdict: v });
    else if (v.level === 'yes_but') maybe.push({ shift: c, verdict: v });
    else if (v.level === 'risky') risky.push({ shift: c, verdict: v });
  }
  return [...yes, ...maybe, ...risky].slice(0, count);
}
