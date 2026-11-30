import priya from '../../../seed/priya.json';
import { describe, expect, it } from 'vitest';
import { itemsBetween } from '..';
import { classItemId, type PlannerInputWithSkips } from '../commitments';
import type { PlannerInput } from '../../types';

const input = structuredClone(priya) as unknown as PlannerInput;
const from = Date.parse('2026-10-26T06:00:00Z');
const until = Date.parse('2026-11-01T06:00:00Z');

describe('classes the student agreed to miss', () => {
  it('are no longer counted as busy, so they never clash again', () => {
    const classes = itemsBetween(input, from, until).filter((i) => i.kind === 'class');
    expect(classes.length).toBeGreaterThan(1);
    const skipped: PlannerInputWithSkips = { ...input, skippedClasses: [classes[0].id] };
    const after = itemsBetween(skipped, from, until).filter((i) => i.kind === 'class');
    expect(after.map((i) => i.id)).toEqual(classes.slice(1).map((i) => i.id));
  });
  it('are named by course, date and start', () => {
    expect(classItemId('c1', '2026-10-27', '09:30')).toBe('class:c1@2026-10-27@09:30');
  });
});
