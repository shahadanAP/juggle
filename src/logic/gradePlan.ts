// The grade portfolio (FR-13): what a course has secured, what is still possible, and what each open
// item needs for the student's own cut-off. The cut-offs are saved with the rest of the plan input
// under `gradeGoals`, kept in src/logic like `room` (see settings.ts).
import type { Course, GradeEntry, PlannerInput } from '../types/index.js';

export type Band = Course['targetBand'];
export type Cutoffs = Record<Band, number>;

/** The same typical cut-offs as the grade tracker in src/playbooks; each course outline can differ. */
export const DEFAULT_CUTOFFS: Cutoffs = { A: 85, B: 75, C: 65 };

export type PlannerInputWithGoals = PlannerInput & { gradeGoals?: Record<string, { cutoffs: Cutoffs }> };

const goalsOf = (input: PlannerInput) => (input as PlannerInputWithGoals).gradeGoals ?? {};

/** True once the student has said what they're aiming for in this course. */
export const hasGoal = (input: PlannerInput, courseId: string): boolean => Object.hasOwn(goalsOf(input), courseId);

export const cutoffsFor = (input: PlannerInput, courseId: string): Cutoffs => ({ ...DEFAULT_CUTOFFS, ...goalsOf(input)[courseId]?.cutoffs });

/** The course percentage the student's target letter needs. */
export const targetPct = (input: PlannerInput, course: Course): number => cutoffsFor(input, course.id)[course.targetBand];

/** A copy of the input with this course's cut-offs saved. */
export function withGoal(input: PlannerInput, courseId: string, cutoffs: Cutoffs): PlannerInput {
  const next: PlannerInputWithGoals = { ...input, gradeGoals: { ...goalsOf(input), [courseId]: { cutoffs } } };
  return next;
}

export interface Outlook {
  totalWeight: number;
  gradedWeight: number;
  /** Weighted average of the marks so far; null before the first mark. */
  currentPct: number | null;
  /** The course grade with 0 on everything left, and with 100 on everything left. */
  securedPct: number;
  bestPct: number;
  /** The course grade if what's left matched the average so far (tried marks count as given). */
  pacePct: number | null;
  /** The mark needed on every open item without a tried mark; null when there is none. Can pass 100 or fall below 0. */
  neededPct: number | null;
  /** The course grade once every open item has a tried mark; null otherwise. */
  triedPct: number | null;
  /** For each open item without a tried mark: the least it needs if all the others score 100. */
  floors: Record<string, number>;
}

const clean = (n: number): number => Math.round(n * 1e6) / 1e6;

/**
 * `tried` holds "what if" marks for open items; they are never saved. Weights are measured against
 * what the course lists (they need not add up to 100), as in the grade tracker.
 */
export function gradeOutlook(course: Course, grades: GradeEntry[], target: number, tried: Record<string, number> = {}): Outlook {
  const marks = new Map(grades.map((g) => [g.deliverableId, g.scorePct]));
  const items = course.deliverables.filter((d) => Number.isFinite(d.weightPct) && d.weightPct > 0);
  const markOf = (id: string) => (Number.isFinite(marks.get(id)) ? (marks.get(id) as number) : undefined);
  let total = 0;
  let graded = 0;
  let points = 0; // weight × mark, over the graded items
  let assumed = 0; // weight × tried mark
  let free = 0; // weight with neither
  for (const d of items) {
    total += d.weightPct;
    const mark = markOf(d.id);
    if (mark !== undefined) {
      graded += d.weightPct;
      points += d.weightPct * mark;
    } else if (Object.hasOwn(tried, d.id)) assumed += d.weightPct * tried[d.id];
    else free += d.weightPct;
  }
  const open = total - graded;
  const share = (n: number) => (total > 0 ? clean(n / total) : 0);
  const current = graded > 0 ? points / graded : null;
  const left = free > 1e-9;
  const short = target * total - points - assumed;
  const floors: Record<string, number> = {};
  for (const d of items) {
    if (markOf(d.id) !== undefined || Object.hasOwn(tried, d.id)) continue;
    floors[d.id] = Math.max(0, clean((short - 100 * (free - d.weightPct)) / d.weightPct));
  }
  return {
    totalWeight: clean(total),
    gradedWeight: clean(graded),
    currentPct: current === null ? null : clean(current),
    securedPct: share(points),
    bestPct: share(points + 100 * open),
    pacePct: current === null ? null : share(points + assumed + current * free),
    neededPct: left ? clean(short / free) : null,
    triedPct: !left && open > 1e-9 ? share(points + assumed) : null,
    floors,
  };
}
