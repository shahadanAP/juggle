// Rescue plan: the student is behind, several things are due soon and other things keep coming up.
// Fixed rules, in this order:
//   1. Clashes between commitments are settled by how firm each is (commitments.ts).
//   2. Study goes into the time left, before each deadline. When it can't all fit, every item first
//      gets up to half its time, and what remains goes to the most marks per hour.
//   3. When it doesn't fit, more time is only offered, never taken, in this order: protected and
//      kept-free time, then later nights (never below SLEEP_FLOOR_H, at most MAX_SHORT_NIGHTS in a
//      row), then the student's optional plans, then classes with nothing due (both have to be made up
//      later, so they come last). Work is never cut to study.
//   4. Only then: planning the short work a little faster, by at most SPEED_MAX of it.
//   The student confirms all of it at once, and nothing is done without that.
import type { DeliverableType, ISODate, ISODateTime, PlanBlock, PlannerInput, ScheduleResult, Shift } from '../types/index.js';
import { busyTimes, overlaps, type Interval } from './busy.js';
import { shiftsInWeek } from './capacity.js';
import { applyChange } from './changes.js';
import { itemsBetween, resolveClashes, skippedClasses, type Activity, type Clash, type ClashChoice, type HeldItem, type Item, type Piece } from './commitments.js';
import { isStudyFree } from './classes.js';
import { lifeBlocks } from './day.js';
import { applicationLabel, prepHours, type PlannerInputWithEstimates } from './demand.js';
import { examSittings } from './exams.js';
import { findSpot } from './full.js';
import type { StudyRules } from './methods.js';
import { newGrid, reserve } from './grid.js';
import { dayLimit, protectedIn } from './limits.js';
import { replan } from './rebalance.js';
import { recruitingDone } from './recruiting.js';
import { studySlots, type StudySlot } from './slots.js';
import type { SchedulerTask } from './tasks.js';
import { addDays, dayInWeek, elapsedHours, instantAt, instantMs, localDateOf, mondayOf, occursInWeek, plusDays, toIso, weekNumberOf, zoneOf } from './time.js';

const STEP_MIN = 15;
const STEP_MS = STEP_MIN * 60_000;
const SESSIONS_MIN = [90, 60, 30];
const SHORTEST_MIN = 30;
const HOUR_MS = 3_600_000;
/** Less unused study time than this before a deadline, or finishing this close to it, is "tight". */
export const CUSHION_H = 2;
const CLOSE_H = 12;
/** Study is planned to end at least this long before a deadline: no last-minute work is counted. */
export const DUE_BUFFER_MIN = 30;
/** The last moment study for a task may end. */
export const studyBy = (task: Pick<RescueTask, 'due'>) => instantMs(task.due) - DUE_BUFFER_MIN * 60_000;
/** A night is never planned shorter than this. */
export const SLEEP_FLOOR_H = 6;
/** The most short nights in a row that are ever suggested. The student may still choose more. */
export const MAX_SHORT_NIGHTS = 2;
/** The share of its time each item is offered first, when not everything fits. */
const FIRST_SHARE = 0.5;
/** Time around a class that is lost to getting there and settling after. */
const BEFORE_CLASS_MIN = 30;
const AFTER_CLASS_MIN = 15;
const OFF_CAMPUS_LIMIT_H = 24;
/** An application has no grade weight; it is protected like a small graded item. */
const APPLICATION_WEIGHT = 5;

export interface RescueTask {
  id: string; // the scheduler's task id: prep:<deliverable> or app:<application>
  refId: string;
  kind: 'study' | 'application';
  code: string;
  title: string;
  due: ISODateTime;
  exam: boolean;
  /** What kind of coursework it is; absent for applications. */
  type?: DeliverableType;
  weightPct: number;
  totalH: number;
  needH: number; // still to do
}

export interface Session {
  taskId: string;
  start: ISODateTime;
  end: ISODateTime;
  /** The confirmed overrides this session depends on. */
  over: string[];
  /** The student chose this time and work themselves. */
  chosen?: boolean;
}

export type Verdict = 'safe' | 'tight' | 'short';

export interface TaskOutcome {
  task: RescueTask;
  plannedH: number;
  shortH: number;
  finish: ISODateTime | null; // end of the last session, when it all fits
  spareH: number; // unused study time before the deadline
  verdict: Verdict;
}

export interface RescuePlan {
  sessions: Session[];
  outcomes: TaskOutcome[]; // in deadline order
  shortH: number;
  spareH: number; // at the tightest deadline
  status: Verdict;
}

/** Kinds of time that can be given to study, cheapest first. */
export const OVERRIDE_KINDS = ['free', 'life', 'sleep', 'optional', 'class'] as const;
/** The most of a task's time that "working a bit faster" may take off: more would be wishful. */
export const SPEED_MAX = 0.2;
export type OverrideKind = (typeof OVERRIDE_KINDS)[number];

export interface Override {
  id: string;
  kind: OverrideKind;
  /** What is given up: the plan's name, the protected time's label or the class. */
  label: string;
  date: ISODate;
  start: ISODateTime;
  end: ISODateTime;
}

export interface Offer extends Override {
  /** Study hours it adds: on top of the confirmed ones, or within the suggested set. */
  addsH: number;
  state: 'confirmed' | 'suggested' | 'other';
}

export interface Choices {
  clashes: Record<string, ClashChoice>;
  overrides: string[];
  /** Dates the student wants no study on at all. */
  daysOff?: ISODate[];
  /** Study sessions the student chose: this work, at this time. */
  study?: ChosenStudy[];
  /** Stretches the student wants kept free of study ("Tuesday 2 to 6"). */
  timeOff?: Piece[];
  /** Plan (and show free time) at least this far, even past the last deadline. */
  until?: ISODateTime;
  /**
   * Sessions to keep where they are (the plan as it was when the student moved one by hand), so
   * moving one never reshuffles the rest. Any that no longer fit are planned again.
   */
  keep?: { taskId: string; start: ISODateTime; end: ISODateTime }[];
  /** Hours taken off a task's time because the student agreed to work faster on it, by task id. */
  speedUp?: Record<string, number>;
  /**
   * How much may stay short when suggesting more time. A change is only made up for (the plan no worse
   * than before it): the backlog from before is left to "Find me more time". Default 0: everything.
   */
  aimShortH?: number;
}

/** Planning a task a little shorter, to make the rest fit. */
export interface SpeedUp {
  taskId: string;
  /** Hours off, and the hours it had before. */
  cutH: number;
  fromH: number;
}

export interface ChosenStudy {
  taskId: string;
  start: ISODateTime;
  end: ISODateTime;
  /** The student chose to use this time even though something else was planned then. */
  force?: boolean;
}

