/**
 * PREVIEW ONLY. Deterministic stand-ins for the src/logic (Abdul) and src/playbooks (Prajnya)
 * functions the Phase 1 screens need, typed against the real signatures.
 *
 * They are loaded by `src/lib/engine.ts` only in dev, and only used when the real function still
 * throws "not implemented". The numbers are illustrative (simplified model, heavier prep constants
 * so the preview shows a mix of OK / Tight / Overloaded weeks). Never import this from screens.
 */
import { DateTime } from 'luxon';
import type {
  ChangeEvent,
  Course,
  Deliverable,
  DeliverableType,
  FixSuggestion,
  ISODate,
  ISODateTime,
  LoadStatus,
  MovedBlock,
  PlanBlock,
  PlannerInput,
  Profile,
  RebalanceResult,
  ScheduleResult,
  UnplacedItem,
  UnplacedOption,
  WeekLoad,
  Weekday,
  WeeklySlot,
} from '../../types';
import type { GoalTemplate, Issue } from '../../playbooks/types';
import { formatDateTime } from '../format';

const DEFAULT_TZ = 'America/Edmonton';
const DAY_OFFSET: Record<Weekday, number> = { MON: 0, TUE: 1, WED: 2, THU: 3, FRI: 4, SAT: 5, SUN: 6 };
const DIFFICULTY = { easy: 0.8, normal: 1.0, hard: 1.3 } as const;
const TARGET = { A: 1.2, B: 1.0, C: 0.8 } as const;
// Heavier than the PRD constants on purpose (preview only).
const BASE_HOURS: Record<DeliverableType, number> = {
  quiz: 2,
  assignment: 5,
  case_report: 8,
  project: 10,
  midterm: 10,
  final: 7,
};
const LEAD_DAYS: Record<DeliverableType, number> = {
  quiz: 4,
  assignment: 7,
  midterm: 10,
  case_report: 14,
  project: 21,
  final: 14,
};
const APP_LEAD_DAYS = 7;
const SKIP_STAGES = new Set(['applied', 'offer', 'rejected']);

// ---------- small helpers ----------

const tzOf = (input: PlannerInput) => input.profile.timezone || DEFAULT_TZ;
const round1 = (n: number) => Math.round(n * 10) / 10;
const iso = (dt: DateTime): ISODateTime => dt.toUTC().toISO({ suppressMilliseconds: true }) ?? '';

function minutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + (m || 0);
}

function slotHours(slot: { start: string; end: string }): number {
  let diff = minutes(slot.end) - minutes(slot.start);
  if (diff <= 0) diff += 24 * 60;
  return diff / 60;
}

function weekStarts(input: PlannerInput): ISODate[] {
  const out: ISODate[] = [];
  let cur = DateTime.fromISO(input.semesterStart).startOf('week');
  const end = DateTime.fromISO(input.semesterEnd);
  while (cur <= end && out.length < 60) {
    out.push(cur.toISODate() ?? '');
    cur = cur.plus({ weeks: 1 });
  }
  return out;
}

/** Whether a weekly slot happens in week number `weekNumber` (1-based). */
function slotRuns(slot: WeeklySlot, weekNumber: number): boolean {
  return slot.recurrence !== 'biweekly' || weekNumber % 2 === 1;
}

/** Concrete [start, end) of a weekly slot in a given week, in the user's zone. */
function slotInterval(slot: WeeklySlot, weekStart: ISODate, tz: string): [DateTime, DateTime] {
  const date = DateTime.fromISO(weekStart, { zone: tz }).plus({ days: DAY_OFFSET[slot.day] });
  const start = DateTime.fromISO(`${date.toISODate()}T${slot.start}`, { zone: tz });
  let end = DateTime.fromISO(`${date.toISODate()}T${slot.end}`, { zone: tz });
  if (end <= start) end = DateTime.fromISO(`${date.plus({ days: 1 }).toISODate()}T${slot.end}`, { zone: tz });
  return [start, end];
}

function hoursOf(start: ISODateTime, end: ISODateTime): number {
  return Math.max(0, DateTime.fromISO(end).diff(DateTime.fromISO(start), 'hours').hours);
}

function courseLabel(course: Course, d: Deliverable): string {
  return `${course.code} ${d.title}`;
}

