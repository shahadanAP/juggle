import { describe, expect, it } from 'vitest';
import type { PlanBlock, ScheduleResult } from '../../types';
import { courseWork } from '../courseLoad';
import { instantAt } from '../time';
import { course, deliverable, student, ZONE } from './fixtures';

const block = (id: string, taskId: string, start: string, hours: number, over: Partial<PlanBlock> = {}): PlanBlock => ({
  id,
  taskId,
  title: id,
  kind: 'study',
  start: new Date(Date.parse(start)).toISOString(),
  end: new Date(Date.parse(start) + hours * 3_600_000).toISOString(),
  pinned: false,
  done: false,
  ...over,
});

describe('courseWork', () => {
  const NOW = instantAt('2026-10-20', '09:00', ZONE);
  const input = student({
    courses: [
      course({ id: 'a', code: 'AAAA 100', deliverables: [deliverable({ id: 'a1', courseId: 'a', due: '2026-10-30T18:00:00Z', title: 'Quiz', type: 'quiz' })] }),
      course({ id: 'b', code: 'BBBB 200', deliverables: [deliverable({ id: 'b1', courseId: 'b', due: '2026-10-22T18:00:00Z', title: 'Midterm', type: 'midterm' }), deliverable({ id: 'b2', courseId: 'b', due: null, status: 'TBA' })] }),
    ],
  });
  const schedule = {
    blocks: [
      block('s1', 'prep:a1', '2026-10-21T16:00:00Z', 2),
      block('s2', 'prep:b1', '2026-10-21T18:00:00Z', 1),
      block('s3', 'prep:b1', '2026-10-16T18:00:00Z', 3, { done: true }),
      block('s4', 'prep:a1', '2026-12-30T16:00:00Z', 5), // beyond the horizon
    ],
    unplaced: [{ taskId: 'prep:b1', title: 'Midterm prep', hours: 2, reason: 'no room' }],
  } as unknown as ScheduleResult;

  it('ranks by planned, unplaced and soon-due work, and explains why', () => {
    const rows = courseWork(input, schedule, NOW);
    expect(rows.map((r) => r.course.code)).toEqual(['BBBB 200', 'AAAA 100']);
    const b = rows[0];
    expect(b).toMatchObject({ plannedH: 1, doneH: 3, unplacedH: 2, open: 1, tba: 1 });
    expect(b.next).toMatchObject({ title: 'Midterm', exam: true, daysLeft: 2 });
    expect(b.score).toBe(1 + 4 + 2);
    expect(b.reasons.join(' ')).toContain("2 h can't be placed yet");
    expect(b.reasons.join(' ')).toContain('Midterm is due in 2 days');
    expect(rows[1].plannedH).toBe(2);
  });
  it('still lists every course with no plan at all', () => {
    const rows = courseWork(input, null, NOW);
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.plannedH === 0 && r.unplacedH === 0)).toBe(true);
  });
});