export interface StudyResult {
  session: ChosenStudy;
  /** Why it isn't on the plan, or null when it is. */
  problem: string | null;
  /** The student may use the time anyway: nothing there that can't move. */
  canForce: boolean;
  /** It would use the core of a night's sleep: always asked about first. */
  sleep?: boolean;
  /** What is usually there, in plain words. */
  usually: string[];
  /** What using the time anyway cuts (forced sessions only). */
  cuts: Clash[];
}

/** The id a chosen session has when it is treated as a commitment. */
export const studyItemId = (s: ChosenStudy) => `study:${s.taskId}@${s.start}`;

export const NO_CHOICES: Choices = { clashes: {}, overrides: [] };

export interface Rescue {
  plan: RescuePlan;
  daysOff: ISODate[];
  /** Each chosen session, and why it couldn't go in (null when it did). */
  study: StudyResult[];
  items: HeldItem[];
  clashes: Clash[];
  /** Every piece of time that could be given to study. */
  offers: Offer[];
  /** What would still not fit with the confirmed and suggested overrides. */
  shortIfSuggestedH: number;
  /** Time already spoken for that the plan works around but nobody is asked about: protected time and blocks the student pinned. */
  background: Background[];
  /** Stretches kept free of study. */
  timeOff: Piece[];
  /** When even the suggested time isn't enough: which work could be planned a little shorter. */
  speedUp: SpeedUp[];
  /** What would still not fit with the suggested time and the speed-up. */
  shortIfSpedUpH: number;
  /** Blocks the student pinned that something kept now overlaps: they are planned again on saving. */
  bumped: string[];
  /** Time still free for study once the plan is placed, without giving anything up. */
  free: Piece[];
  /** Daily life the calendar sets aside (meals, travel, chores…), named so its time is explained. */
  life: { label: string; start: ISODateTime; end: ISODateTime }[];
}

export interface Background {
  id: string;
  title: string;
  kind: 'protected' | 'pinned';
  start: ISODateTime;
  end: ISODateTime;
}

/** Protected time between two moments, each time it happens. */
function protectedBetween(input: PlannerInput, fromMs: number, untilMs: number): Background[] {
  const zone = zoneOf(input);
  const out: Background[] = [];
  const last = localDateOf(toIso(untilMs), zone);
  for (let week = mondayOf(localDateOf(toIso(fromMs), zone)); week <= last; week = addDays(week, 7)) {
    const n = weekNumberOf(input, week);
    for (const b of protectedIn(input, week)) {
      if (!occursInWeek(b, n, week)) continue;
      const date = dayInWeek(week, b.day);
      const startMs = instantAt(date, b.start, zone);
      const endMs = instantAt(b.end <= b.start ? addDays(date, 1) : date, b.end, zone);
      if (endMs > fromMs && startMs < untilMs) out.push({ id: `protected:${b.id}@${date}`, title: b.label, kind: 'protected', start: toIso(startMs), end: toIso(endMs) });
    }
  }
  return out;
}

const WEEKDAY_OF = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'] as const;
const quarter = (hours: number) => Math.round(hours * 4) / 4;

/** Everything due within `days` that still needs work. `progress` is the share already done (0 to 1). */
export function rescueTasks(input: PlannerInput, now: ISODateTime, days: number, progress: Record<string, number> = {}): RescueTask[] {
  const from = instantMs(now);
  const until = plusDays(from, days, zoneOf(input));
  const soon = (due: string) => instantMs(due) > from && instantMs(due) <= until;
  const left = (id: string, total: number) => quarter(total * (1 - Math.min(1, Math.max(0, progress[id] ?? 0))));
  const work: RescueTask[] = input.courses.flatMap((course) =>
    course.deliverables.flatMap((d): RescueTask[] => {
      if (d.status !== 'scheduled' || !d.due || !soon(d.due)) return [];
      const id = `prep:${d.id}`;
      const totalH = quarter(prepHours(input, course, d));
      return [{ id, refId: d.id, kind: 'study', code: course.code, title: d.title, due: d.due, exam: d.type === 'midterm' || d.type === 'final', type: d.type, weightPct: d.weightPct, totalH, needH: left(id, totalH) }];
    }),
  );
  const applications: RescueTask[] = recruitingDone(input)
    ? []
    : input.applications.flatMap((a): RescueTask[] => {
        if (a.submittedAt || !['researching'].includes(a.stage) || !a.deadline || !soon(a.deadline)) return [];
        const id = `app:${a.id}`;
        return [{ id, refId: a.id, kind: 'application', code: 'Apply', title: applicationLabel(a), due: a.deadline, exam: false, weightPct: 0, totalH: quarter(a.hours), needH: left(id, quarter(a.hours)) }];
      });
  return [...work, ...applications].sort((a, b) => instantMs(a.due) - instantMs(b.due) || a.id.localeCompare(b.id));
}

/** Why this can't be added, in plain words, or null when it can. Clashes are settled, not refused. */
export function activityProblem(input: PlannerInput, activity: Activity, now: ISODateTime): string | null {
  const startMs = instantMs(activity.start);
  if (!(instantMs(activity.end) > startMs)) return 'It ends before it starts.';
  if (instantMs(activity.end) <= instantMs(now)) return 'It is already over.';
  if (!input.profile.intlWorkCap || activity.category !== 'work') return null;
  const next = applyChange(input, { type: 'add_shift', shift: shiftOf(activity.id, activity.title, activity) });
  const week = mondayOf(localDateOf(activity.start, zoneOf(input)));
  const hours = shiftsInWeek(next, week).shifts.filter((s) => s.offCampus).reduce((sum, s) => sum + s.hours, 0);
  return hours > OFF_CAMPUS_LIMIT_H ? `It would pass the ${OFF_CAMPUS_LIMIT_H} h off-campus work limit that week.` : null;
}

const shiftOf = (id: string, jobLabel: string, when: Piece): Shift => ({ id, jobLabel, offCampus: true, start: when.start, end: when.end, confirmed: true });

/** A free quarter hour, and the overrides it takes to use it (none when it is simply free). */
interface Cell extends StudySlot {
  needs: string[];
}

const widened = (p: Piece, before: number, after = before): Interval => ({ startMs: instantMs(p.start) - before * 60_000, endMs: instantMs(p.end) + after * 60_000 });

