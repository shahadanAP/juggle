import type { PlannerInput } from '../types';

/** Each course's graded items once per id, the latest copy in the first one's place. Same object when there are none twice. */
export function withoutDuplicateItems(input: PlannerInput): PlannerInput {
  let changed = false;
  const courses = input.courses.map((c) => {
    const byId = new Map(c.deliverables.map((d) => [d.id, d]));
    if (byId.size === c.deliverables.length) return c;
    changed = true;
    return { ...c, deliverables: [...byId.values()] };
  });
  return changed ? { ...input, courses } : input;
}
