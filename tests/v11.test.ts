// Task 8 (docs/tasks/william.md): v1.1 logic. Learned pace and What-if (Abdul, src/logic),
// grade tracker and pipeline (Prajnya, src/playbooks). Each block skips itself while the function
// is still the "not implemented" placeholder, and switches on when the real code lands on main.
import fc from 'fast-check';
import { DateTime } from 'luxon';
import { describe, expect, it } from 'vitest';
import { buildSchedule, computeWeeklyLoad, rebalance, updatePace, whatIf } from '../src/logic';
import { followUpsDue, gradeStatus, moveStage } from '../src/playbooks';
import type { ApplicationTask, ChangeEvent, Course, GradeEntry, PaceKey, PlannerInput, ScheduleResult, WeeklyReview } from '../src/types';
import { block, dayOf, local, semester } from './helpers/semester';

/** False while `run` throws the placeholder's "not implemented" error. */
function implemented(run: () => unknown): boolean {
  try {
    run();
    return true;
  } catch (e) {
    return !String(e).includes('not implemented');
  }
}

const emptySchedule: ScheduleResult = { blocks: [], unplaced: [], options: [] };
const total = (input: PlannerInput) => computeWeeklyLoad(input).reduce((a, w) => a + w.demandH, 0);

// ---------------------------------------------------------------------------------------------
// Learned pace (FR-10): P ← P × (0.7 + 0.3 × actual ÷ planned), clamped 0.6–1.8.
// ---------------------------------------------------------------------------------------------

const WEEK = '2026-09-14'; // week 3
const TUE = dayOf(3, 1);

/** One review of a single task: planned `planned` h as one done block, `actual` h reported. */
function reviewOf(taskId: string, planned: number, actual: number, weekStart = WEEK) {
  const date = DateTime.fromISO(weekStart).plus({ days: 1 }).toISODate()!; // the Tuesday
  const b = block(`b-${taskId}-${weekStart}`, taskId, date, '10:00', planned);
  const review: WeeklyReview = { weekStart, results: { [b.id]: 'done' }, actualHours: { [taskId]: actual } };
  return { review, schedule: { ...emptySchedule, blocks: [b] } };
}
const paceAfter = (input: PlannerInput, taskId: string, planned: number, actual: number, key: PaceKey) => {
  const { review, schedule } = reviewOf(taskId, planned, actual);
  return updatePace(input, review, schedule).pace[key];
};