/** Every quarter hour that is free, or would be if the student gave something up for it. */
function timeFor(input: PlannerInput, items: HeldItem[], fromMs: number, untilMs: number, daysOff: ISODate[], timeOff: Piece[] = []): { cells: Cell[]; overrides: Override[]; life: { label: string; start: ISODateTime; end: ISODateTime }[] } {
  const off = timeOff.map((p) => ({ startMs: instantMs(p.start), endMs: instantMs(p.end) }));
  const zone = zoneOf(input);
  const first = localDateOf(toIso(fromMs), zone);
  const last = localDateOf(toIso(untilMs), zone);
  const kept = items.filter((i) => i.held.length > 0);
  const givable = (i: Item) => (i.kind === 'class' && i.level === 'class') || i.level === 'optional';
  const solid = kept.filter((i) => !givable(i) && i.kind !== 'exam' && i.kind !== 'class');
  const shifts = solid.filter((i) => i.kind === 'work').flatMap((i) => i.held.map((p, n) => shiftOf(`${i.id}:${n}`, i.title, p)));
  const events = solid
    .filter((i) => i.kind !== 'work')
    .flatMap((i) => i.held.map((p, n) => ({ id: `${i.id}:${n}`, title: i.title, start: toIso(widened(p, i.travelMin).startMs), end: toIso(widened(p, i.travelMin).endMs) })));
  // The day as it stands with only what is truly kept: classes and protected time are added back as
  // tags below, so the student can give a particular one up.
  const view: PlannerInput = {
    ...input,
    courses: input.courses.map((c) => ({ ...c, classMeetings: [] })),
    shiftPatterns: [],
    shifts,
    oneOffEvents: events,
    protectedBlocks: [],
    profile: { ...input.profile, socialReserveH: 0 },
  };

  const tags: { override: Override; span: Interval }[] = [];
  const blocked: Interval[] = []; // kept classes that can never be given up
  const tag = (id: string, kind: OverrideKind, label: string, span: Interval, shown: Piece) =>
    tags.push({ override: { id, kind, label, date: localDateOf(shown.start, zone), start: shown.start, end: shown.end }, span });
  for (const item of kept) {
    for (const p of item.held) {
      if (item.kind === 'class') {
        const span = widened(p, BEFORE_CLASS_MIN, AFTER_CLASS_MIN);
        if (item.level === 'class') tag(item.id, 'class', item.title, span, p);
        else blocked.push(span);
      } else if (item.level === 'optional') tag(item.id, 'optional', item.title, widened(p, item.travelMin), p);
    }
  }
  for (let week = mondayOf(first); week <= last; week = addDays(week, 7)) {
    const n = weekNumberOf(input, week);
    const free = [
      ...protectedIn(input, week)
        .filter((b) => occursInWeek(b, n, week))
        .map((b) => {
          const date = dayInWeek(week, b.day);
          return { date, label: b.label, startMs: instantAt(date, b.start, zone), endMs: instantAt(b.end < b.start ? addDays(date, 1) : date, b.end, zone) };
        }),
      ...(input.profile.socialReserveH > 0 ? lifeBlocks(input, week).filter((b) => b.kind === 'free').map((b) => ({ date: localDateOf(toIso(b.startMs), zone), label: 'Free time', startMs: b.startMs, endMs: b.endMs })) : []),
    ];
    // Stretches with the same name on the same day are one thing to give up.
    for (const f of free) {
      const id = `free:${f.date}:${f.label}`;
      const same = free.filter((x) => x.date === f.date && x.label === f.label);
      const shown = { start: toIso(Math.min(...same.map((x) => x.startMs))), end: toIso(Math.max(...same.map((x) => x.endMs))) };
      tag(id, 'free', f.label, f, shown);
    }
  }

  // Daily life the planner sets aside (day.ts): meals, travel, getting ready and winding down stay;
  // chores and rest can be given to study when time is short, with the student's OK.
  // The same daily life as the calendar (day.ts, from the student's real week), so a grey gap here
  // is always a meal, travel or the like that the calendar shows too.
  const life: (Interval & { date: ISODate; label: string; flexible: boolean })[] = [];
  for (let week = mondayOf(first); week <= last; week = addDays(week, 7)) {
    for (const b of lifeBlocks(input, week)) {
      if (b.kind === 'free' || b.endMs <= fromMs || b.startMs >= untilMs) continue; // free time is offered below, with protected time
      life.push({ date: localDateOf(toIso(b.startMs), zone), label: b.kind === 'chores' ? 'Chores' : b.kind === 'rest' ? 'Rest' : b.label, startMs: b.startMs, endMs: b.endMs, flexible: b.kind === 'chores' || b.kind === 'rest' });
    }
  }
  const open: StudySlot[] = studySlots(view, fromMs, untilMs, STEP_MIN, false).filter((c) => !life.some((l) => !l.flexible && overlaps(l, c)));
  // One thing to give up per day ("chores and rest on Tuesday"), so there are few choices to weigh.
  for (const l of life.filter((x) => x.flexible)) {
    const same = life.filter((x) => x.flexible && x.date === l.date);
    const label = [...new Set(same.map((x) => x.label))].join(' and ');
    tag(`life:${l.date}`, 'life', label, l, { start: toIso(Math.min(...same.map((x) => x.startMs))), end: toIso(Math.max(...same.map((x) => x.endMs))) });
  }
  // Later nights: from the end of study hours until it leaves SLEEP_FLOOR_H before waking.
  const hard = [
    ...shifts.map((s) => widened(s, 0)),
    ...events.map((e) => widened(e, 0)),
    ...examSittings(input),
  ];
  const { sleepStart, sleepEnd, preferredStudyStart, preferredStudyEnd } = input.profile;
  for (let date = first; date <= last; date = addDays(date, 1)) {
    const bedMs = instantAt(sleepStart > sleepEnd ? date : addDays(date, 1), sleepStart, zone);
    const wakeMs = instantAt(addDays(date, 1), sleepEnd, zone);
    if (elapsedHours(bedMs, wakeMs) <= SLEEP_FLOOR_H) continue;
    const from = preferredStudyEnd > preferredStudyStart ? instantAt(date, preferredStudyEnd, zone) : instantAt(addDays(date, 1), '00:00', zone);
    const until = wakeMs - SLEEP_FLOOR_H * HOUR_MS - STEP_MS; // a quarter hour to wind down
    const night: StudySlot[] = [];
    for (let startMs = from; startMs + STEP_MS <= until; startMs += STEP_MS) {
      const cell = { date, startMs, endMs: startMs + STEP_MS };
      if (startMs >= fromMs && cell.endMs <= untilMs && !hard.some((h) => overlaps(h, cell))) night.push(cell);
    }
    if (night.length === 0) continue;
    const shown = { start: toIso(night[0].startMs), end: toIso(night.at(-1)!.endMs) };
    tag(`sleep:${date}`, 'sleep', 'Sleep', { startMs: night[0].startMs, endMs: night.at(-1)!.endMs }, shown);
    open.push(...night);
  }

  const cells = [...new Map(open.map((c) => [c.startMs, c])).values()]
    .filter((c) => !daysOff.includes(c.date) && !blocked.some((b) => overlaps(b, c)) && !off.some((o) => overlaps(o, c)))
    .sort((a, b) => a.startMs - b.startMs)
    .map((c): Cell => ({ ...c, needs: [...new Set(tags.filter((t) => overlaps(t.span, c)).map((t) => t.override.id))] }));
  const used = new Set(cells.flatMap((c) => c.needs));
  const overrides = [...new Map(tags.map((t) => [t.override.id, t.override])).values()]
    .filter((o) => used.has(o.id))
    .sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
  return { cells, overrides, life: life.map((l) => ({ label: l.label, start: toIso(l.startMs), end: toIso(l.endMs) })) };
}