/** The due instant used for planning, or null when the item is skipped. */
function effectiveDue(input: PlannerInput, d: Deliverable): DateTime | null {
  if (d.status === 'done') return null;
  if (d.due) return DateTime.fromISO(d.due);
  if (d.status === 'TBA') return DateTime.fromISO(`${input.semesterEnd}T17:00`, { zone: tzOf(input) });
  return null;
}

function prepHours(input: PlannerInput, course: Course, d: Deliverable): number {
  const w = Math.min(3, Math.max(0.5, d.weightPct / 15));
  const pace = input.pace[d.type] ?? 1;
  const share = (d.userSharePct ?? 100) / 100;
  return BASE_HOURS[d.type] * w * DIFFICULTY[course.difficulty] * TARGET[course.targetBand] * pace * share;
}

function upkeepHours(input: PlannerInput, course: Course): number {
  return course.credits * 0.55 * DIFFICULTY[course.difficulty] * TARGET[course.targetBand] * (input.pace.upkeep ?? 1);
}

function shiftsInWeek(input: PlannerInput, weekStart: ISODate) {
  const tz = tzOf(input);
  const ws = DateTime.fromISO(weekStart, { zone: tz });
  const we = ws.plus({ weeks: 1 });
  const listed = input.shifts.filter((s) => {
    const t = DateTime.fromISO(s.start);
    return t >= ws && t < we;
  });
  const hasConfirmed = listed.some((s) => s.confirmed);
  const fromPattern = hasConfirmed
    ? []
    : input.shiftPatterns.map((p) => {
        const [s, e] = slotInterval(p, weekStart, tz);
        return {
          start: iso(s),
          end: iso(e),
          offCampus: p.offCampus,
          factor: (p.onCallPct ?? 100) / 100,
          jobLabel: p.jobLabel,
        };
      });
  const concrete = listed.map((s) => ({ start: s.start, end: s.end, offCampus: s.offCampus, factor: 1, jobLabel: s.jobLabel }));
  return { shifts: [...fromPattern, ...concrete], hasConfirmed };
}

// ---------- computeWeeklyLoad ----------

interface Contribution {
  label: string;
  hours: number;
  kind: 'prep' | 'app';
}

