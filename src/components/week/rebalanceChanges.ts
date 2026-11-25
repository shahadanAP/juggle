import type { ChangeEvent, RebalanceResult } from '../../types';

export interface RememberedChange {
  change: ChangeEvent;
  /** One line describing the change, written against the plan from before it ("You removed Dentist."). */
  summary: string;
}

/**
 * Remembers which change produced a rebalance result, so the Rebalance card can explain it and
 * "Edit" can reopen the form, even after the student leaves /week and comes back.
 * `UserState.lastRebalance` doesn't store the change itself (see the report's Requests).
 * Keyed by the result object, which stays the same while the rebalance is pending.
 */
const changes = new WeakMap<RebalanceResult, RememberedChange>();

export function rememberChange(result: RebalanceResult, change: ChangeEvent, summary: string): void {
  changes.set(result, { change, summary });
}

export function changeFor(result: RebalanceResult | null | undefined): RememberedChange | null {
  return result ? (changes.get(result) ?? null) : null;
}
