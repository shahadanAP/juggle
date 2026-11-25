import type { PlannerInput, RebalanceDiff, ScheduleResult, UserState, ISODate } from '../../types';
import type { PaceChange } from './reviewModel';

export interface SavedReview {
  weekStart: ISODate;
  changes: PaceChange[];
  /** 'none' = no estimate changed; 'failed' = estimates changed but the plan couldn't be rebuilt. */
  replan: 'none' | 'done' | 'failed';
  diff: RebalanceDiff | null;
  schedule: ScheduleResult;
  /** Everything Undo puts back, exactly. */
  before: Pick<UserState, 'input' | 'schedule' | 'lastRebalance'>;
}

/**
 * The last saved review, keyed by the planner input it produced, so Undo is offered for as long as
 * nothing else has changed the plan (even after visiting another screen), and never after that.
 */
const saved = new WeakMap<PlannerInput, SavedReview>();

export function rememberReview(input: PlannerInput, review: SavedReview): void {
  saved.set(input, review);
}

export function savedReviewFor(state: UserState, weekStart: ISODate): SavedReview | null {
  const entry = saved.get(state.input);
  return entry && entry.weekStart === weekStart && entry.schedule === state.schedule && state.lastRebalance === null ? entry : null;
}