const usable = (cells: Cell[], allowed: ReadonlySet<string>) => cells.filter((c) => c.needs.every((n) => allowed.has(n)));

/** Places the tasks, in the order given, into the earliest free time before each deadline. */
function place(input: PlannerInput, cells: Cell[], fixed: PlanBlock[], tasks: RescueTask[], fromMs: number) {
  const zone = zoneOf(input);
  const grid = newGrid(cells, STEP_MIN);
  for (const b of fixed) reserve(grid, b.taskId, localDateOf(b.start, zone), { startMs: instantMs(b.start), endMs: instantMs(b.end) });
  const limit = dayLimit(input);
  const sessions: Session[] = [];
  const needs = new Map(cells.map((c) => [c.startMs, c.needs]));
  for (const task of tasks) {
    let left = task.needH * 60;
    while (left >= STEP_MIN) {
      let spot = null;
      let minutes = 0;
      // A couple of sessions a day first, so one task doesn't swallow a whole day; then anywhere.
      for (const spread of [true, false]) {
        for (const size of SESSIONS_MIN) {
          if (spot) break;
          minutes = Math.min(size, left);
          // Never leave a scrap too short to be worth sitting down for.
          if (left - minutes > 0 && left - minutes < SHORTEST_MIN && minutes > SHORTEST_MIN) minutes -= SHORTEST_MIN;
          const chunk = { task: { id: task.id } as SchedulerTask, index: 0, minutes, latestStartMs: 0 };
          spot = findSpot(grid, chunk, { earliestMs: fromMs, dueMs: studyBy(task), maxDayHours: limit, spread, perDay: 2 });
        }
      }
      if (!spot) break;
      reserve(grid, task.id, spot.date, spot.span);
      const over = new Set<string>();
      for (let ms = spot.span.startMs; ms < spot.span.endMs; ms += STEP_MS) for (const n of needs.get(ms) ?? []) over.add(n);
      sessions.push({ taskId: task.id, start: toIso(spot.span.startMs), end: toIso(spot.span.endMs), over: [...over] });
      left -= minutes;
    }
  }
  /** Study time still unused before a moment, within each day's limit. */
  const spareBefore = (ms: number) => {
    const byDay = new Map<string, number>();
    grid.cells.forEach((c, i) => {
      if (!grid.taken[i] && c.endMs <= ms) byDay.set(c.date, (byDay.get(c.date) ?? 0) + STEP_MIN / 60);
    });
    return [...byDay].reduce((sum, [date, free]) => sum + Math.max(0, Math.min(free, limit(date) - (grid.dayHours.get(date) ?? 0))), 0);
  };
  return { sessions, spareBefore };
}

const lengthH = (s: Piece) => elapsedHours(instantMs(s.start), instantMs(s.end));
const hoursOf = (sessions: Session[], id: string) => sessions.filter((s) => s.taskId === id).reduce((sum, s) => sum + lengthH(s), 0);

/**
 * The hours each task gets when they can't all be met. Every task is first offered the same share of
 * its time (up to half), so nothing is left untouched; the rest goes to the most marks per hour.
 * Placing in deadline order keeps later work from taking the time an earlier deadline needs.
 */
function allocate(open: RescueTask[], fits: (tasks: RescueTask[]) => boolean): RescueTask[] {
  const given = new Map<string, number>();
  const trial = (extra: [string, number][] = []) => {
    const hours = new Map([...given, ...extra]);
    return open.flatMap((t) => {
      const needH = hours.get(t.id) ?? 0;
      return needH > 0 ? [{ ...t, needH }] : [];
    });
  };
  if (fits(open)) return open;
  /** The most of `t`, in half hours between `low` and `high`, that fits beside what is already given. */
  const most = (t: RescueTask, low: number, high: number) => {
    if (fits(trial([[t.id, high]]))) return high;
    let lo = Math.floor(low * 2);
    let hi = Math.ceil(high * 2) - 1;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (fits(trial([[t.id, mid / 2]]))) lo = mid;
      else hi = mid - 1;
    }
    return Math.max(low, lo / 2);
  };
  for (let tenths = 10; tenths >= 1 && given.size === 0; tenths--) {
    const share = (FIRST_SHARE * tenths) / 10;
    const floors = open.map((t): [string, number] => [t.id, Math.min(t.needH, Math.ceil(t.needH * share * 2) / 2)]);
    if (fits(trial(floors))) for (const [id, hours] of floors) given.set(id, hours);
  }
  // Not even small shares fit for all (some deadline has no time at all): half an hour each where it can.
  if (given.size === 0) for (const t of open) given.set(t.id, most(t, 0, Math.min(t.needH, 0.5)));
  const value = (t: RescueTask) => (t.weightPct || APPLICATION_WEIGHT) / t.needH;
  for (const t of [...open].sort((a, b) => value(b) - value(a))) given.set(t.id, most(t, given.get(t.id) ?? 0, t.needH));
  return trial();
}

/** True when one of the nights just added would make a run of short nights too long. */
function tooManyShortNights(overrides: Override[], allowed: ReadonlySet<string>, added: string[]): boolean {
  const short = new Set(overrides.filter((o) => o.kind === 'sleep' && allowed.has(o.id)).map((o) => o.date));
  return overrides.some((o) => {
    if (o.kind !== 'sleep' || !added.includes(o.id)) return false;
    let run = 1;
    for (let d = addDays(o.date, -1); short.has(d); d = addDays(d, -1)) run++;
    for (let d = addDays(o.date, 1); short.has(d); d = addDays(d, 1)) run++;
    return run > MAX_SHORT_NIGHTS;
  });
}

/**
 * The cheapest set of further overrides that makes the most room. Adds one at a time, cheapest kind
 * first and the biggest gain within a kind, then drops any that turned out not to be needed.
 */
