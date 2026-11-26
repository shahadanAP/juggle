import { useState } from 'react';
import { useApp } from '../../lib/appState';
import type { PlannerInput } from '../../types';
import { planChange, planErrorMessage, type PlanChange } from './planChange';

/**
 * Applies an addition to the plan (input + rebuilt schedule in one step) and offers Undo.
 * Undo restores the exact plan from before, and only while nothing else has changed since.
 */
export function usePlanChange() {
  const { state, updateState } = useApp();
  const [applied, setApplied] = useState<PlanChange | null>(null);
  const [error, setError] = useState<string | null>(null);
  const canUndo = !!applied && !!state && state.input === applied.after.input && state.schedule === applied.after.schedule;

  /** Returns the change, or null when it couldn't be planned (nothing is saved then). */
  function apply(next: PlannerInput): PlanChange | null {
    if (!state || state.lastRebalance) return null;
    setError(null);
    try {
      const change = planChange(state, next);
      updateState((s) => ({ ...s, input: change.after.input, schedule: change.after.schedule }));
      setApplied(change);
      return change;
    } catch (err) {
      setError(planErrorMessage(err));
      return null;
    }
  }

  function undo() {
    if (!applied || !canUndo) return;
    const { before } = applied;
    updateState((s) => ({ ...s, input: before.input, schedule: before.schedule }));
    setApplied(null);
  }

  function reset() {
    setApplied(null);
    setError(null);
  }

  return { applied, error, canUndo, apply, undo, reset };
}