export function computeWeeklyLoad(input: PlannerInput): WeekLoad[] {
  const tz = tzOf(input);
  const weeks = weekStarts(input);
  const p = input.profile;
  const demand = new Map<ISODate, Contribution[]>(weeks.map((w) => [w, []]));
  const firstDay = DateTime.fromISO(input.semesterStart, { zone: tz });
  const weekOf = (dt: DateTime): ISODate => {
    const local = dt.setZone(tz);
    const clamped = local < firstDay ? firstDay : local;
    return clamped.startOf('week').toISODate() ?? '';
  };
  const add = (dt: DateTime, c: Contribution) => demand.get(weekOf(dt))?.push(c);

  // Deliverable prep: linear ramp over the lead window (day L = the day before due).
  for (const course of input.courses) {
    for (const d of course.deliverables) {
      const due = effectiveDue(input, d);
      if (!due) continue;
      const total = prepHours(input, course, d);
      const L = LEAD_DAYS[d.type];
      const denom = (L * (L + 1)) / 2;
      const dueDay = due.setZone(tz).startOf('day');
      for (let i = 1; i <= L; i++) {
        const day = dueDay.minus({ days: L - i + 1 });
        add(day, { label: courseLabel(course, d) + (d.status === 'TBA' ? ' (TBA)' : ''), hours: (total * i) / denom, kind: 'prep' });
      }
    }
  }

  // Applications: spread over the 7 days before the deadline.
  for (const app of input.applications) {
    if (SKIP_STAGES.has(app.stage) || app.submittedAt) continue;
    const dueDay = DateTime.fromISO(app.deadline).setZone(tz).startOf('day');
    const hours = app.hours * (input.pace.application ?? 1);
    for (let i = 1; i <= APP_LEAD_DAYS; i++) {
      add(dueDay.minus({ days: i }), { label: `${app.company} application`, hours: hours / APP_LEAD_DAYS, kind: 'app' });
    }
  }

  const career = input.goals.find((g) => g.type === 'career');
  const sleepH = slotHours({ start: p.sleepStart, end: p.sleepEnd }) * 7;

  return weeks.map((weekStart, idx) => {
    const weekNumber = idx + 1;
    const isBreak = input.breakWeeks.includes(weekStart);
    const ws = DateTime.fromISO(weekStart, { zone: tz });
    const we = ws.plus({ weeks: 1 });

    const classesH = isBreak
      ? 0
      : input.courses.reduce(
          (sum, c) => sum + c.classMeetings.filter((m) => slotRuns(m, weekNumber)).reduce((s, m) => s + slotHours(m), 0),
          0,
        );
    const { shifts, hasConfirmed } = shiftsInWeek(input, weekStart);
    const shiftH = shifts.reduce((s, x) => s + hoursOf(x.start, x.end) * x.factor, 0);
    const offCampusH = round1(shifts.filter((x) => x.offCampus).reduce((s, x) => s + hoursOf(x.start, x.end), 0));
    const protectedH = input.protectedBlocks.filter((b) => slotRuns(b, weekNumber)).reduce((s, b) => s + slotHours(b), 0);
    const eventsH = input.oneOffEvents.reduce((s, e) => {
      const a = DateTime.max(DateTime.fromISO(e.start), ws);
      const b = DateTime.min(DateTime.fromISO(e.end), we);
      return s + Math.max(0, b.diff(a, 'hours').hours);
    }, 0);
    const free = 168 - sleepH - classesH - shiftH - protectedH - p.commuteH - p.livingTimeH - p.socialReserveH - eventsH;
    const capacityH = round1(Math.max(0, free * (1 - p.slack)));

    const contributions = demand.get(weekStart) ?? [];
    const upkeep = input.courses.reduce((s, c) => s + upkeepHours(input, c), 0) * (isBreak ? 0.3 : 1);
    const buffer = career && weekStart <= career.endDate ? 3 : 0;
    const demandH = round1(upkeep + buffer + contributions.reduce((s, c) => s + c.hours, 0));

    const load = capacityH <= 0 ? (demandH > 0 ? 9.99 : 0) : Math.round((demandH / capacityH) * 100) / 100;
    const status: LoadStatus = load > 1 ? 'red' : load > 0.85 ? 'amber' : 'green';

    // Top items: biggest prep contributors; applications are grouped.
    const byLabel = new Map<string, number>();
    const apps = new Set<string>();
    for (const c of contributions) {
      if (c.kind === 'app') {
        apps.add(c.label);
        continue;
      }
      byLabel.set(c.label, (byLabel.get(c.label) ?? 0) + c.hours);
    }
    const appCount = apps.size;
    const appHours = contributions.filter((c) => c.kind === 'app').reduce((s, c) => s + c.hours, 0);
    if (appCount === 1) byLabel.set([...apps][0], appHours);
    if (appCount > 1) byLabel.set(`${appCount} applications`, appHours);
    const topItems = [...byLabel.entries()]
      .filter(([, h]) => h >= 1)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 3)
      .map(([label]) => label);

    // ⚡ days with 2+ graded items due.
    const dueCount = new Map<ISODate, number>();
    for (const course of input.courses) {
      for (const d of course.deliverables) {
        if (!d.due || d.status === 'done' || d.weightPct <= 0) continue;
        const local = DateTime.fromISO(d.due).setZone(tz);
        if (local < ws || local >= we) continue;
        const day = local.toISODate() ?? '';
        dueCount.set(day, (dueCount.get(day) ?? 0) + 1);
      }
    }
    const sameDayFlags = [...dueCount.entries()].filter(([, n]) => n >= 2).map(([day]) => day).sort();

    return {
      weekStart,
      weekNumber,
      capacityH,
      demandH,
      load,
      status,
      confidence: hasConfirmed || input.shiftPatterns.length === 0 ? 'confirmed' : 'estimated',
      sameDayFlags,
      offCampusH,
      overWorkCap: p.intlWorkCap && offCampusH > 24 && !isBreak,
      topItems,
    };
  });
}

// ---------- schedulers ----------

interface Task {
  id: string;
  title: string;
  kind: PlanBlock['kind'];
  hours: number; // whole hours
  windowStart: DateTime;
  due: DateTime;
  priority: number;
}

function goalPriority(input: PlannerInput, type: 'academic' | 'career'): number {
  const g = input.goals.filter((x) => x.type === type).sort((a, b) => a.priority - b.priority)[0];
  return g ? g.priority : 4;
}