function suggest(cells: Cell[], overrides: Override[], confirmed: ReadonlySet<string>, wantH: number, placed: (allowed: ReadonlySet<string>) => number): Set<string> {
  const tier = new Map(overrides.map((o) => [o.id, OVERRIDE_KINDS.indexOf(o.kind)]));
  const allowed = new Set(confirmed);
  let have = placed(allowed);
  while (wantH - have >= 0.25) {
    // Usually one override opens a time; some times need two (a class inside protected time).
    const steps = new Map<string, string[]>();
    for (const c of cells) {
      const missing = c.needs.filter((n) => !allowed.has(n)).sort();
      if (missing.length) steps.set(missing.join('+'), missing);
    }
    let best: { ids: string[]; rank: number; gain: number } | null = null;
    // Cheapest kind first: a dearer kind is only tried when no cheaper one adds anything (the same
    // answer as weighing them all, with far fewer trial plans).
    const byRank = [...steps.values()].map((ids) => ({ ids, rank: Math.max(...ids.map((id) => tier.get(id)!)) })).sort((a, b) => a.rank - b.rank);
    for (const { ids, rank } of byRank) {
      if (best && rank > best.rank) break;
      if (tooManyShortNights(overrides, new Set([...allowed, ...ids]), ids)) continue;
      const gain = placed(new Set([...allowed, ...ids])) - have;
      if (gain >= 0.25 && (!best || rank < best.rank || (rank === best.rank && gain / ids.length > best.gain / best.ids.length))) best = { ids, rank, gain };
    }
    if (!best) break;
    for (const id of best.ids) allowed.add(id);
    have += best.gain;
  }
  const added = [...allowed].filter((id) => !confirmed.has(id));
  for (const id of [...added].sort((a, b) => tier.get(b)! - tier.get(a)!)) {
    allowed.delete(id);
    if (placed(allowed) < have - 0.01) allowed.add(id);
  }
  return new Set([...allowed].filter((id) => !confirmed.has(id)));
}

