// Independent checks for the scheduler guarantees (docs/tasks/william.md Task 3).
// Every check returns a list of human-readable violations; an empty list means it holds.
// Rules come from docs/tasks/abdul.md (Tasks 1, 2 and 4). Nothing here imports src/logic.
import { DateTime } from 'luxon';
import type { HHMM, PlanBlock, PlannerInput, ScheduleResult, Weekday, WeeklySlot } from '../../src/types';

const DAYS: Weekday[] = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
const EPS_H = 1e-6;

export interface Interval {
  start: number; // epoch ms
  end: number;
  what: string;
}

const ms = (iso: string) => DateTime.fromISO(iso, { zone: 'utc' }).toMillis();
const mins = (t: HHMM) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const fmt = (t: number, zone: string) => DateTime.fromMillis(t, { zone }).toFormat('ccc yyyy-LL-dd HH:mm');
const overlaps = (a: { start: number; end: number }, b: { start: number; end: number }) => a.start < b.end && b.start < a.end;
const blockIv = (b: PlanBlock) => ({ start: ms(b.start), end: ms(b.end) });
const hours = (b: PlanBlock) => (ms(b.end) - ms(b.start)) / 3_600_000;

function termWeeks(input: PlannerInput) {
  const zone = input.profile.timezone;
  const first = DateTime.fromISO(input.semesterStart, { zone }).startOf('day');
  const lastDay = DateTime.fromISO(input.semesterEnd, { zone }).startOf('day');
  const weeks: { n: number; start: DateTime; isBreak: boolean }[] = [];
  for (let w = first, n = 1; w <= lastDay; w = w.plus({ weeks: 1 }), n++) {
    weeks.push({ n, start: w, isBreak: input.breakWeeks.includes(w.toISODate() as string) });
  }
  return weeks;
}

/** [start, end) of a weekly slot on a given local date; ends past midnight roll to the next day. */
function slotOn(date: DateTime, s: { start: HHMM; end: HHMM }) {
  // Set wall-clock time (not "midnight + N minutes") so 23- and 25-hour DST days stay correct.
  const at = (d: DateTime, t: HHMM) => d.set({ hour: Number(t.slice(0, 2)), minute: Number(t.slice(3, 5)), second: 0, millisecond: 0 });
  const start = at(date, s.start);
  const endDay = mins(s.end) <= mins(s.start) ? date.plus({ days: 1 }) : date;
  return { start: start.toMillis(), end: at(endDay, s.end).toMillis() };
}

/** Expands weekly slots over the term: biweekly only in odd weeks (week 1, 3, 5...). */
function expandSlots(input: PlannerInput, slots: WeeklySlot[], label: (s: WeeklySlot) => string, skipWeek: (w: { n: number; isBreak: boolean; start: DateTime }) => boolean) {
  const out: Interval[] = [];
  for (const w of termWeeks(input)) {
    if (skipWeek(w)) continue;
    for (const s of slots) {
      if (s.recurrence === 'biweekly' && w.n % 2 === 0) continue;
      const date = w.start.plus({ days: DAYS.indexOf(s.day) });
      out.push({ ...slotOn(date, s), what: label(s) });
    }
  }
  return out;
}

export function sleepIntervals(input: PlannerInput): Interval[] {
  const zone = input.profile.timezone;
  const out: Interval[] = [];
  const weeks = termWeeks(input);
  const first = weeks[0].start.minus({ days: 1 });
  const last = weeks[weeks.length - 1].start.plus({ days: 7 });
  for (let d = first; d <= last; d = d.plus({ days: 1 })) {
    out.push({ ...slotOn(d.setZone(zone), { start: input.profile.sleepStart, end: input.profile.sleepEnd }), what: 'sleep' });
  }
  return out;
}

export function protectedIntervals(input: PlannerInput): Interval[] {
  return expandSlots(input, input.protectedBlocks, (s) => `protected "${(s as { label?: string }).label ?? ''}"`, () => false);
}

/** Everything a study block may never overlap: sleep, classes, shifts, protected time, one-off events. */
export function busyIntervals(input: PlannerInput): Interval[] {
  const zone = input.profile.timezone;
  const classes = input.courses.flatMap((c) =>
    expandSlots(input, c.classMeetings, () => `${c.code} class`, (w) => w.isBreak),
  );
  // Confirmed shifts replace the usual pattern for their week.
  const weekOf = (iso: string) => DateTime.fromISO(iso, { zone: 'utc' }).setZone(zone).startOf('week').toISODate();
  const confirmedWeeks = new Set(input.shifts.filter((s) => s.confirmed).map((s) => weekOf(s.start)));
  const patternShifts = expandSlots(
    input,
    input.shiftPatterns,
    (s) => `${(s as { jobLabel?: string }).jobLabel ?? 'job'} shift (pattern)`,
    (w) => confirmedWeeks.has(w.start.toISODate()),
  );
  const shifts = input.shifts
    .filter((s) => s.confirmed || !confirmedWeeks.has(weekOf(s.start)))
    .map((s) => ({ start: ms(s.start), end: ms(s.end), what: `${s.jobLabel} shift` }));
  const events = input.oneOffEvents.map((e) => ({ start: ms(e.start), end: ms(e.end), what: `event "${e.title}"` }));
  return [...sleepIntervals(input), ...classes, ...patternShifts, ...shifts, ...protectedIntervals(input), ...events];
}

