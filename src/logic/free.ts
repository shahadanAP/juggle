// Small arithmetic on stretches of time.
import { mergeBusy, type Interval } from './busy.js';

/** The parts of `window` that nothing in `taken` covers, in time order. */
export function gapsIn(window: Interval, taken: Interval[]): Interval[] {
  const gaps: Interval[] = [];
  let from = window.startMs;
  for (const t of mergeBusy(taken)) {
    if (t.endMs <= from) continue;
    if (t.startMs >= window.endMs) break;
    if (t.startMs > from) gaps.push({ startMs: from, endMs: t.startMs });
    from = t.endMs;
  }
  if (from < window.endMs) gaps.push({ startMs: from, endMs: window.endMs });
  return gaps;
}

export const lengthOf = (spans: Interval[]) => spans.reduce((sum, s) => sum + s.endMs - s.startMs, 0);
