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

export interface TargetCheck {
  /** secured: reached even with 0 on the rest · on-track: the current pace gets there ·
   * reachable: possible, but above the current pace · out-of-reach: not even with 100 on the rest. */
  verdict: 'secured' | 'on-track' | 'reachable' | 'out-of-reach';
  target: number;
  /** Course grade with 0 / the current average / 100 on everything left. */
  securedPct: number;
  pacePct: number | null;
  bestPct: number;
  /** A better-fitting band: the highest still reachable when the target is out of reach, or a higher
   * one the current pace already clears. Null when the current band fits. */
  suggest: { band: Band; pct: number; why: 'lower' | 'higher' } | null;
}

const BANDS: Band[] = ['A', 'B', 'C'];

/** Whether the course's target band can still be reached from the marks so far, and what to aim for if not. */
export function targetCheck(course: Course, grades: GradeEntry[], cutoffs: Cutoffs = DEFAULT_CUTOFFS): TargetCheck {
  const target = cutoffs[course.targetBand];
  const o = gradeOutlook(course, grades, target);
  const verdict: TargetCheck['verdict'] =
    o.securedPct >= target - 1e-9 ? 'secured' : o.bestPct < target - 1e-9 ? 'out-of-reach' : o.pacePct !== null && o.pacePct >= target - 1e-9 ? 'on-track' : 'reachable';
  let suggest: TargetCheck['suggest'] = null;
  if (verdict === 'out-of-reach') {
    const band = BANDS.find((b) => cutoffs[b] <= o.bestPct + 1e-9);
    if (band) suggest = { band, pct: cutoffs[band], why: 'lower' };
  } else if (o.pacePct !== null && o.gradedWeight > 0) {
    const higher = BANDS.find((b) => cutoffs[b] > target && cutoffs[b] <= o.pacePct! + 1e-9);
    if (higher) suggest = { band: higher, pct: cutoffs[higher], why: 'higher' };
  }
  return { verdict, target, securedPct: o.securedPct, pacePct: o.pacePct, bestPct: o.bestPct, suggest };
}

// ---------- a course's own letter scale (A+ … D) ----------

/** One letter on a course's grade scale: the lowest course percentage that earns it. */
export interface ScaleStep {
  letter: string;
  min: number;
}

/** A common Canadian scale; every course can change it to match its own outline. */
export const DEFAULT_SCALE: ScaleStep[] = [
  { letter: 'A+', min: 95 },
  { letter: 'A', min: 90 },
  { letter: 'A-', min: 85 },
  { letter: 'B+', min: 80 },
  { letter: 'B', min: 75 },
  { letter: 'B-', min: 70 },
  { letter: 'C+', min: 65 },
  { letter: 'C', min: 60 },
  { letter: 'C-', min: 55 },
  { letter: 'D+', min: 53 },
  { letter: 'D', min: 50 },
];

type ScaleGoal = { cutoffs?: Cutoffs; scale?: ScaleStep[]; target?: string };
const scaleGoalOf = (input: PlannerInput, courseId: string): ScaleGoal | undefined =>
  ((input as PlannerInputWithGoals).gradeGoals as Record<string, ScaleGoal> | undefined)?.[courseId];

/** This course's scale, highest letter first. */
export function scaleFor(input: PlannerInput, courseId: string): ScaleStep[] {
  const saved = scaleGoalOf(input, courseId)?.scale;
  return [...(saved && saved.length > 0 ? saved : DEFAULT_SCALE)].sort((a, b) => b.min - a.min);
}

/** The planner's band a letter belongs to (D counts as C: the planner only knows A, B and C). */
export const bandOfLetter = (letter: string): Band => (letter.startsWith('A') ? 'A' : letter.startsWith('B') ? 'B' : 'C');

/** The letter the student is aiming for: saved, or the scale's letter closest to the band's old cut-off. */
export function targetLetterFor(input: PlannerInput, course: Course): ScaleStep {
  const scale = scaleFor(input, course.id);
  const saved = scaleGoalOf(input, course.id)?.target;
  const hit = saved ? scale.find((s) => s.letter === saved) : undefined;
  if (hit) return hit;
  const pct = targetPct(input, course);
  return [...scale].sort((a, b) => Math.abs(a.min - pct) - Math.abs(b.min - pct))[0] ?? { letter: course.targetBand, min: pct };
}

/** A copy of the input with this course's scale and/or target letter saved (the band follows the letter). */
export function withScale(input: PlannerInput, course: Course, change: { scale?: ScaleStep[]; target?: string }): PlannerInput {
  const goals = ((input as PlannerInputWithGoals).gradeGoals ?? {}) as Record<string, ScaleGoal>;
  const cur = goals[course.id] ?? {};
  const scale = change.scale ?? cur.scale ?? DEFAULT_SCALE;
  const target = change.target ?? cur.target ?? targetLetterFor(input, course).letter;
  const min = scale.find((s) => s.letter === target)?.min;
  const band = bandOfLetter(target);
  // Keep the old A/B/C cut-off for this band in step, so everything else that reads it agrees.
  const cutoffs = { ...cutoffsFor(input, course.id), ...(min !== undefined ? { [band]: min } : {}) };
  const next = { ...input, courses: input.courses.map((c) => (c.id === course.id ? { ...c, targetBand: band } : c)), gradeGoals: { ...goals, [course.id]: { ...cur, cutoffs, scale, target } } };
  return next as PlannerInput;
}

/** True when a scale is usable: letters unique, each percentage 0–100 and strictly falling. */
export function validScale(scale: ScaleStep[]): boolean {
  return (
    scale.length > 0 &&
    new Set(scale.map((s) => s.letter)).size === scale.length &&
    scale.every((s, i) => Number.isFinite(s.min) && s.min > 0 && s.min <= 100 && (i === 0 || s.min < scale[i - 1].min))
  );
}

export interface LetterCheck extends Omit<TargetCheck, 'suggest'> {
  letter: string;
  /** The highest letter still possible when the target isn't, or a higher one the pace clears. */
  suggest: { letter: string; pct: number; why: 'lower' | 'higher' } | null;
}

/** `targetCheck`, on the course's own letter scale. */
export function letterCheck(course: Course, grades: GradeEntry[], scale: ScaleStep[], target: ScaleStep): LetterCheck {
  const o = gradeOutlook(course, grades, target.min);
  const t = target.min;
  const verdict: TargetCheck['verdict'] =
    o.securedPct >= t - 1e-9 ? 'secured' : o.bestPct < t - 1e-9 ? 'out-of-reach' : o.pacePct !== null && o.pacePct >= t - 1e-9 ? 'on-track' : 'reachable';
  let suggest: LetterCheck['suggest'] = null;
  if (verdict === 'out-of-reach') {
    const s = scale.find((x) => x.min <= o.bestPct + 1e-9);
    if (s) suggest = { letter: s.letter, pct: s.min, why: 'lower' };
  } else if (o.pacePct !== null && o.gradedWeight > 0) {
    const s = scale.find((x) => x.min > t && x.min <= o.pacePct! + 1e-9);
    if (s) suggest = { letter: s.letter, pct: s.min, why: 'higher' };
  }
  return { verdict, target: t, letter: target.letter, securedPct: o.securedPct, pacePct: o.pacePct, bestPct: o.bestPct, suggest };
}
