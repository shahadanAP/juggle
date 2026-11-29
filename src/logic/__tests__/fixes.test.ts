import { describe, expect, it } from 'vitest';
import type { PlannerInput, WeekLoad } from '../../types/index.js';
import { computeWeeklyLoad, suggestFixes } from '../index.js';
import { course, deliverable, student } from './fixtures.js';

/** Load after applying every suggestion, by week. */
function loadsAfter(weeks: WeekLoad[], input: PlannerInput) {
  const demand = new Map(weeks.map((w) => [w.weekStart, w.demandH]));
  for (const f of suggestFixes(input, weeks)) {
    demand.set(f.weekStart, demand.get(f.weekStart)! - f.hoursMoved);
    demand.set(f.toWeekStart, demand.get(f.toWeekStart)! + f.hoursMoved);
  }
  return new Map(weeks.map((w) => [w.weekStart, demand.get(w.weekStart)! / w.capacityH]));
}

/** Six heavy midterms due right after week 9 make week 9 red. */
const crunch = student({
  courses: [course({
    difficulty: 'hard',
    targetBand: 'A',
    deliverables: [1, 2, 3, 4, 5, 6].map((n) => deliverable({ id: `m${n}`, title: `Midterm ${n}`, due: '2026-11-02T18:00:00Z' })), // Mon of week 10
  })],
});

describe('suggestFixes', () => {
  const weeks = computeWeeklyLoad(crunch);
  const fixes = suggestFixes(crunch, weeks);

  it('moves prep out of the red week into earlier weeks that stay green', () => {
    expect(weeks.find((w) => w.weekStart === '2026-10-26')?.status).toBe('red');
    const after = loadsAfter(weeks, crunch);
    for (const f of fixes) {
      expect(f.toWeekStart < f.weekStart).toBe(true);
      expect(after.get(f.toWeekStart)!).toBeLessThanOrEqual(0.85 + 1e-9);
      expect(f.text).toMatch(/^Start FNCE 341 Midterm \d prep in week \d+ \(moves [\d.]+ h\)$/);
    }
    expect(after.get('2026-10-26')!).toBeLessThanOrEqual(1);
  });

  it('suggests nothing for a plan with no red weeks', () => {
    const calm = student({ courses: [course({ deliverables: [deliverable()] })] });
    expect(suggestFixes(calm, computeWeeklyLoad(calm))).toEqual([]);
  });

  it('points to the unplaced options when no earlier week has room', () => {
    const full = weeks.map((w) => (w.weekStart < '2026-10-26' ? { ...w, demandH: w.capacityH } : w));
    expect(suggestFixes(crunch, full)).toEqual([
      expect.objectContaining({ weekStart: '2026-10-26', taskId: '', hoursMoved: 0, toWeekStart: '2026-10-26' }),
    ]);
  });
});
