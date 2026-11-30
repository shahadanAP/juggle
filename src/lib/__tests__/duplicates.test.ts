import { expect, it } from 'vitest';
import type { PlannerInput } from '../../types';
import { withoutDuplicateItems } from '../duplicates';

const item = (id: string, status: string) => ({ id, status });
const plan = (deliverables: object[]) => ({ courses: [{ id: 'c', deliverables }] }) as unknown as PlannerInput;

it('keeps the latest copy of an item saved twice, in its place', () => {
  const fixed = withoutDuplicateItems(plan([item('a', 'scheduled'), item('b', 'scheduled'), item('a', 'done')]));
  expect(fixed.courses[0].deliverables).toEqual([item('a', 'done'), item('b', 'scheduled')]);
  expect(withoutDuplicateItems(fixed)).toBe(fixed);
});