/** The study plan for what the student has confirmed so far, and what else they could choose. */
export function rescue(input: PlannerInput, schedule: ScheduleResult | null, given: RescueTask[], activities: Activity[], now: ISODateTime, choices: Choices = NO_CHOICES): Rescue {
  // Work the student agreed to do faster is planned at its new length.
  const cutSoFar = (id: string) => choices.speedUp?.[id] ?? 0;
  const tasks = given.map((t) => (cutSoFar(t.id) ? { ...t, needH: Math.max(0, quarter(t.needH - cutSoFar(t.id))) } : t));
  const fromMs = instantMs(now);
  const untilMs = Math.max(fromMs, choices.until ? instantMs(choices.until) : 0, ...tasks.map((t) => instantMs(t.due)));
  const zone = zoneOf(input);
  const base = itemsBetween(input, fromMs, untilMs, activities);
  const daysOff = choices.daysOff ?? [];
  const { sleepEnd } = input.profile;

  /** What can never give way to study: exams and must-dos (and classes with a deadline). */
  const hardProblem = (s: ChosenStudy): string | null => {
    const span = { startMs: instantMs(s.start), endMs: instantMs(s.end) };
    const fixedThere = base.find((i) => (i.level === 'must' || i.kind === 'exam') && overlaps(span, { startMs: instantMs(i.start), endMs: instantMs(i.end) }));
    return fixedThere ? `It clashes with ${fixedThere.title}, which can’t move.` : null;
  };
  /** The core of a night's sleep is never planned over, unless the student says to use it anyway. */
  const sleepProblem = (s: ChosenStudy): string | null => {
    const span = { startMs: instantMs(s.start), endMs: instantMs(s.end) };
    const day = localDateOf(s.start, zone);
    const core = [addDays(day, -1), day].map((d) => {
      const wake = instantAt(addDays(d, 1), sleepEnd, zone);
      return { startMs: wake - SLEEP_FLOOR_H * HOUR_MS, endMs: wake };
    });
    return core.some((c) => overlaps(c, span)) ? `That leaves less than ${SLEEP_FLOOR_H} hours of sleep.` : null;
  };
  const basicProblem = (s: ChosenStudy): string | null => {
    const task = tasks.find((t) => t.id === s.taskId);
    const [startMs, endMs] = [instantMs(s.start), instantMs(s.end)];
    return !task ? 'That work isn’t due in the days being planned.'
      : !(endMs > startMs) ? 'It ends before it starts.'
      : startMs < fromMs ? 'That time has already started.'
      : endMs > studyBy(task) ? `That’s less than ${DUE_BUFFER_MIN} minutes before it’s due.`
      : null;
  };

  // Sessions the student chose to have whatever else is planned then are firm commitments: what is
  // there gives way to them the way a shift gives way to a meeting, asked about clash by clash.
  const forcedOk: ChosenStudy[] = [];
  for (const s of (choices.study ?? []).filter((x) => x.force)) {
    const span = { startMs: instantMs(s.start), endMs: instantMs(s.end) };
    if (basicProblem(s) || hardProblem(s) || forcedOk.some((f) => overlaps(span, { startMs: instantMs(f.start), endMs: instantMs(f.end) }))) continue;
    forcedOk.push(s);
  }
  const studyItems: Activity[] = forcedOk.map((s) => {
    const task = tasks.find((t) => t.id === s.taskId)!;
    return { id: studyItemId(s), title: `Study: ${task.code}`, category: 'custom', start: s.start, end: s.end, level: 'must', travelMin: 0 };
  });
  const { items, clashes } = resolveClashes(studyItems.length ? itemsBetween(input, fromMs, untilMs, [...activities, ...studyItems]) : base, choices.clashes);
  const timeOff = choices.timeOff ?? [];
  // Time already saved as free of study stays that way.
  const { cells, overrides, life } = timeFor(input, items, fromMs, untilMs, daysOff, [...timeOff, ...input.oneOffEvents.filter(isStudyFree)]);
  const ids = new Set(tasks.map((t) => t.id));
  // Blocks the student pinned for other work stay where they are, unless something they agreed to
  // now takes that time: then the block is planned again elsewhere, never left underneath it.
  const heldSpans = items.filter((i) => i.id.startsWith('added:')).flatMap((i) => i.held.map((p) => ({ startMs: instantMs(p.start), endMs: instantMs(p.end) })));
  const pinnedAll = (schedule?.blocks ?? []).filter((b) => b.pinned && !b.done && !ids.has(b.taskId) && instantMs(b.end) > fromMs);
  const fixed = pinnedAll.filter((b) => !heldSpans.some((h) => overlaps(h, { startMs: instantMs(b.start), endMs: instantMs(b.end) })));
  const bumped = pinnedAll.filter((b) => !fixed.includes(b)).map((b) => b.id);
  const confirmed = new Set(overrides.filter((o) => choices.overrides.includes(o.id)).map((o) => o.id));

  /** What is usually at a time, in plain words. */
  const usuallyAt = (s: ChosenStudy): string[] => {
    const span = { startMs: instantMs(s.start), endMs: instantMs(s.end) };
    const date = localDateOf(s.start, zone);
    const week = mondayOf(date);
    const named = base.filter((i) => overlaps(span, { startMs: instantMs(i.start), endMs: instantMs(i.end) })).map((i) => `${i.title} ${i.kind === 'class' ? '' : `(${i.level === 'optional' ? 'would like' : 'need to'})`}`.trim());
    const kept = protectedIn(input, week)
      .filter((b) => occursInWeek(b, weekNumberOf(input, week), week) && b.day === WEEKDAY_OF[new Date(`${date}T12:00:00Z`).getUTCDay()])
      .filter((b) => overlaps(span, { startMs: instantMs(toIso(instantAt(date, b.start, zone))), endMs: instantAt(b.end < b.start ? addDays(date, 1) : date, b.end, zone) }))
      .map((b) => b.label);
    const off = daysOff.includes(date) ? ['A day you kept free of study'] : [];
    const out = [...new Set([...named, ...kept, ...off])];
    return out.length ? out : ['Time set aside for meals, travel or rest'];
  };

  // Sessions the student chose go in first, exactly where they asked, if that time is free. Choosing
  // a time that is usually kept free (or a class) is the student's own decision to use it.
  const byStart = new Map(cells.map((c) => [c.startMs, c]));
  const taken: Interval[] = [];
  const chosenSessions: Session[] = [];
  const study = (choices.study ?? []).map((session): StudyResult => {
    const [startMs, endMs] = [instantMs(session.start), instantMs(session.end)];
    const hard = basicProblem(session) ?? hardProblem(session);
    const sleepy = sleepProblem(session);
    if (session.force) {
      const id = `added:${studyItemId(session)}`;
      const placed = forcedOk.includes(session);
      if (placed) chosenSessions.push({ ...session, over: [], chosen: true });
      return { session, problem: placed ? null : (hard ?? 'Another session you chose is already then.'), canForce: !hard, usually: [], cuts: clashes.filter((c) => c.keep.id === id || c.give.id === id) };
    }
    const steps: Cell[] = [];
    for (let ms = startMs; ms < endMs; ms += STEP_MS) {
      const cell = byStart.get(ms);
      if (cell) steps.push(cell);
    }
    const busy = steps.length * STEP_MS !== endMs - startMs || daysOff.includes(localDateOf(session.start, zone));
    const problem =
      hard ??
      sleepy ??
      (busy ? 'That time isn’t free.'
      : taken.some((t) => overlaps(t, { startMs, endMs })) ? 'Another session you chose is already then.'
      : null);
    if (!problem) {
      taken.push({ startMs, endMs });
      chosenSessions.push({ ...session, over: [...new Set(steps.flatMap((c) => c.needs))], chosen: true });
    }
    const usually = hard ? [] : sleepy ? ['Your sleep time'] : busy ? usuallyAt(session) : [];
    return { session, problem, canForce: !hard && (busy || !!sleepy), usually, cuts: [], sleep: !hard && !!sleepy };
  });
  // Sessions kept where they were, while their time is still open and their work still needs it.
  const allowedNow = new Set(confirmed);
  for (const k of [...(choices.keep ?? [])].sort((a, b) => a.start.localeCompare(b.start))) {
    const task = tasks.find((t) => t.id === k.taskId);
    const [startMs, endMs] = [instantMs(k.start), instantMs(k.end)];
    const span = { startMs, endMs };
    if (!task || startMs < fromMs || endMs > studyBy(task) || taken.some((t) => overlaps(t, span)) || fixed.some((b) => overlaps(span, { startMs: instantMs(b.start), endMs: instantMs(b.end) }))) continue;
    if (hoursOf(chosenSessions, task.id) + lengthH(k) > task.needH + 0.01) continue;
    const steps: Cell[] = [];
    for (let ms = startMs; ms < endMs; ms += STEP_MS) {
      const cell = byStart.get(ms);
      if (cell && cell.needs.every((n) => allowedNow.has(n))) steps.push(cell);
    }
    if (steps.length * STEP_MS !== endMs - startMs || daysOff.includes(localDateOf(k.start, zone))) continue;
    taken.push({ startMs, endMs });
    chosenSessions.push({ taskId: k.taskId, start: k.start, end: k.end, over: [...new Set(steps.flatMap((c) => c.needs))] });
  }
  const fixedAll: PlanBlock[] = [...fixed, ...chosenSessions.map((s, i) => ({ id: `chosen:${i}`, taskId: s.taskId, title: '', kind: 'study' as const, start: s.start, end: s.end, pinned: true, done: false }))];
  // The hours chosen sessions give count towards their work; the planner places only the rest.
  const open = tasks.flatMap((t) => {
    const left = quarter(t.needH - hoursOf(chosenSessions, t.id));
    return left > 0 ? [{ ...t, needH: left }] : [];
  });

  const mine = usable(cells, confirmed);
  const fits = (trial: RescueTask[]) => {
    const run = place(input, mine, fixedAll, trial, fromMs);
    return trial.every((t) => hoursOf(run.sessions, t.id) >= t.needH - 0.01);
  };
  const placedRun = place(input, mine, fixedAll, allocate(open, fits), fromMs);
  const result = { ...placedRun, sessions: [...chosenSessions, ...placedRun.sessions] };

  const outcomes = tasks.map((task): TaskOutcome => {
    const own = result.sessions.filter((s) => s.taskId === task.id);
    const plannedH = hoursOf(own, task.id);
    const shortH = Math.max(0, quarter(task.needH - plannedH));
    const finish = shortH === 0 && own.length ? own.map((s) => s.end).sort().at(-1)! : null;
    const spareH = quarter(result.spareBefore(studyBy(task)));
    const close = finish !== null && (instantMs(task.due) - instantMs(finish)) / HOUR_MS < CLOSE_H;
    const verdict: Verdict = shortH > 0 ? 'short' : task.needH > 0 && (spareH < CUSHION_H || close) ? 'tight' : 'safe';
    return { task, plannedH, shortH, finish, spareH, verdict };
  });
  const shortH = outcomes.reduce((sum, o) => sum + o.shortH, 0);
  const waiting = outcomes.filter((o) => o.task.needH > 0);

  const known = new Map<string, number>();
  const placed = (allowed: ReadonlySet<string>) => {
    const key = [...allowed].sort().join('+');
    let hours = known.get(key);
    if (hours === undefined) {
      const run = place(input, usable(cells, allowed), fixedAll, open, fromMs);
      known.set(key, (hours = run.sessions.reduce((sum, s) => sum + lengthH(s), 0)));
    }
    return hours;
  };
  const wantH = open.reduce((sum, t) => sum + t.needH, 0);
  const aim = Math.max(0, choices.aimShortH ?? 0);
  const suggested = shortH > aim + 0.01 ? suggest(cells, overrides, confirmed, wantH - aim, placed) : new Set<string>();
  const both = new Set([...confirmed, ...suggested]);
  const without = (set: ReadonlySet<string>, id: string) => new Set([...set].filter((x) => x !== id));
  // Last: what working a little faster on the short work would save, never more than SPEED_MAX of it.
  const shortIfRoomH = shortH > 0 ? (suggested.size ? Math.max(0, quarter(wantH - placed(both))) : shortH) : 0;
  const shortsWith = (allowed: ReadonlySet<string>, list: RescueTask[]) => {
    const room = usable(cells, allowed);
    const fitsIn = (trial: RescueTask[]) => {
      const run = place(input, room, fixedAll, trial, fromMs);
      return trial.every((t) => hoursOf(run.sessions, t.id) >= t.needH - 0.01);
    };
    const run = place(input, room, fixedAll, allocate(list, fitsIn), fromMs);
    return new Map(list.map((t) => [t.id, Math.max(0, quarter(t.needH - hoursOf(run.sessions, t.id)))]));
  };
  let speedUp: SpeedUp[] = [];
  let shortIfSpedUpH = 0;
  if (shortIfRoomH > aim + 0.01) {
    const shorts = shortsWith(both, open);
    // Only as much as is still missing, starting with the work worth the fewest marks per hour.
    let need = shortIfRoomH - aim;
    const value = (t: RescueTask) => (t.weightPct || APPLICATION_WEIGHT) / Math.max(0.25, t.needH);
    for (const t of [...open].sort((a, b) => value(a) - value(b) || a.id.localeCompare(b.id))) {
      if (need < 0.25) break;
      const original = given.find((g) => g.id === t.id)?.needH ?? t.needH;
      const room = Math.floor((SPEED_MAX * original - cutSoFar(t.id)) * 4) / 4;
      const cutH = Math.min(shorts.get(t.id) ?? 0, room, Math.ceil(need * 4) / 4);
      if (cutH < 0.25) continue;
      speedUp.push({ taskId: t.id, cutH, fromH: tasks.find((x) => x.id === t.id)!.needH });
      need -= cutH;
    }
    const faster = open.map((t) => ({ ...t, needH: quarter(t.needH - (speedUp.find((u) => u.taskId === t.id)?.cutH ?? 0)) }));
    shortIfSpedUpH = speedUp.length ? [...shortsWith(both, faster).values()].reduce((a, b) => a + b, 0) : shortIfRoomH;
  }

  const offers = overrides.map((o): Offer => {
    const state = confirmed.has(o.id) ? 'confirmed' : suggested.has(o.id) ? 'suggested' : 'other';
    const addsH =
      state === 'confirmed' ? placed(confirmed) - placed(without(confirmed, o.id))
      : state === 'suggested' ? placed(both) - placed(without(both, o.id))
      : shortH > 0 ? placed(new Set([...confirmed, o.id])) - placed(confirmed) : 0;
    return { ...o, state, addsH: quarter(Math.max(0, addsH)) };
  });

  // Free time left: open quarter hours nothing is planned in, joined into stretches.
  const usedSpans = [...result.sessions, ...fixedAll].map((x) => ({ startMs: instantMs(x.start), endMs: instantMs(x.end) }));
  const free: Piece[] = [];
  for (const c of cells) {
    if (c.needs.length || usedSpans.some((u) => overlaps(u, c))) continue;
    const last = free.at(-1);
    if (last && instantMs(last.end) === c.startMs) last.end = toIso(c.endMs);
    else free.push({ start: toIso(c.startMs), end: toIso(c.endMs) });
  }

  return {
    free,
    life,
    plan: {
      sessions: [...result.sessions].sort((a, b) => a.start.localeCompare(b.start)),
      outcomes,
      shortH,
      spareH: waiting.length ? Math.min(...waiting.map((o) => o.spareH)) : 0,
      status: shortH > 0 ? 'short' : outcomes.some((o) => o.verdict === 'tight') ? 'tight' : 'safe',
    },
    daysOff,
    study,
    items,
    clashes,
    offers,
    shortIfSuggestedH: shortH > 0 ? Math.max(0, quarter(wantH - placed(both))) : 0,
    timeOff,
    speedUp,
    shortIfSpedUpH,
    bumped,
    background: [
      ...protectedBetween(input, fromMs, untilMs),
      ...fixed.filter((b) => instantMs(b.start) < untilMs).map((b): Background => ({ id: `pinned:${b.id}`, title: b.title || 'Your own block', kind: 'pinned', start: b.start, end: b.end })),
    ],
  };
}