function buildTasks(input: PlannerInput, from: DateTime): Task[] {
  const tz = tzOf(input);
  const tasks: Task[] = [];
  const academic = goalPriority(input, 'academic');
  const careerP = goalPriority(input, 'career');
  for (const course of input.courses) {
    for (const d of course.deliverables) {
      const due = effectiveDue(input, d);
      if (!due || due <= from) continue;
      const hours = Math.ceil(prepHours(input, course, d) - 1e-9);
      if (hours <= 0) continue;
      tasks.push({
        id: `prep:${d.id}`,
        title: d.type === 'midterm' || d.type === 'final' ? `${course.code} ${d.title.toLowerCase()} prep` : `${course.code} ${d.title}`,
        kind: 'study',
        hours,
        windowStart: due.minus({ days: LEAD_DAYS[d.type] }),
        due,
        priority: academic,
      });
    }
  }
  for (const app of input.applications) {
    if (SKIP_STAGES.has(app.stage) || app.submittedAt) continue;
    const due = DateTime.fromISO(app.deadline);
    if (due <= from) continue;
    tasks.push({
      id: `app:${app.id}`,
      title: `${app.company} application`,
      kind: 'application',
      hours: Math.ceil(app.hours - 1e-9),
      windowStart: due.minus({ days: APP_LEAD_DAYS }),
      due,
      priority: careerP,
    });
  }
  weekStarts(input).forEach((weekStart) => {
    const ws = DateTime.fromISO(weekStart, { zone: tz });
    const we = ws.plus({ weeks: 1 });
    if (we <= from) return;
    const isBreak = input.breakWeeks.includes(weekStart);
    for (const course of input.courses) {
      const hours = Math.ceil(upkeepHours(input, course) * (isBreak ? 0.3 : 1) - 1e-9);
      tasks.push({
        id: `upkeep:${course.id}:${weekStart}`,
        title: `${course.code} weekly review`,
        kind: 'study',
        hours,
        windowStart: ws,
        due: we,
        priority: academic,
      });
    }
  });
  return tasks.sort(
    (a, b) => a.due.toMillis() - b.due.toMillis() || a.priority - b.priority || a.id.localeCompare(b.id),
  );
}

type Interval = [number, number]; // epoch ms

/** Busy intervals per local date: classes, shifts, protected time, one-off events. */
function busyByDay(input: PlannerInput): Map<ISODate, Interval[]> {
  const tz = tzOf(input);
  const map = new Map<ISODate, Interval[]>();
  const put = (s: DateTime, e: DateTime) => {
    let day = s.setZone(tz).startOf('day');
    const last = e.setZone(tz).startOf('day');
    while (day <= last) {
      const key = day.toISODate() ?? '';
      const arr = map.get(key) ?? [];
      arr.push([s.toMillis(), e.toMillis()]);
      map.set(key, arr);
      day = day.plus({ days: 1 });
    }
  };
  weekStarts(input).forEach((weekStart, idx) => {
    const weekNumber = idx + 1;
    if (!input.breakWeeks.includes(weekStart)) {
      for (const c of input.courses) for (const m of c.classMeetings) if (slotRuns(m, weekNumber)) put(...slotInterval(m, weekStart, tz));
    }
    for (const b of input.protectedBlocks) if (slotRuns(b, weekNumber)) put(...slotInterval(b, weekStart, tz));
    for (const s of shiftsInWeek(input, weekStart).shifts) put(DateTime.fromISO(s.start), DateTime.fromISO(s.end));
  });
  for (const e of input.oneOffEvents) put(DateTime.fromISO(e.start), DateTime.fromISO(e.end));
  return map;
}

function overlaps(list: Interval[] | undefined, s: number, e: number): boolean {
  return !!list && list.some(([a, b]) => s < b && a < e);
}

