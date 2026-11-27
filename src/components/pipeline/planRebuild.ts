/**
 * Keeps the study plan in step when the planner input changes outside "Something came up"
 * (an application moves stage, a pack is added, a course target changes).
 *
 * Same approach as "See fixes" on the radar: every current block is locked, so nothing the student
 * has already seen moves. Only the future, unfinished blocks of the tasks that changed are released,
 * and `buildPlanSchedule` places whatever is still needed in the free time.
 */
import { isCarry, keepCarried } from '../../lib/carry';
import type { StudyRules } from '../../logic';
import { buildPlanSchedule } from '../../lib/engine';
import { hoursBetween } from '../../lib/format';
import type { ApplicationTask, ISODateTime, PlanBlock, PlannerInput, ScheduleResult } from '../../types';

const time = (value: ISODateTime) => Date.parse(value);

/** True when an application still needs plan time (same rule as the workload model). */
export function needsPlanTime(app: ApplicationTask): boolean {
  return !app.submittedAt && app.stage !== 'applied' && app.stage !== 'offer' && app.stage !== 'rejected';
}

/** True when a block belongs to one of these applications (including carried-over work). */
export function isApplicationBlock(block: Pick<PlanBlock, 'taskId'>, appIds: ReadonlySet<string>): boolean {
  for (const id of appIds) {
    if (block.taskId === `app:${id}` || block.taskId.startsWith(`carry:app:${id}#`)) return true;
  }
  return false;
}

/** Applications whose planned work differs between two lists (added, removed, resized, moved stage). */
export function changedApplicationIds(before: ApplicationTask[], after: ApplicationTask[]): Set<string> {
  const key = (a: ApplicationTask | undefined) => (a && needsPlanTime(a) ? JSON.stringify([a.deadline, a.hours, a.company]) : '');
  const beforeById = new Map(before.map((a) => [a.id, a]));
  const afterById = new Map(after.map((a) => [a.id, a]));
  const ids = new Set([...beforeById.keys(), ...afterById.keys()]);
  return new Set([...ids].filter((id) => key(beforeById.get(id)) !== key(afterById.get(id))));
}

/** Blocks a rebuild may replace: not done, not started yet. */
function isFuture(block: PlanBlock, now: ISODateTime): boolean {
  return !block.done && time(block.start) >= time(now);
}

export interface RebuildResult {
  /** The schedule to save with the new input (null when there wasn't one to keep in step). */
  schedule: ScheduleResult | null;
  /** True when the planner couldn't run, so new work may be missing from the plan. */
  stale: boolean;
  /** Planned hours of the released tasks, before and after. */
  hoursBefore: number;
  hoursAfter: number;
}

const total = (blocks: PlanBlock[]) => blocks.reduce((s, b) => s + hoursBetween(b.start, b.end), 0);

/**
 * Rebuilds `schedule` for `next`, releasing only the future blocks matched by `release`.
 * Carried-over check-in work can't be recreated from the input, so it is released only when `drop` says
 * it is no longer needed.
 * Never throws: if planning isn't available it returns the old schedule minus the blocks matched by
 * `drop` (work that is no longer needed), with `stale: true`.
 */
export function rebuildPlan(
  next: PlannerInput,
  schedule: ScheduleResult | null,
  now: ISODateTime,
  opts: { release: (b: PlanBlock) => boolean; drop?: (b: Pick<PlanBlock, 'taskId'>) => boolean; method?: StudyRules },
): RebuildResult {
  if (!schedule) return { schedule: null, stale: false, hoursBefore: 0, hoursAfter: 0 };
  const gone = (x: Pick<PlanBlock, 'taskId'>) => opts.drop?.(x) ?? false;
  const released = schedule.blocks.filter((b) => isFuture(b, now) && opts.release(b) && (!isCarry(b) || gone(b)));
  const releasedIds = new Set(released.map((b) => b.id));
  const releasedTasks = new Set(released.map((b) => b.taskId));
  const locked = schedule.blocks.filter((b) => !releasedIds.has(b.id));
  const lockedIds = new Set(locked.map((b) => b.id));
  const hoursBefore = total(released);
  const hoursIn = (blocks: PlanBlock[]) => total(blocks.filter((b) => releasedTasks.has(b.taskId) && !lockedIds.has(b.id)));
  try {
    const built = keepCarried(schedule, buildPlanSchedule(next, { from: now, locked, ...(opts.method ? { method: opts.method } : {}) }), locked, gone);
    return { schedule: built, stale: false, hoursBefore, hoursAfter: hoursIn(built.blocks) };
  } catch {
    const blocks = opts.drop ? schedule.blocks.filter((b) => !(isFuture(b, now) && opts.drop?.(b))) : schedule.blocks;
    return { schedule: { ...schedule, blocks }, stale: true, hoursBefore, hoursAfter: hoursIn(blocks) };
  }
}

/** The plan after the list of applications changes. Keeps the schedule as it is when no planned work changed. */
export function rebuildForApplications(
  before: PlannerInput,
  next: PlannerInput,
  schedule: ScheduleResult | null,
  now: ISODateTime,
): RebuildResult {
  const changed = changedApplicationIds(before.applications, next.applications);
  if (changed.size === 0) return { schedule, stale: false, hoursBefore: 0, hoursAfter: 0 };
  const nextById = new Map(next.applications.map((a) => [a.id, a]));
  const gone = new Set(
    [...changed].filter((id) => {
      const app = nextById.get(id);
      return !app || !needsPlanTime(app);
    }),
  );
  // Pinned chunks of an application still being worked on stay put, unless they end after its deadline.
  const release = (b: PlanBlock) => {
    if (!isApplicationBlock(b, changed)) return false;
    if (!b.pinned || isApplicationBlock(b, gone)) return true;
    const app = [...changed].map((id) => nextById.get(id)).find((a) => a && isApplicationBlock(b, new Set([a.id])));
    return !!app && time(b.end) > time(app.deadline);
  };
  const result = rebuildPlan(next, schedule, now, { release, drop: (b) => isApplicationBlock(b, gone) });
  // If the only change was work going away, dropping its blocks is all the plan needed.
  return result.stale && gone.size === changed.size ? { ...result, stale: false } : result;
}