// ---------- expected tasks (docs/tasks/abdul.md Task 1 + Task 2) ----------

const D = { easy: 0.8, normal: 1.0, hard: 1.3 } as const;
const T = { A: 1.2, B: 1.0, C: 0.8 } as const;
const BASE = { quiz: 1, assignment: 2, case_report: 4, project: 6, midterm: 4, final: 5 } as const;

export interface ExpectedTask {
  taskId: string;
  hours: number; // raw hours before any rounding
  due: number; // epoch ms the work must be finished by
  required: boolean; // false = the spec is ambiguous about whether this task exists (only checked if present)
}

export function expectedTasks(input: PlannerInput): ExpectedTask[] {
  const zone = input.profile.timezone;
  const P = (k: keyof NonNullable<PlannerInput['pace']>) => input.pace[k] ?? 1;
  const semesterEndMs = DateTime.fromISO(input.semesterEnd, { zone }).endOf('day').toMillis();
  const out: ExpectedTask[] = [];

  for (const c of input.courses) {
    for (const d of c.deliverables) {
      if (d.status === 'done') continue;
      if (d.due === null && d.status !== 'TBA') continue; // e.g. participation: never scheduled
      const W = Math.min(3, Math.max(0.5, d.weightPct / 15));
      const prep = BASE[d.type] * W * D[c.difficulty] * T[c.targetBand] * P(d.type) * ((d.userSharePct ?? 100) / 100);
      out.push({ taskId: `prep:${d.id}`, hours: prep, due: d.due === null ? semesterEndMs : ms(d.due), required: true });
    }
    for (const w of termWeeks(input)) {
      const h = c.credits * 0.55 * D[c.difficulty] * T[c.targetBand] * P('upkeep') * (w.isBreak ? 0.3 : 1);
      out.push({ taskId: `upkeep:${c.id}:${w.start.toISODate()}`, hours: h, due: w.start.plus({ weeks: 1 }).toMillis(), required: true });
    }
  }
  for (const a of input.applications) {
    if (['applied', 'offer', 'rejected'].includes(a.stage) || a.submittedAt) continue;
    out.push({ taskId: `app:${a.id}`, hours: a.hours * P('application'), due: ms(a.deadline), required: true });
  }
  const career = input.goals.find((g) => g.type === 'career');
  if (career) {
    for (const w of termWeeks(input)) {
      if ((w.start.toISODate() as string) > career.endDate) continue;
      // Whether the week containing endDate gets a buffer is not pinned down, so it's optional.
      const containsEnd = (w.start.plus({ days: 6 }).toISODate() as string) >= career.endDate;
      out.push({ taskId: `buffer:${w.start.toISODate()}`, hours: 3, due: w.start.plus({ weeks: 1 }).toMillis(), required: !containsEnd });
    }
  }
  return out;
}

// ---------- the invariants ----------

/** (1) No block overlaps sleep, classes, shifts, protected time, events or another block. */
export function checkNoOverlap(input: PlannerInput, r: ScheduleResult): string[] {
  const zone = input.profile.timezone;
  const busy = busyIntervals(input);
  const v: string[] = [];
  for (const b of r.blocks) {
    const iv = blockIv(b);
    const hit = busy.find((x) => overlaps(iv, x));
    if (hit) v.push(`${b.id} (${fmt(iv.start, zone)}–${fmt(iv.end, zone)}) overlaps ${hit.what} (${fmt(hit.start, zone)}–${fmt(hit.end, zone)})`);
  }
  const sorted = [...r.blocks].sort((a, b) => ms(a.start) - ms(b.start));
  for (let i = 1; i < sorted.length; i++) {
    if (ms(sorted[i].start) < ms(sorted[i - 1].end)) v.push(`${sorted[i - 1].id} overlaps ${sorted[i].id}`);
  }
  return v;
}

/** (2) Protected time is never used. */
export function checkProtected(input: PlannerInput, r: ScheduleResult): string[] {
  const prot = protectedIntervals(input);
  return r.blocks.filter((b) => prot.some((p) => overlaps(blockIv(b), p))).map((b) => `${b.id} uses protected time`);
}