function rankedOptions(input: PlannerInput, unplaced: UnplacedItem[]): UnplacedOption[] {
  if (unplaced.length === 0) return [];
  const total = unplaced.reduce((s, u) => s + u.hours, 0);
  const options: UnplacedOption[] = [];
  // Never suggest giving up personal or protected time; ease off the lowest-priority career/academic goal.
  const lowest = input.goals
    .filter((g) => g.type === 'career' || g.type === 'academic')
    .sort((a, b) => b.priority - a.priority)[0];
  if (lowest) {
    const hours = Math.min(total, 3);
    options.push({
      kind: 'reduce_goal',
      text:
        lowest.type === 'career'
          ? `Do one fewer application this week (frees ${hours} h)`
          : `Trim optional review time this week (frees ${hours} h)`,
      hoursFreed: hours,
    });
  }
  const longest = [...input.shiftPatterns].sort((a, b) => slotHours(b) - slotHours(a))[0];
  if (longest) {
    const h = Math.round(slotHours(longest));
    options.push({
      kind: 'shift_message',
      text: `Ask your manager to swap your ${longest.day.charAt(0)}${longest.day.slice(1).toLowerCase()} ${longest.jobLabel} shift (frees ${h} h)`,
      hoursFreed: h,
    });
  }
  const aCourse = input.courses.find((c) => c.targetBand === 'A');
  if (aCourse) {
    options.push({
      kind: 'lower_target',
      text: `Aim for a B instead of an A in ${aCourse.code} (frees about 4 h)`,
      hoursFreed: 4,
    });
  }
  options.push({
    kind: 'use_social_reserve',
    text: `Use some of your weekly free time (frees up to ${input.profile.socialReserveH} h)`,
    hoursFreed: input.profile.socialReserveH,
  });
  return options;
}

function schedule(input: PlannerInput, opts: { from: ISODateTime; locked?: PlanBlock[] }): ScheduleResult {
  const tz = tzOf(input);
  const from = DateTime.fromISO(opts.from);
  const locked = opts.locked ?? [];
  const lockedIds = new Set(locked.map((b) => b.id));
  const busy = busyByDay(input);
  const perDay = new Map<ISODate, number>();
  const perTaskDay = new Map<string, number>();
  const dayKey = (ms: number) => DateTime.fromMillis(ms, { zone: tz }).toISODate() ?? '';

  for (const b of locked) {
    const s = DateTime.fromISO(b.start).toMillis();
    const e = DateTime.fromISO(b.end).toMillis();
    const key = dayKey(s);
    busy.set(key, [...(busy.get(key) ?? []), [s, e]]);
    perDay.set(key, (perDay.get(key) ?? 0) + (e - s) / 3_600_000);
    perTaskDay.set(`${b.taskId}|${key}`, (perTaskDay.get(`${b.taskId}|${key}`) ?? 0) + 1);
  }

  const startMin = minutes(input.profile.preferredStudyStart);
  const endMin = minutes(input.profile.preferredStudyEnd);
  const cap = input.profile.maxFlexHoursPerDay;
  const blocks: PlanBlock[] = [...locked];
  const unplaced: UnplacedItem[] = [];

  for (const task of buildTasks(input, from)) {
    let remaining = 0;
    const lo = DateTime.max(task.windowStart, from);
    for (let n = 0; n < task.hours; n++) {
      const id = `${task.id}#${n + 1}`;
      if (lockedIds.has(id)) continue;
      let placed = false;
      let day = lo.setZone(tz).startOf('day');
      const lastDay = task.due.setZone(tz).startOf('day');
      while (!placed && day <= lastDay) {
        const key = day.toISODate() ?? '';
        if ((perDay.get(key) ?? 0) + 1 <= cap && (perTaskDay.get(`${task.id}|${key}`) ?? 0) < 2) {
          for (let m = Math.ceil(startMin / 60) * 60; m + 60 <= endMin; m += 60) {
            const s = day.plus({ minutes: m });
            const e = s.plus({ hours: 1 });
            if (s < lo || e > task.due) continue;
            const sm = s.toMillis();
            const em = e.toMillis();
            if (overlaps(busy.get(key), sm, em)) continue;
            busy.set(key, [...(busy.get(key) ?? []), [sm, em]]);
            perDay.set(key, (perDay.get(key) ?? 0) + 1);
            perTaskDay.set(`${task.id}|${key}`, (perTaskDay.get(`${task.id}|${key}`) ?? 0) + 1);
            blocks.push({ id, taskId: task.id, title: task.title, kind: task.kind, start: iso(s), end: iso(e), pinned: false, done: false });
            placed = true;
            break;
          }
        }
        day = day.plus({ days: 1 });
      }
      if (!placed) remaining += 1;
    }
    if (remaining > 0) {
      unplaced.push({
        taskId: task.id,
        title: task.title,
        hours: remaining,
        reason: `No free time before ${formatDateTime(iso(task.due), tz)}`,
      });
    }
  }

  blocks.sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
  return { blocks, unplaced, options: rankedOptions(input, unplaced) };
}

