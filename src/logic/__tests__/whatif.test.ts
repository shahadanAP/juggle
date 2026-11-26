import { describe, expect, it } from 'vitest';
import type { ChangeEvent, Course, Deliverable } from '../../types';
import { buildSchedule, whatIf } from '../index';
import { course, deliverable, shift, student } from './fixtures';

const due = (date: string) => `${date}T18:00:00Z`;
const items = (c: number): Deliverable[] => [
  deliverable({ id: `c${c}-a1`, type: 'assignment', weightPct: 10, due: due(`2026-09-${10 + c}`) }),
  deliverable({ id: `c${c}-case`, type: 'case_report', weightPct: 15, due: due(`2026-10-0${c}`) }),
  deliverable({ id: `c${c}-mid`, type: 'midterm', weightPct: 30, due: due(`2026-10-${20 + c}`) }),
  deliverable({ id: `c${c}-proj`, type: 'project', weightPct: 20, due: due(`2026-11-${15 + c}`) }),
  deliverable({ id: `c${c}-fin`, type: 'final', weightPct: 25, due: due(`2026-12-${8 + c}`) }),
];
/** A full 16-week term: six courses with five graded items each, usual shifts and a career goal. */
const courses: Course[] = [1, 2, 3, 4, 5, 6].map((c) =>
  course({ id: `c${c}`, code: `TEST ${c}`, deliverables: items(c).map((d) => ({ ...d, courseId: `c${c}` })) }),
);
const input = student({
  courses,
  goals: [{ id: 'g', type: 'career', title: 'Apply', target: '5', priority: 1, endDate: '2026-11-30' }],
  applications: [1, 2, 3].map((n) => ({ id: `a${n}`, company: `Co ${n}`, role: 'Intern', deadline: due(`2026-10-1${n}`), hours: 2.5, stage: 'researching' as const })),
});
const NOW = '2026-09-28T06:00:00Z';
const current = buildSchedule(input, { from: NOW });
const extraShift: ChangeEvent = { type: 'add_shift', shift: shift('2026-10-07T15:00:00Z', '2026-10-07T23:00:00Z', { id: 'x' }) };

describe('whatIf', () => {
  it('shows the radar before and after, and what would move', () => {
    const result = whatIf(input, current, extraShift, NOW);
    const week = (list: typeof result.before) => list.find((w) => w.weekStart === '2026-10-05')!;
    expect(result.before).toHaveLength(16);
    expect(week(result.after).capacityH).toBeCloseTo(week(result.before).capacityH - 8 * 0.9, 6);
    expect(result.diff.moved.length + result.diff.added.length).toBeGreaterThan(0);
  });

  it('changes nothing it was given', () => {
    const [i, c, x] = [structuredClone(input), structuredClone(current), structuredClone(extraShift)];
    whatIf(input, current, extraShift, NOW);
    expect([input, current, extraShift]).toEqual([i, c, x]);
  });

  it('runs in under 500 ms for a 16-week, 6-course term', () => {
    // Best of three, so a busy test machine doesn't decide the result.
    const runs = [1, 2, 3].map(() => {
      const start = performance.now();
      whatIf(input, current, extraShift, NOW);
      return performance.now() - start;
    });
    expect(Math.min(...runs)).toBeLessThan(500);
  });
});