describe.skipIf(!implemented(() => updatePace(semester(1), { weekStart: WEEK, results: {}, actualHours: {} }, emptySchedule)))(
  'updatePace (learned pace)',
  () => {
    it('formula: midterm prep planned 2 h, took 3 h → 1 × (0.7 + 0.3 × 1.5) = 1.15', () => {
      expect(paceAfter(semester(1), 'prep:c0-mid', 2, 3, 'midterm')).toBeCloseTo(1.15, 6);
    });

    it('formula starts from the existing pace: upkeep 1.2, planned 2 h, took 1 h → 1.2 × 0.85 = 1.02', () => {
      const input = { ...semester(1), pace: { upkeep: 1.2 } };
      expect(paceAfter(input, `upkeep:c0:${WEEK}`, 2, 1, 'upkeep')).toBeCloseTo(1.02, 6);
    });

    it('applications have their own pace: planned 2.5 h, took 5 h → 1.3', () => {
      expect(paceAfter(semester(1), 'app:app1', 2.5, 5, 'application')).toBeCloseTo(1.3, 6);
    });

    it('adds up the planned hours of every block of a task (1 h + 1 h planned, 4 h actual → 1.3)', () => {
      const a = block('b1', 'prep:c0-a1', TUE, '10:00', 1);
      const b = block('b2', 'prep:c0-a1', TUE, '14:00', 1);
      const review: WeeklyReview = { weekStart: WEEK, results: { b1: 'done', b2: 'done' }, actualHours: { 'prep:c0-a1': 4 } };
      const out = updatePace(semester(1), review, { ...emptySchedule, blocks: [a, b] });
      expect(out.pace.assignment).toBeCloseTo(1.3, 6);
    });

    it('never goes above 1.8 (took 100 h for a 1 h plan)', () => {
      expect(paceAfter(semester(1), 'prep:c0-quiz', 1, 100, 'quiz')).toBeCloseTo(1.8, 6);
    });

    it('never goes below 0.6 (pace 0.65, took 0 h → 0.455, clamped to 0.6)', () => {
      const input = { ...semester(1), pace: { project: 0.65 } };
      expect(paceAfter(input, 'prep:c0-proj', 3, 0, 'project')).toBeCloseTo(0.6, 6);
    });

    it('no change when actual = planned (pace 1.37 stays 1.37), and other keys are untouched', () => {
      const input = { ...semester(1), pace: { quiz: 1.37, final: 0.9 } };
      const { review, schedule } = reviewOf('prep:c0-quiz', 1.5, 1.5);
      const out = updatePace(input, review, schedule);
      expect(out.pace.quiz).toBeCloseTo(1.37, 6);
      expect(out.pace.final).toBeCloseTo(0.9, 6);
    });

    it('saves the review in weeklyReviews and does not change its inputs', () => {
      const input = semester(2);
      const { review, schedule } = reviewOf('prep:c1-mid', 2, 3);
      const copies = structuredClone({ input, review, schedule });
      const out = updatePace(input, review, schedule);
      expect(out.weeklyReviews).toContainEqual(review);
      expect({ input, review, schedule }).toEqual(copies);
    });

    it('after 3 reviews where actual = 1.5 × planned, pace climbs toward 1.5 (1.15, 1.3225, 1.520875) and estimates go up', () => {
      let input = semester(3);
      const before = total(input);
      const expected = [1.15, 1.3225, 1.520875];
      const paces: number[] = [];
      for (const [n, weekStart] of ['2026-09-14', '2026-09-21', '2026-09-28'].entries()) {
        const { review, schedule } = reviewOf(`upkeep:c0:${weekStart}`, 2, 3, weekStart);
        input = updatePace(input, review, schedule);
        paces.push(input.pace.upkeep!);
        expect(input.pace.upkeep).toBeCloseTo(expected[n], 6);
      }
      expect(paces[0]).toBeLessThan(paces[1]);
      expect(paces[1]).toBeLessThan(paces[2]);
      expect(input.weeklyReviews).toHaveLength(3);
      expect(total(input)).toBeGreaterThan(before);
    });

    it('property: any starting pace and any hours give clamp(P × (0.7 + 0.3 × actual/planned), 0.6, 1.8)', () => {
      fc.assert(
        fc.property(
          fc.double({ min: 0.6, max: 1.8, noNaN: true }),
          fc.integer({ min: 1, max: 20 }), // planned, in half hours
          fc.double({ min: 0, max: 30, noNaN: true }),
          (start, halfHours, actual) => {
            const planned = halfHours / 2;
            const input = { ...semester(1), pace: { assignment: start } };
            const got = paceAfter(input, 'prep:c0-a1', planned, actual, 'assignment')!;
            const want = Math.min(1.8, Math.max(0.6, start * (0.7 + (0.3 * actual) / planned)));
            expect(got).toBeGreaterThanOrEqual(0.6);
            expect(got).toBeLessThanOrEqual(1.8);
            expect(got).toBeCloseTo(want, 5);
          },
        ),
        { numRuns: 150 },
      );
    });
  },
);

// ---------------------------------------------------------------------------------------------
// What-if (FR-11): same change as rebalance, on copies. Nothing is saved.
// ---------------------------------------------------------------------------------------------

const NOW = local('2026-09-21', '09:00'); // Monday of week 4
const careerFair: ChangeEvent = {
  type: 'add_event',
  event: { id: 'fair', title: 'Career fair', start: local('2026-09-23', '10:00'), end: local('2026-09-23', '20:00') },
};