export function buildScheduleSimple(input: PlannerInput, opts: { from: ISODateTime; locked?: PlanBlock[] }): ScheduleResult {
  return schedule(input, opts);
}

export function buildSchedule(input: PlannerInput, opts: { from: ISODateTime; locked?: PlanBlock[] }): ScheduleResult {
  return schedule(input, opts);
}

// ---------- rebalance ----------

function applyChange(input: PlannerInput, change: ChangeEvent): PlannerInput {
  const next = structuredClone(input);
  switch (change.type) {
    case 'add_event':
      next.oneOffEvents.push(change.event);
      break;
    case 'remove_event':
      next.oneOffEvents = next.oneOffEvents.filter((e) => e.id !== change.eventId);
      break;
    case 'add_shift':
      next.shifts.push(change.shift);
      break;
    case 'confirm_week_shifts': {
      const tz = tzOf(next);
      const ws = DateTime.fromISO(change.weekStart, { zone: tz });
      const we = ws.plus({ weeks: 1 });
      next.shifts = next.shifts.filter((s) => {
        const t = DateTime.fromISO(s.start);
        return t < ws || t >= we;
      });
      next.shifts.push(...change.shifts.map((s) => ({ ...s, confirmed: true })));
      break;
    }
    case 'edit_deliverable':
      next.courses = next.courses.map((c) => ({
        ...c,
        deliverables: c.deliverables.map((d) => (d.id === change.deliverable.id ? change.deliverable : d)),
      }));
      break;
    case 'checkin':
      next.checkins.push(change.checkin);
      break;
  }
  return next;
}

export function rebalance(
  input: PlannerInput,
  current: ScheduleResult,
  change: ChangeEvent,
  now: ISODateTime,
): { input: PlannerInput; result: RebalanceResult } {
  const newInput = applyChange(input, change);
  const nowDt = DateTime.fromISO(now);
  const horizon = nowDt.plus({ days: 21 });
  const busy = busyByDay(newInput);
  const tz = tzOf(newInput);
  const checkin = change.type === 'checkin' ? change.checkin.results : {};
  const validTasks = new Map(buildTasks(newInput, nowDt).map((t) => [t.id, t.hours]));

  // Keep every block that still fits; only conflicting or unfinished blocks are re-placed.
  const keep: PlanBlock[] = [];
  for (const b of current.blocks) {
    const result = checkin[b.id];
    const block = result === 'done' ? { ...b, done: true } : b;
    const start = DateTime.fromISO(b.start);
    if (block.done || block.pinned) {
      keep.push(block);
      continue;
    }
    if (result === 'not_done' || result === 'partly') continue; // carried over: re-placed later
    if (start < nowDt || start > horizon) {
      keep.push(block);
      continue;
    }
    const n = Number(b.id.split('#').pop());
    const hours = validTasks.get(b.taskId);
    if (hours === undefined || n > hours) continue; // task gone or shorter
    const key = start.setZone(tz).toISODate() ?? '';
    if (overlaps(busy.get(key), start.toMillis(), DateTime.fromISO(b.end).toMillis())) continue;
    keep.push(block);
  }

  const schedule = buildSchedule(newInput, { from: now, locked: keep });
  const before = new Map(current.blocks.map((b) => [b.id, b]));
  const after = new Map(schedule.blocks.map((b) => [b.id, b]));
  const moved: MovedBlock[] = [];
  const added: PlanBlock[] = [];
  const removed: PlanBlock[] = [];
  for (const b of schedule.blocks) {
    const old = before.get(b.id);
    if (!old) added.push(b);
    else if (old.start !== b.start || old.end !== b.end) {
      moved.push({ blockId: b.id, title: b.title, from: { start: old.start, end: old.end }, to: { start: b.start, end: b.end } });
    }
  }
  for (const b of current.blocks) if (!after.has(b.id)) removed.push(b);

  return { input: newInput, result: { schedule, diff: { moved, added, removed, protectedTouched: false } } };
}

// ---------- suggestFixes ----------

