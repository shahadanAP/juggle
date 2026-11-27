import { describe, expect, it } from 'vitest';
import type { Goal } from '../../types/index.js';
import { schedulerTasks } from '../tasks.js';
import { toIso } from '../time.js';
import { course, deliverable, student } from './fixtures.js';

const goal = (type: Goal['type'], priority: Goal['priority']): Goal => ({
  id: `g-${type}-${priority}`,
  type,
  title: type,
  target: 'x',
  priority,
  endDate: '2026-12-18',
});

const application = {
  id: 'a1',
  company: 'ATB',
  role: 'Intern',
  deadline: '2026-10-28T18:00:00Z',
  hours: 2.5,
  stage: 'researching' as const,
};

const input = student({
  courses: [course({ deliverables: [deliverable()] })], // midterm due Oct 28, noon
  applications: [application],
});
const task = (id: string, from = input) => schedulerTasks(from).find((t) => t.id === id)!;

describe('schedulerTasks', () => {
  it('opens prep one lead window before the due date and ends at the due time', () => {
    const prep = task('prep:d1');
    expect(toIso(prep.windowStartMs)).toBe('2026-10-14T06:00:00Z');
    expect(toIso(prep.extendedStartMs)).toBe('2026-09-30T06:00:00Z');
    expect(toIso(prep.dueMs)).toBe('2026-10-28T18:00:00Z');
    expect(prep).toMatchObject({ title: 'FNCE 341 Midterm prep', kind: 'study', hours: 8 });
    expect(prep).toMatchObject({ chunkMin: 90, dueDate: '2026-10-28', isDeliverable: true });
  });

  it('gives weekly work its own week', () => {
    const upkeep = task('upkeep:c1:2026-10-19');
    expect(toIso(upkeep.windowStartMs)).toBe('2026-10-19T06:00:00Z');
    expect(upkeep.dueMs - upkeep.windowStartMs).toBe(7 * 24 * 3_600_000);
  });

  it('opens an application a week before its deadline', () => {
    expect(toIso(task('app:a1').windowStartMs)).toBe('2026-10-21T06:00:00Z');
    expect(task('app:a1')).toMatchObject({ kind: 'application', chunkMin: 60, isDeliverable: false });
  });

  it('ends a TBA item at the start of the last day of term', () => {
    const tba = student({ courses: [course({ deliverables: [deliverable({ status: 'TBA', due: null })] })] });
    expect(task('prep:d1', tba).dueMs).toBe(task('prep:d1', tba).windowStartMs + 14 * 24 * 3_600_000);
    expect(toIso(task('prep:d1', tba).dueMs).startsWith('2026-12-18')).toBe(true);
  });

  it('sorts by deadline, then goal priority, then id', () => {
    const goals = [goal('academic', 3), goal('career', 1), goal('career', 2)];
    const sameDue = { ...input, goals };
    const order = schedulerTasks(sameDue).map((t) => t.id);
    expect(order.indexOf('app:a1')).toBeLessThan(order.indexOf('prep:d1'));
    expect(task('app:a1', sameDue).priority).toBe(1);
    expect(task('prep:d1', sameDue).priority).toBe(3);
    expect(task('prep:d1').priority).toBe(4);
  });
});
