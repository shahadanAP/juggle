// What the marks so far say: which courses sit under their target, and which kind of work (quizzes,
// assignments, exams) is dragging it down. The one suggestion is plain: plan more prep time for the
// course, by treating it as one step harder, which the planner already turns into more study hours.
import type { Course, DeliverableType, PlannerInput } from '../types/index.js';
import { gradeOutlook, targetPct } from './gradePlan.js';

export interface Weak {
  course: Course;
  /** Weighted average of the marks so far, and the course's target. */
  avgPct: number;
  targetPct: number;
  /** Points under the target (always above the margin). */
  gap: number;
  /** The kind of work with the lowest average, when marks show a clear difference between kinds. */
  weakest: { type: DeliverableType; avgPct: number } | null;
  marks: number;
  /** False once the course is already planned as hard. */
  canRaise: boolean;
}

export const MARGIN = 2;
const NEXT: Record<Course['difficulty'], Course['difficulty']> = { easy: 'normal', normal: 'hard', hard: 'hard' };

const TYPE_WORD: Record<DeliverableType, string> = {
  quiz: 'quizzes',
  assignment: 'assignments',
  case_report: 'case reports',
  project: 'projects',
  midterm: 'midterms',
  final: 'finals',
};
export const typeWord = (t: DeliverableType): string => TYPE_WORD[t];

/** Courses under their target by more than the margin, furthest under first. Courses with no marks are never listed. */
export function weakAreas(input: PlannerInput): Weak[] {
  const out: Weak[] = [];
  for (const course of input.courses) {
    const target = targetPct(input, course);
    const outlook = gradeOutlook(course, input.grades, target);
    if (outlook.currentPct === null) continue;
    const gap = target - outlook.currentPct;
    if (gap <= MARGIN) continue;
    const marks = new Map(input.grades.map((g) => [g.deliverableId, g.scorePct]));
    const byType = new Map<DeliverableType, number[]>();
    for (const d of course.deliverables) {
      const m = marks.get(d.id);
      if (m !== undefined && Number.isFinite(m)) byType.set(d.type, [...(byType.get(d.type) ?? []), m]);
    }
    const avgs = [...byType].map(([type, list]) => ({ type, avgPct: list.reduce((a, b) => a + b, 0) / list.length }));
    const lowest = avgs.length >= 2 ? [...avgs].sort((a, b) => a.avgPct - b.avgPct)[0] : undefined;
    const best = avgs.length >= 2 ? Math.max(...avgs.map((a) => a.avgPct)) : 0;
    out.push({
      course,
      avgPct: outlook.currentPct,
      targetPct: target,
      gap,
      weakest: lowest && best - lowest.avgPct >= 5 ? lowest : null,
      marks: [...byType.values()].reduce((n, l) => n + l.length, 0),
      canRaise: course.difficulty !== 'hard',
    });
  }
  return out.sort((a, b) => b.gap - a.gap || a.course.code.localeCompare(b.course.code));
}

/** The input with one course planned one step harder (more prep hours). Everything else is the same. */
export function planMoreTime(input: PlannerInput, courseId: string): PlannerInput {
  return { ...input, courses: input.courses.map((c) => (c.id === courseId ? { ...c, difficulty: NEXT[c.difficulty] } : c)) };
}