export function suggestFixes(input: PlannerInput, weeks: WeekLoad[]): FixSuggestion[] {
  const tz = tzOf(input);
  const out: FixSuggestion[] = [];
  weeks.forEach((week, i) => {
    if (week.status !== 'red') return;
    const ws = DateTime.fromISO(week.weekStart, { zone: tz });
    const candidates: { course: Course; d: Deliverable; hours: number }[] = [];
    for (const course of input.courses) {
      for (const d of course.deliverables) {
        const due = effectiveDue(input, d);
        if (!due) continue;
        const local = due.setZone(tz);
        if (local >= ws && local < ws.plus({ weeks: 2 })) candidates.push({ course, d, hours: prepHours(input, course, d) });
      }
    }
    candidates.sort((a, b) => b.hours - a.hours || a.d.id.localeCompare(b.d.id));
    const excess = week.demandH - week.capacityH * 0.85;
    let suggested = false;
    for (const c of candidates.slice(0, 2)) {
      for (let j = i - 1; j >= Math.max(0, i - 3); j--) {
        const target = weeks[j];
        const room = Math.floor(target.capacityH * 0.85 - target.demandH);
        if (room < 1) continue;
        const hoursMoved = Math.max(1, Math.min(room, Math.ceil(c.hours * 0.4), Math.ceil(excess)));
        const name = c.d.type === 'midterm' || c.d.type === 'final' ? `${c.d.title.toLowerCase()} prep` : c.d.title;
        out.push({
          weekStart: week.weekStart,
          taskId: `prep:${c.d.id}`,
          text: `Start ${c.course.code} ${name} in week ${target.weekNumber} (moves ${hoursMoved} h)`,
          hoursMoved,
          toWeekStart: target.weekStart,
        });
        suggested = true;
        break;
      }
    }
    if (!suggested) {
      out.push({
        weekStart: week.weekStart,
        taskId: '',
        text: 'No earlier week has room. See the options under unplaced hours on This week.',
        hoursMoved: 0,
        toWeekStart: week.weekStart,
      });
    }
  });
  return out;
}

// ---------- playbooks ----------

export function goalTemplates(): GoalTemplate[] {
  return [
    {
      key: 'applications',
      type: 'career',
      title: '10 internship applications by Nov 30',
      target: '10 applications',
      description: 'Juggle plans 2.5 h per tailored application in the week before each deadline.',
      defaultPriority: 1,
    },
    {
      key: 'gpa',
      type: 'academic',
      title: '3.7+ GPA this term',
      target: '3.7 GPA',
      description: 'Juggle plans more prep time for courses where you aim for an A.',
      defaultPriority: 2,
    },
    {
      key: 'work-hours',
      type: 'work',
      title: '12–15 work hours a week',
      target: '15 hours a week',
      description: 'Juggle warns you when a week has more shifts than your target.',
      defaultPriority: 3,
    },
    {
      key: 'family',
      type: 'personal',
      title: 'Sunday family time',
      target: '4 h every Sunday',
      description: 'Juggle never plans study blocks in protected time.',
      defaultPriority: 4,
    },
  ];
}

export function defaultProfile(): Profile {
  return {
    timezone: DEFAULT_TZ,
    sleepStart: '23:00',
    sleepEnd: '07:00',
    livingTimeH: 21,
    socialReserveH: 7,
    commuteH: 5,
    slack: 0.1,
    maxFlexHoursPerDay: 6,
    intlWorkCap: false,
    preferredStudyStart: '08:00',
    preferredStudyEnd: '22:00',
    notifications: { email: true, crunch: true, deadlines: true, weeklyReview: true },
  };
}

export function emptyPlannerInput(term: { start: ISODate; end: ISODate; breakWeeks: ISODate[] }): PlannerInput {
  return {
    semesterStart: term.start,
    semesterEnd: term.end,
    breakWeeks: [...term.breakWeeks],
    profile: defaultProfile(),
    goals: [],
    courses: [],
    shiftPatterns: [],
    shifts: [],
    protectedBlocks: [],
    applications: [],
    oneOffEvents: [],
    checkins: [],
    weeklyReviews: [],
    pace: {},
    grades: [],
  };
}

