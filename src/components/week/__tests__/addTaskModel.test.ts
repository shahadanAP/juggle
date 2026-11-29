import { describe, expect, it } from 'vitest';
import type { PlannerInput } from '../../../types';
import { buildTask, emptyTask, validateTask, withDeliverable } from '../addTaskModel';

const input = { courses: [{ id: 'c1', code: 'FNCE 341', name: 'Finance', deliverables: [] }] } as unknown as PlannerInput;
const tz = 'America/Edmonton';

describe('add task', () => {
  it('saves an exam as a midterm or final due at the time given', () => {
    const v = { ...emptyTask(input, '2026-12-03'), category: 'exam' as const, examKind: 'final' as const, time: '09:00' };
    const t = buildTask(v, tz, 'id1');
    expect(t).toMatchObject({ kind: 'deliverable', courseId: 'c1', deliverable: { type: 'final', title: 'Final exam', due: '2026-12-03T16:00:00.000Z', status: 'scheduled' } });
  });

  it('puts a deadline with no time at the end of the day', () => {
    const t = buildTask({ ...emptyTask(input, '2026-12-03'), category: 'project' }, tz, 'id2');
    expect(t.kind === 'deliverable' && t.deliverable.due).toBe('2026-12-04T06:59:00.000Z');
  });

  it('saves custom as an event with its own times, and checks them', () => {
    const v = { ...emptyTask(input, '2026-12-03'), category: 'custom' as const, title: 'Interview', start: '13:00', end: '14:00' };
    expect(validateTask(v, input)).toEqual({});
    expect(buildTask(v, tz, 'e1')).toEqual({ kind: 'event', event: { id: 'e1', title: 'Interview', start: '2026-12-03T20:00:00.000Z', end: '2026-12-03T21:00:00.000Z' } });
    expect(validateTask({ ...v, end: '12:00' }, input).end).toBeTruthy();
    expect(validateTask({ ...v, title: ' ' }, input).title).toBeTruthy();
  });

  it('needs a real course for a deadline and adds it there', () => {
    expect(validateTask({ ...emptyTask(input, '2026-12-03'), courseId: 'nope' }, input).courseId).toBeTruthy();
    const t = buildTask(emptyTask(input, '2026-12-03'), tz, 'a1');
    if (t.kind !== 'deliverable') throw new Error('expected a deadline');
    expect(withDeliverable(input, 'c1', t.deliverable).courses[0].deliverables).toHaveLength(1);
  });
});
