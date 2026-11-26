// PRD Appendix F: the awkward cases a real semester throws at the engine.
import { describe, expect, it } from 'vitest';
import type { PlanBlock, PlannerInput } from '../../types';
import { buildSchedule, computeWeeklyLoad, weeklyCapacity } from '../index';
import { instantMs } from '../time';
import { course, deliverable, student } from './fixtures';

const FROM = '2026-08-31T06:00:00Z';
const hoursOf = (blocks: PlanBlock[], taskId: string) =>
  blocks.filter((b) => b.taskId === taskId).reduce((a, b) => a + (instantMs(b.end) - instantMs(b.start)) / 3_600_000, 0);
const withItems = (...items: Parameters<typeof deliverable>[0][]): PlannerInput =>
  student({ courses: [course({ credits: 0, deliverables: items.map((d) => deliverable(d)) })] });

describe('Appendix F: deadlines', () => {
  it('plans a TBA exam to finish before the last day of term', () => {
    const { blocks, unplaced } = buildSchedule(withItems({ type: 'final', due: null, status: 'TBA', weightPct: 40 }), { from: FROM });
    expect(hoursOf(blocks, 'prep:d1') + unplaced.reduce((a, u) => a + u.hours, 0)).toBe(13.5); // 13.33 h, rounded up
    expect(blocks.every((b) => b.end <= '2026-12-18T07:00:00Z')).toBe(true);
    expect(blocks[0].title).toBe('FNCE 341 Midterm (TBA) prep');
  });

  it('plans only the student’s share of a group project', () => {
    const { blocks } = buildSchedule(withItems({ type: 'project', weightPct: 30, userSharePct: 25 }), { from: FROM });
    expect(hoursOf(blocks, 'prep:d1')).toBe(3); // 12 h × 25%
  });

  it('plans a rolling deadline with no date three weeks into term', () => {
    const { blocks } = buildSchedule(withItems({ due: null, softDeadline: true }), { from: FROM });
    expect(hoursOf(blocks, 'prep:d1')).toBe(8);
    expect(blocks.every((b) => b.end <= '2026-09-21T06:00:00Z')).toBe(true);
  });

  it('still plans a course whose weights do not add up to 100%', () => {
    const input = withItems({ id: 'a', weightPct: 30 }, { id: 'b', type: 'final', weightPct: 50, due: '2026-12-10T18:00:00Z' });
    const { blocks } = buildSchedule(input, { from: FROM });
    expect(hoursOf(blocks, 'prep:a')).toBe(8);
    expect(hoursOf(blocks, 'prep:b')).toBe(15);
    expect(computeWeeklyLoad(input)).toHaveLength(16);
  });
});

void weeklyCapacity;
