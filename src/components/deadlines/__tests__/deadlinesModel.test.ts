import { describe, expect, it } from 'vitest';
import type { PlannerInput } from '../../../types';
import { boardRows, deadlinesOf, groupsByCourse, groupsByWhen, headsUp, inDays, undated } from '../deadlinesModel';

const tz = 'America/Edmonton';
const d = (id: string, courseId: string, due: string | null, extra: object = {}) => ({ id, courseId, title: id, type: 'assignment', due, weightPct: 10, status: due ? 'scheduled' : 'TBA', ...extra });
const input = {
  semesterStart: '2026-09-07',
  semesterEnd: '2026-12-18',
  courses: [
    { id: 'c1', code: 'FNCE 341', name: 'Finance', deliverables: [d('a', 'c1', '2026-10-21T18:00:00Z'), d('m', 'c1', '2026-11-18T18:00:00Z', { type: 'midterm', weightPct: 30 }), d('t', 'c1', null)] },
    { id: 'c2', code: 'ACCT 323', name: 'Accounting', deliverables: [d('b', 'c2', '2026-10-22T18:00:00Z')] },
  ],
} as unknown as PlannerInput;
const today = '2026-10-20';
const items = deadlinesOf(input, tz, today);

describe('deadlines', () => {
  it('lists dated deadlines in order, counting the days, and keeps undated ones apart', () => {
    expect(items.map((i) => [i.id, i.daysLeft, i.exam])).toEqual([['a', 1, false], ['b', 2, false], ['m', 29, true]]);
    expect(undated(input).map((u) => u.id)).toEqual(['t']);
    expect([inDays(0), inDays(1), inDays(5), inDays(-3)]).toEqual(['Today', 'Tomorrow', 'In 5 days', '3 days ago']);
  });

  it('puts each deadline on its day and folds quiet weeks into one row', () => {
    const rows = boardRows(input, items, today, tz, false);
    expect(rows.map((r) => r.kind)).toEqual(['week', 'quiet', 'week']);
    const first = rows[0].kind === 'week' ? rows[0].week : null;
    expect(first).toMatchObject({ start: '2026-10-19', number: 7, exams: 0, current: true });
    expect(first!.days[2].items.map((i) => i.id)).toEqual(['a']);
    expect(rows[1].kind === 'quiet' && rows[1].weeks.length).toBe(3);
  });

  it('branches the map by time in plain words, soonest first, and flags pile-ups', () => {
    const groups = groupsByWhen(items, today, tz);
    expect(groups.map((g) => [g.title, g.subtitle])).toEqual([['This week', '2 due'], ['November', '1 due, 1 exam']]);
    expect(groups[0].headsUp).toBe('2 due within 2 days');
    expect(headsUp(items.slice(2))).toBeNull();
  });

  it('branches the map by course, with the grade still to come', () => {
    expect(groupsByCourse(input, items).map((g) => [g.title, g.subtitle, g.items.length])).toEqual([
      ['FNCE 341', 'Finance · 40% of the grade still to come', 2],
      ['ACCT 323', 'Accounting · 10% of the grade still to come', 1],
    ]);
  });
});
