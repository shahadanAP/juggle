// Task 4 (docs/tasks/william.md): the workload model must reproduce the PRD numbers on the seed students.
// Skipped while src/logic still has the "not implemented" placeholders; switches on when it lands.
import { describe, expect, it } from 'vitest';
import { computeWeeklyLoad, weeklyCapacity } from '../src/logic';
import type { PlannerInput, WeekLoad } from '../src/types';
import referenceJson from '../seed/reference.json';
import priyaJson from '../seed/priya.json';
import samJson from '../seed/sam.json';

// The seed files are checked against PlannerInput in seed/__tests__/validate.test.ts.
const reference = referenceJson as unknown as PlannerInput;
const priya = priyaJson as unknown as PlannerInput;
const sam = samJson as unknown as PlannerInput;

function implemented(): boolean {
  try {
    computeWeeklyLoad(reference);
    return true;
  } catch (e) {
    return !String(e).includes('not implemented');
  }
}

const week = (weeks: WeekLoad[], weekStart: string) => {
  const w = weeks.find((x) => x.weekStart === weekStart);
  if (!w) throw new Error(`no WeekLoad for ${weekStart}`);
  return w;
};
const average = (weeks: WeekLoad[]) => weeks.reduce((a, w) => a + w.load, 0) / weeks.length;

describe.skipIf(!implemented())('calibration against the PRD', () => {
  it('capacity example: sleep 56, classes 13, shifts 15, protected 6, commute 5, living 21, social 7, slack 0.10 = 40.5 h', () => {
    // 2026-09-14 is an ordinary class week (week 3) for the reference student.
    expect(weeklyCapacity(reference, '2026-09-14')).toBeCloseTo(40.5, 6);
  });

  it('returns one week per term week, Monday to Monday, through the week with semesterEnd', () => {
    const weeks = computeWeeklyLoad(reference);
    expect(weeks).toHaveLength(16);
    expect(weeks[0]).toMatchObject({ weekStart: '2026-08-31', weekNumber: 1 });
    expect(weeks[15]).toMatchObject({ weekStart: '2026-12-14', weekNumber: 16 });
  });

  describe('reference student', () => {
    const weeks = () => computeWeeklyLoad(reference);

    // Our hand calculation gives ≈ 0.49 (see seed/README.md, "Known gap"); raised with Abdul.
    // If this fails with the real model, keep it, mark it it.fails with the issue number, and open the issue.
    it('averages a load of 0.55–0.80', () => {
      const avg = average(weeks());
      expect(avg).toBeGreaterThanOrEqual(0.55);
      expect(avg).toBeLessThanOrEqual(0.8);
    });

    it('has 1–4 red weeks', () => {
      const red = weeks().filter((w) => w.status === 'red').length;
      expect(red).toBeGreaterThanOrEqual(1);
      expect(red).toBeLessThanOrEqual(4);
    });

    it('labels every week with a status that matches its load', () => {
      for (const w of weeks()) {
        const expected = w.load > 1 ? 'red' : w.load > 0.85 ? 'amber' : 'green';
        expect(w.status, w.weekStart).toBe(expected);
      }
    });
  });

  describe('Priya', () => {
    const weeks = () => computeWeeklyLoad(priya);

    it('week 9 (Oct 26) is red', () => {
      expect(week(weeks(), '2026-10-26').status).toBe('red');
    });

    it('week 9 has the ⚡ same-day flag on Oct 30 (FNCE 341 midterm + SGMA 391 case report)', () => {
      expect(week(weeks(), '2026-10-26').sameDayFlags).toContain('2026-10-30');
    });

    it('averages a load of 0.55–0.80', () => {
      const avg = average(weeks());
      expect(avg).toBeGreaterThanOrEqual(0.55);
      expect(avg).toBeLessThanOrEqual(0.8);
    });

    it('weeks 1–8 are confirmed (real roster) and later weeks are estimated', () => {
      for (const w of weeks()) expect(w.confidence, w.weekStart).toBe(w.weekNumber <= 8 ? 'confirmed' : 'estimated');
    });
  });

  describe('Sam', () => {
    const weeks = () => computeWeeklyLoad(sam);

    it('the week of Oct 19 is over the 24 h work cap (26 h confirmed)', () => {
      const w = week(weeks(), '2026-10-19');
      expect(w.offCampusH).toBeCloseTo(26, 6);
      expect(w.overWorkCap).toBe(true);
    });

    it('the reading break week is never overWorkCap, even at 30 h', () => {
      const w = week(weeks(), '2026-11-09');
      expect(w.offCampusH).toBeCloseTo(30, 6);
      expect(w.overWorkCap).toBe(false);
    });

    it('no other week goes over the cap (22 h usual pattern)', () => {
      const over = weeks().filter((w) => w.overWorkCap).map((w) => w.weekStart);
      expect(over).toEqual(['2026-10-19']);
    });
  });
});

it('the calibration tests are wired up (they switch on once src/logic is implemented)', () => {
  expect(typeof computeWeeklyLoad).toBe('function');
  expect(typeof weeklyCapacity).toBe('function');
});
