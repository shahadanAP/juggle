// The simple scheduler: one-hour blocks, earliest deadline first, only in free study time.
// Hours that don't fit are always reported as unplaced. Locked blocks stay exactly as they are.
import type { ISODate, ISODateTime, PlanBlock, PlannerInput, ScheduleResult, UnplacedItem } from '../types';
import { overlaps } from './busy.js';
import { countedShare } from './progress.js';
import { studySlots, type StudySlot } from './slots.js';
import { schedulerTasks, type SchedulerTask } from './tasks.js';
import { deadlineText, elapsedHours, instantMs, localDateOf, toIso, zoneOf } from './time.js';

const MAX_PER_TASK_PER_DAY = 2;
const EPS = 1e-6;

/** The plan being built: what is still free and what each day already holds. */
interface Plan {
  slots: StudySlot[];
  taken: Set<number>; // slot start times
  ids: Set<string>;
  dayHours: Map<ISODate, number>;
  taskDays: Map<string, number>; // blocks per task per day
  blocks: PlanBlock[];
}

const taskDayKey = (taskId: string, date: ISODate) => `${taskId}|${date}`;

function addToDay(plan: Plan, taskId: string, date: ISODate, hours: number): void {
  plan.dayHours.set(date, (plan.dayHours.get(date) ?? 0) + hours);
  const key = taskDayKey(taskId, date);
  plan.taskDays.set(key, (plan.taskDays.get(key) ?? 0) + 1);
}

/** Locked blocks take their time and count towards the daily limits, whether or not they were done. */
function keepLocked(plan: Plan, zone: string, locked: PlanBlock[]): void {
  for (const block of locked) {
    if (plan.ids.has(block.id)) continue;
    const span = { startMs: instantMs(block.start), endMs: instantMs(block.end) };
    plan.ids.add(block.id);
    plan.blocks.push({ ...block });
    addToDay(plan, block.taskId, localDateOf(block.start, zone), elapsedHours(span.startMs, span.endMs));
    plan.slots = plan.slots.filter((slot) => !overlaps(slot, span));
  }
}

/** Hours of a task already handled by locked blocks (see `countedShare`). */
function handledHours(input: PlannerInput, locked: PlanBlock[], taskId: string, fromMs: number): number {
  return locked
    .filter((b) => b.taskId === taskId)
    .reduce((sum, b) => sum + elapsedHours(instantMs(b.start), instantMs(b.end)) * countedShare(input, b, fromMs), 0);
}

/** The next unused `<taskId>#<n>`. */
function nextId(plan: Plan, taskId: string): string {
  let n = 1;
  while (plan.ids.has(`${taskId}#${n}`)) n += 1;
  const id = `${taskId}#${n}`;
  plan.ids.add(id);
  return id;
}

/** Puts up to `wanted` blocks in the earliest slots from `earliestMs` to the deadline. Returns the rest. */
function fill(plan: Plan, input: PlannerInput, task: SchedulerTask, earliestMs: number, wanted: number): number {
  let left = wanted;
  for (const slot of plan.slots) {
    if (left === 0) break;
    if (plan.taken.has(slot.startMs) || slot.startMs < earliestMs || slot.endMs > task.dueMs) continue;
    if ((plan.dayHours.get(slot.date) ?? 0) + 1 > input.profile.maxFlexHoursPerDay + EPS) continue;
    if ((plan.taskDays.get(taskDayKey(task.id, slot.date)) ?? 0) >= MAX_PER_TASK_PER_DAY) continue;
    plan.taken.add(slot.startMs);
    addToDay(plan, task.id, slot.date, 1);
    plan.blocks.push({
      id: nextId(plan, task.id),
      taskId: task.id,
      title: task.title,
      kind: task.kind,
      start: toIso(slot.startMs),
      end: toIso(slot.endMs),
      pinned: false,
      done: false,
    });
    left -= 1;
  }
  return left;
}

function byStart(a: PlanBlock, b: PlanBlock): number {
  return instantMs(a.start) - instantMs(b.start) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

export function buildScheduleSimple(
  input: PlannerInput,
  opts: { from: ISODateTime; locked?: PlanBlock[] },
): ScheduleResult {
  const fromMs = instantMs(opts.from);
  // Work whose deadline has passed has no time left to be planned in.
  const tasks = schedulerTasks(input).filter((t) => t.dueMs > fromMs);
  const untilMs = Math.max(fromMs, ...tasks.map((t) => t.dueMs));
  const plan: Plan = {
    slots: studySlots(input, fromMs, untilMs),
    taken: new Set(),
    ids: new Set(),
    dayHours: new Map(),
    taskDays: new Map(),
    blocks: [],
  };
  keepLocked(plan, zoneOf(input), opts.locked ?? []);
  const kept = [...plan.blocks];
  const unplaced: UnplacedItem[] = [];
  for (const task of tasks) {
    const handled = handledHours(input, kept, task.id, fromMs);
    const wanted = Math.max(0, Math.ceil(Math.ceil(task.hours - EPS) - handled - EPS));
    let left = fill(plan, input, task, task.windowStartMs, wanted);
    // No room in the window: start one lead window earlier.
    if (left > 0) left = fill(plan, input, task, task.extendedStartMs, left);
    if (left > 0) {
      const reason = `No free study time before ${deadlineText(task.dueMs, zoneOf(input))}`;
      unplaced.push({ taskId: task.id, title: task.title, hours: left, reason });
    }
  }
  return { blocks: plan.blocks.sort(byStart), unplaced, options: [] };
}