const unchanged = (item: HeldItem) => item.held.length === 1 && item.held[0].start === item.start && item.held[0].end === item.end;

/** The student's commitments with the confirmed choices made: shifts cut short, new things added. */
function withCommitments(input: PlannerInput, items: HeldItem[], activities: Activity[]): PlannerInput {
  const zone = zoneOf(input);
  const byId = new Map(items.map((i) => [i.id, i]));
  const cut = items.filter((i) => !unchanged(i));
  const piecesOf = (id: string, when: Piece) => byId.get(id)?.held ?? [when];
  const cutShifts = (shift: Shift, id: string) => piecesOf(id, shift).map((p, n) => shiftOf(n ? `${shift.id}:${n}` : shift.id, shift.jobLabel, p));

  // A usual shift can only be changed by writing its whole week out as real shifts.
  const weeks = [...new Set(cut.filter((i) => i.id.startsWith('usual:')).map((i) => mondayOf(localDateOf(i.start, zone))))];
  const written = weeks.flatMap((week) => {
    const n = weekNumberOf(input, week);
    return input.shiftPatterns.flatMap((p, index) => {
      if (!occursInWeek(p, n, week)) return [];
      const date = dayInWeek(week, p.day);
      const id = `usual:${index}@${date}`;
      const when = { start: toIso(instantAt(date, p.start, zone)), end: toIso(instantAt(p.end < p.start ? addDays(date, 1) : date, p.end, zone)) };
      return cutShifts({ id, jobLabel: p.jobLabel, offCampus: p.offCampus, confirmed: true, ...when }, id).map((s) => ({ ...s, offCampus: p.offCampus }));
    });
  });
  const listed = input.shifts.flatMap((s) => {
    const rewritten = weeks.includes(mondayOf(localDateOf(s.start, zone)));
    return cutShifts(s, `shift:${s.id}`).map((p) => ({ ...p, offCampus: s.offCampus, confirmed: rewritten || s.confirmed }));
  });
  // A class given up for something firmer is left off the calendar (the student agreed to miss it).
  const missed = items.filter((i) => i.kind === 'class' && i.held.length === 0).map((i) => i.id);
  const next: PlannerInput = {
    ...input,
    ...(missed.length ? { skippedClasses: [...new Set([...skippedClasses(input), ...missed])] } : {}),
    shifts: [...listed, ...written],
    oneOffEvents: input.oneOffEvents.filter((e) => byId.get(`event:${e.id}`)?.held.length !== 0),
  };
  return activities.reduce((plan, a) => {
    return piecesOf(`added:${a.id}`, a).reduce((saved, p, n) => {
      const id = `activity:${a.id}${n ? `:${n}` : ''}`;
      if (a.category !== 'work') return applyChange(saved, { type: 'add_event', event: { id, title: a.title, ...p } });
      // Work already on the plan isn't added twice.
      if (saved.shifts.some((s) => s.start === p.start && s.end === p.end)) return saved;
      return applyChange(saved, { type: 'add_shift', shift: shiftOf(id, a.title, p) });
    }, plan);
  }, next);
}