export function applyPlaybooks(input: PlannerInput, today: ISODate): PlannerInput {
  const next = structuredClone(input);
  const tz = tzOf(next);
  for (const goal of next.goals) {
    if (goal.type !== 'career') continue;
    const match = goal.target.match(/\d+/);
    if (!match) continue;
    const target = Number(match[0]);
    const prefix = `playbook:${goal.id}:`;
    const own = next.applications.filter((a) => !a.id.startsWith(prefix));
    const need = target - own.length;
    next.applications = own;
    if (need <= 0) continue;
    const start = DateTime.fromISO(today, { zone: tz });
    const end = DateTime.fromISO(goal.endDate, { zone: tz });
    const span = Math.max(0, end.diff(start, 'days').days);
    for (let k = 1; k <= need; k++) {
      const n = own.length + k;
      const day = span > 0 ? start.plus({ days: Math.round((span * k) / need) }) : end;
      next.applications.push({
        id: `${prefix}${n}`,
        company: 'TBD',
        role: `Application ${n} of ${target}`,
        deadline: iso(DateTime.fromISO(`${day.toISODate()}T23:59`, { zone: tz })),
        hours: 2.5,
        stage: 'researching',
        source: 'playbook',
      });
    }
  }
  return next;
}

export function validateInput(input: PlannerInput): Issue[] {
  const issues: Issue[] = [];
  if (input.goals.length > 4) {
    issues.push({ field: 'goals', severity: 'error', message: 'Pick up to 4 goals. Fewer goals make better plans.' });
  }
  input.goals.forEach((g, i) => {
    if (!/\d/.test(g.target)) {
      issues.push({ field: `goals[${i}].target`, severity: 'error', message: "Add a number so Juggle can track it, e.g. '10 applications'." });
    }
  });
  const tz = tzOf(input);
  const termStart = DateTime.fromISO(input.semesterStart, { zone: tz });
  const termEnd = DateTime.fromISO(input.semesterEnd, { zone: tz }).endOf('day');
  input.courses.forEach((c, ci) => {
    const sum = c.deliverables.reduce((s, d) => s + d.weightPct, 0);
    if (c.deliverables.length > 0 && Math.round(sum) !== 100) {
      issues.push({ field: `courses[${ci}].deliverables`, severity: 'warning', message: `${c.code} weights add up to ${Math.round(sum)}%. Check the syllabus.` });
    }
    c.deliverables.forEach((d, di) => {
      const base = `courses[${ci}].deliverables[${di}]`;
      if (d.weightPct > 45) {
        issues.push({ field: `${base}.weightPct`, severity: 'warning', message: `A ${d.weightPct}% ${d.type === 'final' ? 'final' : 'item'} is unusual. Check the weight.` });
      }
      if (d.status === 'TBA') {
        issues.push({ field: `${base}.due`, severity: 'info', message: `${d.title} date TBA. Update it when the exam schedule is out.` });
      }
      if (d.type === 'project' && d.userSharePct === undefined) {
        issues.push({ field: `${base}.userSharePct`, severity: 'info', message: 'Set your share of this group project (default 50%).' });
      }
      if (d.due) {
        const due = DateTime.fromISO(d.due);
        if (due < termStart || due > termEnd) {
          issues.push({ field: `${base}.due`, severity: 'warning', message: `${c.code} ${d.title} is due ${due.setZone(tz).toFormat('LLL d', { locale: 'en-US' })}, outside the semester.` });
        }
      }
    });
  });
  if (slotHours({ start: input.profile.sleepStart, end: input.profile.sleepEnd }) < 6) {
    issues.push({ field: 'profile.sleepStart', severity: 'warning', message: "That's under 6 hours of sleep. Juggle plans around it, but it's tight." });
  }
  const usualOffCampus = input.shiftPatterns.filter((p) => p.offCampus).reduce((s, p) => s + slotHours(p), 0);
  if (input.profile.intlWorkCap && usualOffCampus > 24) {
    issues.push({ field: 'shiftPatterns', severity: 'warning', message: `Your usual week is ${round1(usualOffCampus)} h off-campus. The limit during classes is 24 h.` });
  }
  return issues;
}

const IRCC_URL =
  'https://www.canada.ca/en/immigration-refugees-citizenship/services/study-canada/work/work-off-campus.html';

export function workCapMessages(weeks: WeekLoad[]): string[] {
  const over = weeks.filter((w) => w.overWorkCap);
  if (over.length === 0) return [];
  return over.map(
    (w) =>
      `Week ${w.weekNumber} (${DateTime.fromISO(w.weekStart).toFormat('LLL d', { locale: 'en-US' })}): ${round1(w.offCampusH)} h of off-campus work. ` +
      `That's over the 24 h weekly limit for international students during classes. Planning aid only, not legal advice. ${IRCC_URL}`,
  );
}