/** (4) Placed + unplaced hours = total task hours (allowing rounding up to whole hours / chunk sizes). */
export function checkHoursAccounted(input: PlannerInput, r: ScheduleResult, roundingSlackH = 1.5): string[] {
  const placed = new Map<string, number>();
  for (const b of r.blocks) placed.set(b.taskId, (placed.get(b.taskId) ?? 0) + hours(b));
  for (const u of r.unplaced) placed.set(u.taskId, (placed.get(u.taskId) ?? 0) + u.hours);
  const v: string[] = [];
  const expected = expectedTasks(input);
  const known = new Set(expected.map((t) => t.taskId));
  for (const t of expected) {
    const got = placed.get(t.taskId);
    if (got === undefined) {
      if (t.required && t.hours > EPS_H) v.push(`${t.taskId}: ${t.hours.toFixed(2)} h of work is neither placed nor unplaced (dropped silently)`);
      continue;
    }
    if (got < t.hours - EPS_H) v.push(`${t.taskId}: only ${got} h placed + unplaced, needs ${t.hours.toFixed(2)} h`);
    if (got > t.hours + roundingSlackH + EPS_H) v.push(`${t.taskId}: ${got} h placed + unplaced, expected about ${t.hours.toFixed(2)} h`);
  }
  for (const id of placed.keys()) if (!known.has(id)) v.push(`${id}: task not derived from the input`);
  return v;
}

/** (5) Every block ends by its task's due time. */
export function checkDue(input: PlannerInput, r: ScheduleResult): string[] {
  const zone = input.profile.timezone;
  const due = new Map(expectedTasks(input).map((t) => [t.taskId, t.due]));
  const v: string[] = [];
  for (const b of r.blocks) {
    const d = due.get(b.taskId);
    if (d === undefined) continue; // reported by checkHoursAccounted
    if (ms(b.end) > d) v.push(`${b.id} ends ${fmt(ms(b.end), zone)}, after its due time ${fmt(d, zone)}`);
  }
  return v;
}

/** Blocks never start before opts.from. */
export function checkFrom(r: ScheduleResult, from: string): string[] {
  return r.blocks.filter((b) => ms(b.start) < ms(from)).map((b) => `${b.id} starts before opts.from`);
}

/** (6) Study hours per local day never exceed profile.maxFlexHoursPerDay. */
export function checkDailyCap(input: PlannerInput, r: ScheduleResult): string[] {
  const zone = input.profile.timezone;
  const perDay = new Map<string, number>();
  for (const b of r.blocks) {
    const day = DateTime.fromISO(b.start, { zone: 'utc' }).setZone(zone).toISODate() as string;
    perDay.set(day, (perDay.get(day) ?? 0) + hours(b));
  }
  return [...perDay].filter(([, h]) => h > input.profile.maxFlexHoursPerDay + EPS_H)
    .map(([day, h]) => `${day}: ${h} h of study blocks, cap is ${input.profile.maxFlexHoursPerDay} h`);
}

/** (7) Blocks sit inside preferred study hours (same local day, start >= preferred start, end <= preferred end). */
export function checkPreferredHours(input: PlannerInput, r: ScheduleResult): string[] {
  const zone = input.profile.timezone;
  const lo = mins(input.profile.preferredStudyStart);
  const hi = mins(input.profile.preferredStudyEnd);
  const v: string[] = [];
  for (const b of r.blocks) {
    const s = DateTime.fromISO(b.start, { zone: 'utc' }).setZone(zone);
    const e = DateTime.fromISO(b.end, { zone: 'utc' }).setZone(zone);
    const sameDay = s.toISODate() === e.toISODate();
    const sm = s.hour * 60 + s.minute;
    const em = e.hour * 60 + e.minute;
    if (!sameDay || sm < lo || em > hi) v.push(`${b.id} (${s.toFormat('ccc HH:mm')}–${e.toFormat('HH:mm')}) is outside preferred study hours ${input.profile.preferredStudyStart}–${input.profile.preferredStudyEnd}`);
  }
  return v;
}

/** (8) Full scheduler: after 2 back-to-back chunks there must be at least a 15-minute break. */
export function checkBreaks(input: PlannerInput, r: ScheduleResult): string[] {
  const zone = input.profile.timezone;
  const sorted = [...r.blocks].sort((a, b) => ms(a.start) - ms(b.start));
  const v: string[] = [];
  let run = 1;
  for (let i = 1; i < sorted.length; i++) {
    const gap = ms(sorted[i].start) - ms(sorted[i - 1].end);
    run = gap < 15 * 60_000 ? run + 1 : 1;
    if (run === 3) v.push(`3 chunks in a row without a 15-min break, ending with ${sorted[i].id} at ${fmt(ms(sorted[i].start), zone)}`);
  }
  return v;
}

/** Same task ids but sanity for the stable-id rule: block ids are unique. */
export function checkUniqueIds(r: ScheduleResult): string[] {
  const ids = r.blocks.map((b) => b.id);
  return ids.filter((id, i) => ids.indexOf(id) !== i).map((id) => `duplicate block id ${id}`);
}
