/**
 * Wording and input helpers for the grade tracker. The maths is `gradeOutlook` (src/logic); this
 * only turns its numbers into calm sentences. It never predicts a grade.
 */
import { DEFAULT_CUTOFFS, gradeOutlook, type Cutoffs } from '../../logic/gradePlan';
import type { Course, GradeEntry, GradeStatus } from '../../types';

const LOWER_BANDS: Record<Course['targetBand'], Course['targetBand'][]> = { A: ['B', 'C'], B: ['C'], C: [] };

/** 77.34 → "77.3%". */
export function pct(n: number): string {
  return `${Math.round(n * 10) / 10}%`;
}

/** Rounds up to one decimal, so the number shown is always enough: 77.31 → "77.4%". */
export function pctNeeded(n: number): string {
  return `${Math.ceil(n * 10 - 1e-6) / 10}%`;
}

export type MarkResult = { ok: true; value: number | null } | { ok: false; message: string };

/** Parses what the student typed: '' clears the mark, otherwise 0 to 100 (a trailing % is fine). */
export function parseMark(text: string): MarkResult {
  const t = text.trim().replace(/%$/, '').trim().replace(',', '.');
  if (t === '') return { ok: true, value: null };
  const n = Number(t);
  if (!/^-?\d*\.?\d+$|^-?\d+\.$/.test(t) || !Number.isFinite(n)) return { ok: false, message: 'Enter a number, like 82.' };
  if (n < 0 || n > 100) return { ok: false, message: 'Enter a mark from 0 to 100.' };
  return { ok: true, value: Math.round(n * 100) / 100 };
}

export function withMark(grades: GradeEntry[], deliverableId: string, value: number | null): GradeEntry[] {
  if (value === null) return grades.filter((g) => g.deliverableId !== deliverableId);
  return grades.some((g) => g.deliverableId === deliverableId)
    ? grades.map((g) => (g.deliverableId === deliverableId ? { ...g, scorePct: value } : g))
    : [...grades, { deliverableId, scorePct: value }];
}

/** Where a course stands against the student's cut-off, in the shared shape. */
export function courseStatus(course: Course, grades: GradeEntry[], target: number): GradeStatus {
  const o = gradeOutlook(course, grades, target);
  return {
    courseId: course.id,
    currentPct: o.currentPct,
    weightDonePct: o.gradedWeight,
    neededOnRemainingPct: o.neededPct,
    onTrack: o.currentPct === null || o.currentPct >= target - 1e-9,
  };
}

export interface GradeMessage {
  kind: 'none' | 'needed' | 'reached' | 'unreachable' | 'complete' | 'empty';
  /** A short line, no trailing period. */
  title: string;
  detail?: string;
  /** For 'needed': the average needed on the rest, as shown in the title (e.g. "77.4%"). */
  figure?: string;
}

/** The highest lower band that needs at most 100% on the rest, or null. */
function reachableBand(course: Course, grades: GradeEntry[], cutoffs: Cutoffs): { band: Course['targetBand']; needed: number } | null {
  for (const band of LOWER_BANDS[course.targetBand]) {
    const needed = gradeOutlook(course, grades, cutoffs[band]).neededPct;
    if (needed !== null && needed <= 100) return { band, needed };
  }
  return null;
}

export function gradeMessage(course: Course, status: GradeStatus, grades: GradeEntry[], cutoffs: Cutoffs = DEFAULT_CUTOFFS): GradeMessage {
  const band = `${course.targetBand} target`;
  const needed = status.neededOnRemainingPct;
  if (course.deliverables.every((d) => d.weightPct <= 0)) {
    return { kind: 'empty', title: 'No weighted items yet', detail: 'Add weights to this course to see what your target needs.' };
  }
  if (needed === null) {
    if (status.currentPct === null) return { kind: 'none', title: 'No marks yet' };
    return status.onTrack
      ? { kind: 'complete', title: `Everything is graded, and your marks reach your ${band}` }
      : {
          kind: 'complete',
          title: `Everything is graded, and your marks come in below your ${band}`,
          detail: 'Your course outline or instructor has the final word on letter grades.',
        };
  }
  if (status.currentPct === null) {
    return {
      kind: 'none',
      title: 'No marks yet',
      detail: `An average of ${pctNeeded(Math.max(0, needed))} across the course reaches your ${band}.`,
    };
  }
  if (needed <= 0) {
    return { kind: 'reached', title: `The marks you have already reach your ${band}`, detail: 'Nothing more is needed from the rest for it.' };
  }
  if (needed > 100) {
    const option = reachableBand(course, grades, cutoffs);
    return {
      kind: 'unreachable',
      title: `Your ${band} isn't reachable with what's left`,
      detail: option
        ? `One option is a ${option.band} target: you'd need ${pctNeeded(Math.max(0, option.needed))} on the rest. You can change your target in Grades.`
        : 'Your instructor or an academic advisor can talk through your options with you.',
    };
  }
  const figure = pctNeeded(needed);
  return { kind: 'needed', title: `You need ${figure} on the rest to hit your ${band}`, figure };
}
