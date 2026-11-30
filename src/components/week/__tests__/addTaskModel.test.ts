import { DateTime } from 'luxon';
import { describe, expect, it } from 'vitest';
import type { PlannerInput } from '../../../types';
import { buildTask, emptyTask, validateTask, withDeliverable } from '../addTaskModel';

const input = { courses: [{ id: 'c1', code: 'FNCE 341', name: 'Finance', deliverables: [] }] } as unknown as PlannerInput;
const tz = 'America/Edmonton';
// Local wall time to UTC, from the runtime's own tz data (Alberta's offset after Nov 1, 2026 differs by version).
const utc = (local: string) => DateTime.fromISO(local, { zone: tz }).toUTC().toISO();

describe('add task', () => {
  it('saves an exam as a midterm or final due at the time given', () => {
    const v = { ...emptyTask(input, '2026-12-03'), category: 'exam' as const, examKind: 'final' as const, time: '09:00' };
    const t = buildTask(v, tz, 'id1');
    expect(t).toMatchObject({ kind: 'deliverable', courseId: 'c1', deliverable: { type: 'final', title: 'Final exam', due: utc('2026-12-03T09:00'), status: 'scheduled' } });
  });

  it('puts a deadline with no time at the end of the day', () => {
    const t = buildTask({ ...emptyTask(input, '2026-12-03'), category: 'project' }, tz, 'id2');
    expect(t.kind === 'deliverable' && t.deliverable.due).toBe(utc('2026-12-03T23:59'));
  });

  it('saves custom as an event with its own times, and checks them', () => {
    const v = { ...emptyTask(input, '2026-12-03'), category: 'custom' as const, title: 'Interview', start: '13:00', end: '14:00' };
    expect(validateTask(v, input)).toEqual({});
    expect(buildTask(v, tz, 'e1')).toEqual({ kind: 'event', event: { id: 'e1', title: 'Interview', start: utc('2026-12-03T13:00'), end: utc('2026-12-03T14:00') } });
    expect(validateTask({ ...v, end: '12:00' }, input).end).toBeTruthy();
    expect(validateTask({ ...v, title: ' ' }, input).title).toBeTruthy();
  });

  it('needs a real course for a deadline and adds it there', () => {
    expect(validateTask({ ...emptyTask(input, '2026-12-03'), courseId: 'nope' }, input).courseId).toBeTruthy();
    const t = buildTask(emptyTask(input, '2026-12-03'), tz, 'a1');
    if (t.kind !== 'deliverable') throw new Error('expected a deadline');
    const added = withDeliverable(input, 'c1', t.deliverable);
    expect(added.courses[0].deliverables).toHaveLength(1);
    // Marking it done, or dating it, changes that item instead of adding a second one.
    const done = withDeliverable(added, 'c1', { ...t.deliverable, status: 'done' });
    expect(done.courses[0].deliverables.map((d) => d.status)).toEqual(['done']);
  });
});