describe.skipIf(!implemented(() => whatIf(semester(1), emptySchedule, careerFair, NOW)))('whatIf (What-if simulator)', () => {
  const setup = () => {
    const input = semester(6);
    return { input, current: buildSchedule(input, { from: NOW }) };
  };

  it('does not change the input, the current plan or the change', () => {
    const { input, current } = setup();
    const change = structuredClone(careerFair);
    const copies = structuredClone({ input, current, change });
    whatIf(input, current, change, NOW);
    expect({ input, current, change }).toEqual(copies);
  });

  it('"before" is the Crunch Radar as it is now, 16 weeks', () => {
    const { input, current } = setup();
    const out = whatIf(input, current, careerFair, NOW);
    expect(out.before).toEqual(computeWeeklyLoad(input));
    expect(out.before).toHaveLength(16);
    expect(out.after).toHaveLength(16);
  });

  it('"after" and the diff match what rebalance would do with the same change', () => {
    const { input, current } = setup();
    const out = whatIf(input, current, careerFair, NOW);
    const real = rebalance(structuredClone(input), structuredClone(current), structuredClone(careerFair), NOW);
    expect(out.after).toEqual(computeWeeklyLoad(real.input));
    expect(out.diff).toEqual(real.result.diff);
    expect(out.diff.protectedTouched).toBe(false);
  });

  it('a 10-hour career fair leaves less free time that week', () => {
    const { input, current } = setup();
    const out = whatIf(input, current, careerFair, NOW);
    const week = (ws: typeof out.before) => ws.find((w) => w.weekStart === '2026-09-21')!;
    expect(week(out.after).capacityH).toBeLessThan(week(out.before).capacityH);
  });

  it('finishes in under 500 ms for a 16-week, 6-course semester', () => {
    const { input, current } = setup();
    whatIf(input, current, careerFair, NOW); // warm-up (first call loads code)
    const t0 = performance.now();
    whatIf(input, current, careerFair, NOW);
    expect(performance.now() - t0).toBeLessThan(500);
  });
});

// ---------------------------------------------------------------------------------------------
// Grade tracker (FR-13): 10 hand-calculated cases. Targets: A = 85 %, B = 75 %, C = 65 %.
// needed = (target − points earned) ÷ (weight left ÷ 100). Every course here weighs 100 % in total.
// ---------------------------------------------------------------------------------------------

function gradedCourse(targetBand: Course['targetBand'], weights: Record<string, number>): Course {
  const c = semester(1).courses[0];
  return {
    ...c,
    targetBand,
    deliverables: Object.entries(weights).map(([suffix, weightPct]) => ({
      id: `c0-${suffix}`,
      courseId: 'c0',
      title: suffix,
      type: 'assignment',
      due: null,
      weightPct,
      status: 'TBA',
    })),
  };
}
const STANDARD = { quiz: 10, a1: 15, mid: 25, proj: 20, final: 30 };
const g = (scores: Record<string, number>): GradeEntry[] =>
  Object.entries(scores).map(([suffix, scorePct]) => ({ deliverableId: suffix.includes('-') ? suffix : `c0-${suffix}`, scorePct }));

const GRADE_CASES: {
  name: string;
  band: Course['targetBand'];
  weights?: Record<string, number>;
  grades: GradeEntry[];
  current: number | null;
  done: number;
  needed: number | null;
  onTrack?: boolean; // only asserted where the answer is clear-cut
}[] = [
  { name: '1. nothing graded yet, aiming for B', band: 'B', grades: [], current: null, done: 0, needed: 75 },
  { name: '2. quiz 80 (10 %), B', band: 'B', grades: g({ quiz: 80 }), current: 80, done: 10, needed: 6700 / 90, onTrack: true },
  { name: '3. quiz 100 + A1 90 (25 %), A', band: 'A', grades: g({ quiz: 100, a1: 90 }), current: 94, done: 25, needed: 82, onTrack: true },
  {
    name: '4. everything graded, 73.25 average, B missed',
    band: 'B',
    grades: g({ quiz: 80, a1: 70, mid: 75, proj: 90, final: 60 }),
    current: 73.25,
    done: 100,
    needed: null,
    onTrack: false,
  },
  {
    name: '5. everything graded at 90, A reached',
    band: 'A',
    grades: g({ quiz: 90, a1: 90, mid: 90, proj: 90, final: 90 }),
    current: 90,
    done: 100,
    needed: null,
    onTrack: true,
  },
  { name: '6. midterm 50 (25 %), C', band: 'C', grades: g({ mid: 50 }), current: 50, done: 25, needed: 70 },
  { name: '7. three zeros (50 %), A needs 170 % — impossible', band: 'A', grades: g({ quiz: 0, a1: 0, mid: 0 }), current: 0, done: 50, needed: 170, onTrack: false },
  { name: '8. quiz 90, A1 80, midterm 70 (50 %), C', band: 'C', grades: g({ quiz: 90, a1: 80, mid: 70 }), current: 77, done: 50, needed: 53, onTrack: true },
  {
    name: "9. marks from another course are ignored",
    band: 'B',
    grades: [...g({ mid: 80 }), { deliverableId: 'other-mid', scorePct: 0 }, { deliverableId: 'other-final', scorePct: 10 }],
    current: 80,
    done: 25,
    needed: 5500 / 75,
    onTrack: true,
  },
  { name: '10. two-item course (40/60), midterm 60, A needs 101.67 %', band: 'A', weights: { mid: 40, final: 60 }, grades: g({ mid: 60 }), current: 60, done: 40, needed: 6100 / 60, onTrack: false },
];

