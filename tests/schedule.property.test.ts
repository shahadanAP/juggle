// Task 3 (docs/tasks/william.md): property tests for both schedulers.
// 100+ random valid inputs (1-6 courses, 0-3 jobs, 0-3 protected blocks, random deadlines).
//
// While src/logic still has the "not implemented" placeholders, each scheduler's suite is skipped
// (so CI stays green); it switches on by itself as soon as Abdul's implementation lands.
// When a property fails, fast-check prints the smallest input it could find plus a seed to replay it.
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { buildSchedule, buildScheduleSimple } from '../src/logic';
import type { PlanBlock, PlannerInput, ScheduleResult } from '../src/types';
import { plannerCase } from './helpers/plannerArbitrary';
import {
  checkBreaks,
  checkDailyCap,
  checkDue,
  checkFrom,
  checkHoursAccounted,
  checkNoOverlap,
  checkPreferredHours,
  checkProtected,
  checkUniqueIds,
} from './helpers/scheduleInvariants';

type Scheduler = (input: PlannerInput, opts: { from: string; locked?: PlanBlock[] }) => ScheduleResult;

const NUM_RUNS = 120;

/** True unless the function still throws the Task 0 placeholder error. */
function isImplemented(fn: Scheduler): boolean {
  const sample = fc.sample(plannerCase, { numRuns: 1, seed: 1 })[0];
  try {
    fn(sample.input, { from: sample.from });
    return true;
  } catch (e) {
    return !String(e).includes('not implemented');
  }
}

/** Runs a check over NUM_RUNS random inputs; the failure message lists every violation. */
function holds(fn: Scheduler, check: (input: PlannerInput, r: ScheduleResult, from: string) => string[]) {
  fc.assert(
    fc.property(plannerCase, ({ input, from }) => {
      const result = fn(input, { from });
      const violations = check(input, result, from);
      if (violations.length) throw new Error(violations.slice(0, 5).join('\n'));
    }),
    { numRuns: NUM_RUNS },
  );
}
const TIMEOUT = 120_000; // 120 random semesters per property

const schedulers: [string, Scheduler, { full: boolean }][] = [
  ['buildScheduleSimple', buildScheduleSimple, { full: false }],
  ['buildSchedule', buildSchedule, { full: true }],
];

for (const [name, fn, { full }] of schedulers) {
  describe.skipIf(!isImplemented(fn))(`${name} (property tests, ${NUM_RUNS} random inputs each)`, () => {
    it('(1) never overlaps sleep, classes, shifts, protected time, events or another block', () => {
      holds(fn, (input, r) => [...checkNoOverlap(input, r), ...checkUniqueIds(r)]);
    }, TIMEOUT);

    it('(2) never uses protected time', () => {
      holds(fn, checkProtected);
    }, TIMEOUT);

    it('(3) is deterministic and does not change its input', () => {
      fc.assert(
        fc.property(plannerCase, ({ input, from }) => {
          const copy = structuredClone(input);
          const a = fn(copy, { from });
          const b = fn(structuredClone(input), { from });
          expect(b).toEqual(a);
          expect(copy).toEqual(input);
        }),
        { numRuns: NUM_RUNS },
      );
    }, TIMEOUT);

    it('(4) placed + unplaced hours = total task hours (never drops work silently)', () => {
      holds(fn, (input, r) => checkHoursAccounted(input, r));
    }, TIMEOUT);

    it('(5) every block ends by its due time, and none starts before opts.from', () => {
      holds(fn, (input, r, from) => [...checkDue(input, r), ...checkFrom(r, from)]);
    }, TIMEOUT);

    it('(6) keeps each day under maxFlexHoursPerDay', () => {
      holds(fn, checkDailyCap);
    }, TIMEOUT);

    it('(7) keeps blocks inside preferred study hours', () => {
      holds(fn, checkPreferredHours);
    }, TIMEOUT);

    it.runIf(full)('(8) takes a 15-minute break after every 2 consecutive chunks', () => {
      holds(fn, checkBreaks);
    }, TIMEOUT);
  });
}

it('the property tests are wired up (they switch on once src/logic is implemented)', () => {
  for (const [, fn] of schedulers) expect(typeof fn).toBe('function');
});
