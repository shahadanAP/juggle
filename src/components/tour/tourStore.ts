// Where the student is in Jot's tour. Kept per account on this device, so a reload carries on from the
// same stop and the tour starts by itself only once.
import { readLocal, writeLocal, type LocalScope } from '../../lib/localData';

/** -1 is Jot's hello; 0 and up are the stops. `null` means no tour is running. */
export type TourStep = number | null;
type Saved = { step: TourStep };

const KEY = 'tour';
const listeners = new Set<() => void>();
/** The tour on screen. Without an account it lives here only. */
let current: { scope: LocalScope; step: TourStep } | null = null;

function set(scope: LocalScope, step: TourStep) {
  current = { scope, step };
  writeLocal(scope, KEY, { step } satisfies Saved);
  listeners.forEach((l) => l());
}

export function subscribeTour(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function tourStep(scope: LocalScope): TourStep {
  if (!current || current.scope !== scope) current = { scope, step: readLocal<Saved>(scope, KEY, { step: null }).step };
  return current.step;
}

/** Setup is done: the tour starts, unless this account has already had it. */
export function beginTour(scope: LocalScope): void {
  if (scope ? readLocal<Saved | null>(scope, KEY, null) === null : tourStep(null) === null) startTour(scope);
}

/** Starts from Jot's hello, whatever happened before ("Take the tour again"). */
export function startTour(scope: LocalScope): void {
  try {
    // Jot introduces itself here, so the corner doesn't say hello a second time.
    localStorage.setItem('juggle:metJot', '1');
  } catch {
    // Private window: two hellos.
  }
  set(scope, -1);
}

export const goToStep = (scope: LocalScope, step: number): void => set(scope, step);
export const endTour = (scope: LocalScope): void => set(scope, null);
