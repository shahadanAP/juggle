import { describe, expect, it } from 'vitest';
import { daysFrom, groupMarks, nextMark, stackLabels, timelineGaps, timelineRuns, type TimelineMark } from '../termTimelineModel';

const mark = (id: string, date: string, extra: Partial<TimelineMark> = {}): TimelineMark => ({
  id, date, code: id, courseName: id, title: 'Midterm', kind: 'midterm', time: null, done: false, ...extra,
});

describe('term timeline model', () => {
  it('counts calendar days and full days between', () => {
    expect(daysFrom('2026-10-29', '2026-10-31')).toBe(2);
    const gaps = timelineGaps(['2026-10-29', '2026-10-30', '2026-12-10'], null);
    expect(gaps.map((g) => [g.between, g.tight])).toEqual([[0, true], [40, false]]);
  });

  it('slots today in as a stop and marks the countdown gap', () => {
    const gaps = timelineGaps(['2026-10-31', '2026-12-10'], '2026-11-29');
    expect(gaps).toHaveLength(2);
    expect(gaps[1]).toMatchObject({ from: '2026-11-29', to: '2026-12-10', days: 11, fromToday: true, tight: false });
  });

  it('groups items with 0–1 full days between into runs', () => {
    const runs = timelineRuns([mark('a', '2026-10-29'), mark('b', '2026-10-30'), mark('c', '2026-10-31'), mark('d', '2026-12-10'), mark('e', '2026-12-14'), mark('f', '2026-12-16')]);
    expect(runs.map((r) => [r.from, r.to, r.marks.length, r.span])).toEqual([['2026-10-29', '2026-10-31', 3, 3], ['2026-12-14', '2026-12-16', 2, 3]]);
  });

  it('finds the next undone, non-context item from today', () => {
    const marks = [mark('past', '2026-10-30'), mark('done', '2026-12-01', { done: true }), mark('ctx', '2026-12-02', { context: true }), mark('next', '2026-12-10')];
    expect(nextMark(marks, '2026-11-29')?.id).toBe('next');
  });

  it('stacks overlapping labels and respects reserved space', () => {
    expect(stackLabels([{ x: 50, w: 40 }, { x: 60, w: 40 }, { x: 200, w: 40 }])).toEqual([0, 1, 0]);
    expect(stackLabels([{ x: 100, w: 40 }], 6, [{ x: 100, w: 30, rows: 2 }])).toEqual([2]);
  });
});

describe('groupMarks', () => {
  const x = (d: string) => daysFrom('2026-10-01', d) * 10;
  const w = () => 60;
  it('keeps back-to-back items in one tight stop and far ones apart', () => {
    const g = groupMarks([mark('a', '2026-10-29'), mark('b', '2026-10-30'), mark('c', '2026-12-10')], x, w);
    expect(g.map((s) => [s.marks.length, s.tight])).toEqual([[2, true], [1, false]]);
  });
  it('merges stops whose labels would overlap, without calling them tight', () => {
    const g = groupMarks([mark('a', '2026-10-01'), mark('b', '2026-10-05')], x, w);
    expect(g.map((s) => [s.marks.length, s.tight])).toEqual([[2, false]]);
  });
});