/**
 * Puts a rescue plan on the calendar: the confirmed commitments are saved, its study sessions are
 * pinned in place of the old ones for the same work, and everything else is planned again around them.
 */
export function applyRescue(
  input: PlannerInput,
  schedule: ScheduleResult,
  result: Rescue,
  activities: Activity[],
  now: ISODateTime,
  speedUp: Record<string, number> = {},
  method?: StudyRules,
): { input: PlannerInput; schedule: ScheduleResult; shortH: number } {
  const committed = withCommitments(input, result.items, activities);
  // A free day is put on the calendar, so later replanning keeps off it too.
  const { sleepStart, sleepEnd } = input.profile;
  const zone = zoneOf(input);
  const next = result.daysOff.reduce((plan, date) => {
    const start = toIso(instantAt(date, sleepEnd, zone));
    const end = toIso(instantAt(sleepStart > sleepEnd ? date : addDays(date, 1), sleepStart, zone));
    return applyChange(plan, { type: 'add_event', event: { id: `free-day:${date}`, title: 'Free day', start, end } });
  }, committed);
  // Free stretches too ("Tuesday 2 to 6"), so later replanning stays off them.
  const withFree = (result.timeOff ?? []).reduce((plan, p) => applyChange(plan, { type: 'add_event', event: { id: `free-time:${p.start}`, title: 'Kept free', start: p.start, end: p.end } }), next);
  // Work the student agreed to do faster keeps its new length when the term is planned again.
  const own = { ...((withFree as PlannerInputWithEstimates).prepEstimates ?? {}) };
  for (const [taskId, cutH] of Object.entries(speedUp)) {
    const task = result.plan.outcomes.find((o) => o.task.id === taskId)?.task;
    const course = task?.kind === 'study' ? withFree.courses.find((c) => c.deliverables.some((d) => d.id === task.refId)) : undefined;
    const d = course?.deliverables.find((x) => x.id === task!.refId);
    if (course && d) own[d.id] = Math.max(0.5, quarter(prepHours(withFree, course, d) - cutH));
  }
  const freed: PlannerInput = Object.keys(own).length ? ({ ...withFree, prepEstimates: own } as PlannerInputWithEstimates) : withFree;
  const nowMs = instantMs(now);
  const { plan } = result;
  const tasks = new Map(plan.outcomes.map((o) => [o.task.id, o.task]));
  const fresh: PlanBlock[] = plan.sessions.map((s, i) => {
    const task = tasks.get(s.taskId)!;
    return { id: `rescue:${nowMs}:${i}`, taskId: s.taskId, title: task.kind === 'study' ? `${task.code} ${task.title} prep` : task.title, kind: task.kind, start: s.start, end: s.end, pinned: true, done: false };
  });
  // A pinned block that something agreed to now covers is planned again, not left underneath it.
  const bumped = new Set(result.bumped ?? []);
  const kept = schedule.blocks.filter((b) => !tasks.has(b.taskId) || b.done || instantMs(b.start) < nowMs).map((b) => (bumped.has(b.id) ? { ...b, pinned: false } : b));
  // Study the change doesn't touch stays where it is: only what something now covers is planned again.
  // It is held in place for this one replan, and is as movable afterwards as it was.
  const busy = busyTimes(freed, localDateOf(now, zone), freed.semesterEnd);
  const clear = (b: PlanBlock) => !busy.some((x) => overlaps(x, { startMs: instantMs(b.start), endMs: instantMs(b.end) }));
  const held = new Set(kept.filter((b) => !b.pinned && !b.done && instantMs(b.start) >= nowMs && !tasks.has(b.taskId) && !bumped.has(b.id) && clear(b)).map((b) => b.id));
  const again = replan(freed, { ...schedule, blocks: [...kept.map((b) => (held.has(b.id) ? { ...b, pinned: true } : b)), ...fresh] }, now, method);
  const planned = { ...again, blocks: again.blocks.map((b) => (held.has(b.id) ? { ...b, pinned: false } : b)) };
  const ids = new Set([...kept, ...fresh].map((b) => b.id));
  // The planner doesn't know how far along the student is, so of the rescued work it may only add what
  // the rescue plan couldn't fit: work is never dropped from the calendar while the calendar has room.
  const topUp = new Map(plan.outcomes.map((o) => [o.task.id, o.shortH]));
  const blocks = [...planned.blocks]
    .sort((a, b) => a.start.localeCompare(b.start))
    .flatMap((b): PlanBlock[] => {
      if (!tasks.has(b.taskId) || ids.has(b.id)) return [b];
      const left = topUp.get(b.taskId) ?? 0;
      const endMs = Math.min(instantMs(b.end), instantMs(b.start) + left * HOUR_MS);
      if (endMs > studyBy(tasks.get(b.taskId)!) || endMs - instantMs(b.start) < SHORTEST_MIN * 60_000) return [];
      topUp.set(b.taskId, quarter(left - elapsedHours(instantMs(b.start), endMs)));
      return [{ ...b, end: toIso(endMs) }];
    });
  const short = plan.outcomes.flatMap((o) => {
    const hours = quarter(topUp.get(o.task.id) ?? 0);
    return hours > 0 ? [{ taskId: o.task.id, title: `${o.task.code} ${o.task.title}`, hours, reason: 'No free study time before the deadline' }] : [];
  });
  return {
    input: freed,
    schedule: { ...planned, blocks, unplaced: [...planned.unplaced.filter((u) => !tasks.has(u.taskId)), ...short] },
    shortH: quarter(short.reduce((sum, s) => sum + s.hours, 0)),
  };
}
