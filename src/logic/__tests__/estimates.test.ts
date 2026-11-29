import { describe, expect, it } from 'vitest';
import priya from '../../../seed/priya.json';
import type { PlannerInput } from '../../types/index.js';
import { prepHours, type PlannerInputWithEstimates } from '../demand.js';

describe('own hour estimates', () => {
  it('uses the student’s estimate for that item and the usual figure for the rest', () => {
    const input = structuredClone(priya) as unknown as PlannerInput;
    const course = input.courses[0];
    const [first, second] = course.deliverables;
    const mine: PlannerInputWithEstimates = { ...input, prepEstimates: { [first.id]: 7.5 } };
    expect(prepHours(mine, course, first)).toBe(7.5);
    expect(prepHours(mine, course, second)).toBe(prepHours(input, course, second));
  });
});
