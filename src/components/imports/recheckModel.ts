import type { Course, Deliverable, PlannerInput } from '../../types';
import { mergeOutline, type OutlineItem } from '../onboarding/outlines';
import { tzOf } from '../week/weekModel';

/** One course outline read again, and what the plan is missing from it. */
export interface Checked {
  courseId: string;
  code: string;
  items: OutlineItem[];
  added: Deliverable[];
  weighted: number;
  /** Why this outline couldn't be read. */
  problem?: string;
}

/** The plan with what the outlines add: the ticked items (past ones already done) and missing weights. */
export function withRechecked(input: PlannerInput, checked: Checked[], leaveOut: ReadonlySet<string>, now: string): PlannerInput {
  const tz = tzOf(input);
  const limit = Date.parse(now);
  return {
    ...input,
    courses: input.courses.map((c): Course => {
      const read = checked.find((x) => x.courseId === c.id);
      if (!read || read.items.length === 0) return c;
      const merged = mergeOutline(c, read.items, tz);
      const added = new Set(merged.added.map((d) => d.id));
      return {
        ...merged.course,
        deliverables: merged.course.deliverables
          .filter((d) => !added.has(d.id) || !leaveOut.has(d.id))
          .map((d) => (added.has(d.id) && d.due && Date.parse(d.due) < limit ? { ...d, status: 'done' as const } : d)),
      };
    }),
  };
}
