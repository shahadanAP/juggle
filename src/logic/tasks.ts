// Work items as the schedulers see them: a window, a deadline and a place in the queue.
import type { GoalType, ISODate, PlanBlock, PlannerInput } from '../types/index.js';
import { buildWorkItems, type WorkItem, type WorkKind } from './demand.js';
import { addDays, instantAt, instantMs, zoneOf } from './time.js';

const DEFAULT_PRIORITY = 4;
const CHUNK_MIN = 60;
const EXAM_CHUNK_MIN = 90;

const BLOCK_KIND: Record<WorkKind, PlanBlock['kind']> = {
  prep: 'study',
  upkeep: 'study',
  application: 'application',
  buffer: 'buffer',
};

const GOAL_FOR: Record<WorkKind, GoalType> = {
  prep: 'academic',
  upkeep: 'academic',
  application: 'career',
  buffer: 'career',
};

export interface SchedulerTask {
  id: string;
  kind: PlanBlock['kind'];
  title: string;
  hours: number; // before rounding
  windowStartMs: number;
  extendedStartMs: number; // one lead window earlier
  dueMs: number;
  /** Aim to finish by this instant when there is room (an apply-by day); dueMs stays the limit. */
  targetMs?: number;
  priority: number; // 1 = most important
  chunkMin: number; // preferred block length for the full scheduler
  dueDate: ISODate; // local date of the deadline
  isDeliverable: boolean; // a graded item with a real due time
  exam?: boolean; // preparation for a midterm or final
}

/** The best (lowest) priority among the goals of the type this work serves. */
function priorityFor(input: PlannerInput, kind: WorkKind): number {
  const matching = input.goals.filter((g) => g.type === GOAL_FOR[kind]).map((g) => g.priority);
  return matching.length > 0 ? Math.min(...matching) : DEFAULT_PRIORITY;
}

function toTask(input: PlannerInput, item: WorkItem): SchedulerTask {
  const zone = zoneOf(input);
  const dayStart = (daysBeforeDue: number) => instantAt(addDays(item.dueDate, -daysBeforeDue), '00:00', zone);
  return {
    id: item.taskId,
    kind: BLOCK_KIND[item.kind],
    title: item.kind === 'prep' ? `${item.label} prep` : item.label,
    hours: item.hours,
    windowStartMs: dayStart(item.leadDays),
    extendedStartMs: dayStart(2 * item.leadDays),
    dueMs: item.dueAt ? instantMs(item.dueAt) : dayStart(0),
    ...(item.targetDate ? { targetMs: instantAt(item.targetDate, '00:00', zone) } : {}),
    priority: priorityFor(input, item.kind),
    chunkMin: item.deliverableType === 'midterm' || item.deliverableType === 'final' ? EXAM_CHUNK_MIN : CHUNK_MIN,
    dueDate: item.dueDate,
    isDeliverable: item.kind === 'prep' && item.dueAt !== null,
    exam: item.deliverableType === 'midterm' || item.deliverableType === 'final',
  };
}

/** Earliest deadline first, then goal priority, then id. */
export const byDeadline = (a: SchedulerTask, b: SchedulerTask) =>
  a.dueMs - b.dueMs || a.priority - b.priority || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export function schedulerTasks(input: PlannerInput): SchedulerTask[] {
  return buildWorkItems(input)
    .map((item) => toTask(input, item))
    .sort(byDeadline);
}
