// Hours of work the semester needs, one item per task, spread over local calendar days.
// Task ids are the ones the schedulers use: prep:<deliverableId>, upkeep:<courseId>:<weekStart>,
// app:<applicationId>, buffer:<weekStart>.
import type { Course, Deliverable, DeliverableType, ISODate, PaceKey, PlannerInput } from '../types';
import { isBreakWeek } from './time.js';

const DIFFICULTY: Record<Course['difficulty'], number> = { easy: 0.8, normal: 1.0, hard: 1.3 };
const TARGET: Record<Course['targetBand'], number> = { A: 1.2, B: 1.0, C: 0.8 };
const BASE_PREP_H: Record<DeliverableType, number> = {
  quiz: 1,
  assignment: 2,
  case_report: 4,
  project: 6,
  midterm: 4,
  final: 5,
};
const UPKEEP_H_PER_CREDIT = 0.55;
const BREAK_UPKEEP_FACTOR = 0.3;

const paceFor = (input: PlannerInput, key: PaceKey) => input.pace[key] ?? 1;

/** Heavier assessments need more prep: weight ÷ 15, between 0.5 and 3. */
export function weightFactor(weightPct: number): number {
  return Math.min(3, Math.max(0.5, weightPct / 15));
}

/** Weekly reading and review for one course (30% of it in break weeks). */
export function upkeepHours(input: PlannerInput, course: Course, weekStart: ISODate): number {
  const hours =
    course.credits * UPKEEP_H_PER_CREDIT * DIFFICULTY[course.difficulty] * TARGET[course.targetBand] * paceFor(input, 'upkeep');
  return isBreakWeek(input, weekStart) ? hours * BREAK_UPKEEP_FACTOR : hours;
}

/** Total preparation for one deliverable. */
export function prepHours(input: PlannerInput, course: Course, d: Deliverable): number {
  return (
    BASE_PREP_H[d.type] *
    weightFactor(d.weightPct) *
    DIFFICULTY[course.difficulty] *
    TARGET[course.targetBand] *
    paceFor(input, d.type) *
    ((d.userSharePct ?? 100) / 100)
  );
}