describe.skipIf(!implemented(() => gradeStatus(gradedCourse('B', STANDARD), [])))('gradeStatus (grade tracker)', () => {
  it.each(GRADE_CASES)('$name', ({ band, weights, grades, current, done, needed, onTrack }) => {
    const out = gradeStatus(gradedCourse(band, weights ?? STANDARD), grades);
    expect(out.courseId).toBe('c0');
    if (current === null) expect(out.currentPct).toBeNull();
    else expect(out.currentPct).toBeCloseTo(current, 6);
    expect(out.weightDonePct).toBeCloseTo(done, 6);
    if (needed === null) expect(out.neededOnRemainingPct).toBeNull();
    else expect(out.neededOnRemainingPct).toBeCloseTo(needed, 6);
    if (onTrack !== undefined) expect(out.onTrack).toBe(onTrack);
  });

  it('does not change the course or the grades', () => {
    const course = gradedCourse('A', STANDARD);
    const grades = g({ quiz: 70 });
    const copies = structuredClone({ course, grades });
    gradeStatus(course, grades);
    expect({ course, grades }).toEqual(copies);
  });
});

// ---------------------------------------------------------------------------------------------
// Pipeline (FR-12): moveStage and followUpsDue.
// ---------------------------------------------------------------------------------------------

const app = (id: string, stage: ApplicationTask['stage'], submittedAt?: string | null): ApplicationTask => ({
  id,
  company: `Company ${id}`,
  role: 'Summer analyst',
  deadline: local('2026-12-01', '23:59'),
  hours: 2.5,
  stage,
  ...(submittedAt !== undefined ? { submittedAt } : {}),
});
const MOVE_AT = local('2026-11-26', '14:30');

describe.skipIf(!implemented(() => moveStage(app('x', 'researching'), 'applied', MOVE_AT)))('moveStage (pipeline board)', () => {
  it('moving to "applied" sets the stage and records when it was submitted', () => {
    const out = moveStage(app('a', 'researching'), 'applied', MOVE_AT);
    expect(out.stage).toBe('applied');
    expect(out.submittedAt).toBe(MOVE_AT);
    expect(out).toMatchObject({ id: 'a', company: 'Company a', role: 'Summer analyst' });
  });

  it('moving on from "applied" to "interview" keeps the original submitted date', () => {
    const submitted = local('2026-11-10', '09:00');
    const out = moveStage(app('a', 'applied', submitted), 'interview', MOVE_AT);
    expect(out.stage).toBe('interview');
    expect(out.submittedAt).toBe(submitted);
  });

  it('does not change the application passed in', () => {
    const original = app('a', 'researching');
    const copy = structuredClone(original);
    moveStage(original, 'applied', MOVE_AT);
    expect(original).toEqual(copy);
  });
});

describe.skipIf(!implemented(() => followUpsDue([], '2026-11-26')))('followUpsDue (follow-up reminders)', () => {
  const TODAY = '2026-11-26';
  const apps = [
    app('seven-days', 'applied', local('2026-11-19', '12:00')),
    app('six-days', 'applied', local('2026-11-20', '12:00')),
    app('long-ago', 'applied', local('2026-10-01', '12:00')),
    app('interviewing', 'interview', local('2026-11-01', '12:00')),
    app('rejected', 'rejected', local('2026-11-01', '12:00')),
    app('researching', 'researching'),
    app('applied-no-date', 'applied', null),
  ];

  it('lists only applications still "applied" 7 or more days after submitting', () => {
    const ids = followUpsDue(apps, TODAY).map((a) => a.id).sort();
    expect(ids).toEqual(['long-ago', 'seven-days']);
  });

  it('returns nothing for an empty list and does not change the list passed in', () => {
    expect(followUpsDue([], TODAY)).toEqual([]);
    const copy = structuredClone(apps);
    followUpsDue(apps, TODAY);
    expect(apps).toEqual(copy);
  });
});
