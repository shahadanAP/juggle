import { keepCarried } from '../../lib/carry';
import { buildPlanSchedule, updatePace } from '../../lib/engine';
import { nowIso } from '../../lib/format';
import type { PlannerInput, ScheduleResult, UserState, WeeklyReview } from '../../types';
import { keepsLocked, lockedForPace, markDone, paceChanges, scheduleDiff } from './reviewModel';
import type { SavedReview } from './reviewUndo';

/** Runs `updatePace`, then replans the tasks whose estimate changed. Throws only when the pace step fails. */
export function saveReview(state: UserState, schedule: ScheduleResult, review: WeeklyReview): { input: PlannerInput; entry: SavedReview } {
  const before = { input: state.input, schedule: state.schedule, lastRebalance: state.lastRebalance };
  const paced = updatePace(state.input, review, schedule);
  const input: PlannerInput = {
    ...paced,
    // The review itself is always kept, once.
    weeklyReviews: [...paced.weeklyReviews.filter((r) => r.weekStart !== review.weekStart), review],
  };
  const changes = paceChanges(state.input.pace, input.pace);
  const ticked = markDone(schedule, review.results);
  let next = ticked;
  let replan: SavedReview['replan'] = 'none';
  if (changes.length > 0) {
    try {
      const now = nowIso();
      const locked = lockedForPace(input, ticked, changes, now);
      const rebuilt = buildPlanSchedule(input, { from: now, locked });
      if (!keepsLocked(rebuilt, locked)) throw new Error('The rebuilt plan moved a locked block.');
      next = keepCarried(ticked, rebuilt, locked);
      replan = 'done';
    } catch {
      replan = 'failed';
    }
  }
  return {
    input,
    entry: {
      weekStart: review.weekStart,
      changes,
      replan,
      diff: replan === 'done' ? scheduleDiff(ticked, next) : null,
      schedule: next,
      before,
    },
  };
}
