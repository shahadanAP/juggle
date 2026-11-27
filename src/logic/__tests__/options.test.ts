import { describe, expect, it } from 'vitest';
import type { Goal } from '../../types/index.js';
import { buildSchedule } from '../full.js';
import { course, deliverable, student } from './fixtures.js';

const goal = (type: Goal['type'], priority: Goal['priority'], title: string): Goal =>
  ({ id: title, type, title, target: 'x', priority, endDate: '2026-12-18' });

/** A hard A-target midterm and an application due the next morning: far more work than time. */
const input = student({
  courses: [course({ difficulty: 'hard', targetBand: 'A', deliverables: [deliverable()] })],
  goals: [goal('career', 2, 'Apply'), goal('academic', 1, 'GPA')],
  applications: [{ id: 'a', company: 'ATB', role: 'Intern', deadline: '2026-10-28T16:00:00Z', hours: 4, stage: 'researching' }],
});
const { unplaced, options } = buildSchedule(input, { from: '2026-10-27T06:00:00Z' });

describe('options when work does not fit', () => {
  it('ranks the four kinds in the PRD order', () => {
    expect(unplaced.length).toBeGreaterThan(0);
    expect(options.map((o) => o.kind)).toEqual(['reduce_goal', 'shift_message', 'lower_target', 'use_social_reserve']);
  });

  it('says what each frees, never more than is missing', () => {
    const missing = unplaced.reduce((a, u) => a + u.hours, 0);
    for (const o of options) {
      expect(o.hoursFreed).toBeGreaterThan(0);
      expect(o.hoursFreed).toBeLessThanOrEqual(missing);
      expect(o.text).toContain(`${o.hoursFreed} h`);
    }
    expect(options[0].text).toContain('"Apply"'); // the less important goal
    expect(options[2].text).toContain('Aim for a B instead of an A in FNCE 341');
  });

  it('offers nothing when everything fits', () => {
    expect(buildSchedule(input, { from: '2026-10-01T06:00:00Z' }).options).toEqual([]);
  });
});
