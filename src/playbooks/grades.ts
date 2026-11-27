// Grade tracker (FR-13): where a course stands and what the rest of it needs for the target band.
import type { Course, GradeEntry, GradeStatus } from '../types/index.js';

// Target bands as course percentages. Schools' scales differ (Haskayne's A starts at 85, others at 80
// or 90), so these are the one place to change them.
export const BAND_A_PCT = 85;
export const BAND_B_PCT = 75;
export const BAND_C_PCT = 65;

export const BAND_PCT: Record<Course['targetBand'], number> = { A: BAND_A_PCT, B: BAND_B_PCT, C: BAND_C_PCT };

/** Drops floating-point noise (0.1 + 0.2) without rounding away anything a student would see. */
const clean = (n: number): number => Math.round(n * 1e6) / 1e6;

/**
 * - `currentPct`: weighted average of the graded items (null if none is graded).
 * - `weightDonePct`: the share of the course's weight that is graded.
 * - `neededOnRemainingPct`: the average needed on the ungraded weight to reach the band; it can be
 *   above 100 (out of reach) or below 0 (already secured). Null when nothing is left to grade.
 * - `onTrack`: the current average is at or above the band (true before any mark is in).
 * Items with no weight and marks for other courses are ignored. Weights need not add up to 100:
 * the band is measured against the weight the course actually lists.
 */
export function gradeStatus(course: Course, grades: GradeEntry[]): GradeStatus {
  const marks = new Map(grades.map((g) => [g.deliverableId, g.scorePct]));
  let total = 0;
  let done = 0;
  let points = 0;
  for (const d of course.deliverables) {
    const w = Number.isFinite(d.weightPct) && d.weightPct > 0 ? d.weightPct : 0;
    if (w === 0) continue;
    total += w;
    const score = marks.get(d.id);
    if (score === undefined || !Number.isFinite(score)) continue;
    done += w;
    points += (w * score) / 100;
  }

  const target = BAND_PCT[course.targetBand];
  const remaining = total - done;
  const currentPct = done > 0 ? clean((points / done) * 100) : null;
  const neededOnRemainingPct = remaining > 1e-9 ? clean((((target * total) / 100 - points) / remaining) * 100) : null;

  return {
    courseId: course.id,
    currentPct,
    weightDonePct: clean(done),
    neededOnRemainingPct,
    onTrack: currentPct === null ? true : currentPct >= target - 1e-9,
  };
}
