// In-person exam sittings: time the student is writing a midterm or final, so nothing else fits there.
import type { PlannerInput } from '../types/index.js';
import { instantMs } from './time.js';

/**
 * How long one exam sitting is assumed to take. A midterm's or final's due time is when the exam
 * starts; the data doesn't say how long it runs, so we assume 2 hours (a common sitting length).
 */
export const EXAM_SITTING_MIN = 120;

/** Only these are sittings; quizzes, assignments and applications are deadlines, not time in a room. */
const SITTING_TYPES = new Set(['midterm', 'final']);

/** Every scheduled midterm and final with a due time, as [start, start + sitting). */
export function examSittings(input: PlannerInput): { startMs: number; endMs: number }[] {
  return input.courses.flatMap((c) =>
    c.deliverables
      .filter((d) => d.status === 'scheduled' && d.due && SITTING_TYPES.has(d.type))
      .map((d) => instantMs(d.due as string))
      .filter((startMs) => Number.isFinite(startMs)) // an unreadable time blocks nothing
      .map((startMs) => ({ startMs, endMs: startMs + EXAM_SITTING_MIN * 60_000 })),
  );
}
