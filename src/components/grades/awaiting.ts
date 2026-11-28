import { toLocalDate } from '../../lib/format';
import type { Course, Deliverable, GradeEntry, ISODate } from '../../types';

/** Items that may have a mark back: weighted, due today or earlier, and nothing entered. Oldest first. */
export function awaitingMarks(course: Course, grades: GradeEntry[], today: ISODate, tz: string): Deliverable[] {
  const marked = new Set(grades.map((g) => g.deliverableId));
  return course.deliverables
    .filter((d) => d.weightPct > 0 && !marked.has(d.id) && d.due !== null && toLocalDate(d.due, tz) <= today)
    .sort((a, b) => (a.due ?? '').localeCompare(b.due ?? ''));
}
