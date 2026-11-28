import { describe, expect, it } from 'vitest';
import priya from '../../../seed/priya.json';
import type { PlannerInput } from '../../types/index.js';
import { buildSchedule } from '../full.js';
import { STUDY_RULES } from '../methods.js';

/** Planned plus unplaced hours: the total work, which a study method must never change. */
function totalWork(input: PlannerInput, method: (typeof STUDY_RULES)[keyof typeof STUDY_RULES]): number {
  const r = buildSchedule(input, { from: '2026-10-28T20:00:00Z', method });
  const planned = r.blocks.reduce((s, b) => s + (Date.parse(b.end) - Date.parse(b.start)) / 3_600_000, 0);
  return planned + r.unplaced.reduce((s, u) => s + u.hours, 0);
}

describe('study methods', () => {
  it('only reshape the work: planned + unplaced hours are the same for every method (Priya mid-term)', () => {
    const input = priya as unknown as PlannerInput;
    const balanced = totalWork(input, STUDY_RULES.balanced);
    for (const rules of Object.values(STUDY_RULES)) expect(totalWork(input, rules)).toBeCloseTo(balanced, 6);
  });
});
