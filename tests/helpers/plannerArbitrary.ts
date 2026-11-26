// fast-check generator of random *valid* PlannerInputs for the scheduler property tests.
// Short terms (2-4 weeks) keep 100+ runs fast. Times come from the IANA time-zone database via
// luxon, never a hard-coded offset: current tz data (2026e) has Alberta staying on UTC-6 after
// Nov 1, 2026, so real clock changes are tested with the Mar 8, 2026 and Nov 2, 2025 weeks.
import fc from 'fast-check';
import { DateTime } from 'luxon';
import type {
  ApplicationTask,
  Course,
  Deliverable,
  DeliverableType,
  Goal,
  HHMM,
  OneOffEvent,
  PipelineStage,
  PlannerInput,
  ProtectedBlock,
  Shift,
  ShiftPattern,
  Weekday,
} from '../../src/types';

export const ZONE = 'America/Edmonton';
const DAYS: Weekday[] = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
// Mondays: Fall 2026 (start, week 8, week 9, after Nov 1), Winter 2027, plus weeks with a real
// clock change: spring forward Sun Mar 8, 2026 (23-hour day) and fall back Sun Nov 2, 2025 (25-hour day).
export const START_MONDAYS = ['2026-08-31', '2026-10-19', '2026-10-26', '2026-11-02', '2027-01-11', '2026-03-02', '2025-10-27'];
const TYPES: DeliverableType[] = ['quiz', 'assignment', 'case_report', 'project', 'midterm', 'final'];
const STAGES: PipelineStage[] = ['researching', 'researching', 'researching', 'applied', 'interview', 'offer', 'rejected'];

const pad = (n: number) => String(n).padStart(2, '0');
/** minutes since midnight -> 'HH:MM' (wraps past midnight) */
export const hhmm = (mins: number): HHMM => {
  const m = ((mins % 1440) + 1440) % 1440;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
};
/** local date + wall-clock minutes (may run past midnight) -> UTC ISO string ending in Z. DST-safe. */
export const localToUtc = (date: string, mins: number, zone = ZONE): string =>
  DateTime.fromISO(date, { zone })
    .plus({ days: Math.floor(mins / 1440) })
    .set({ hour: Math.floor((mins % 1440) / 60), minute: mins % 60, second: 0, millisecond: 0 })
    .toUTC()
    .toISO({ suppressMilliseconds: true }) as string;
const addDays = (date: string, n: number) => DateTime.fromISO(date).plus({ days: n }).toISODate() as string;

// Start minutes deliberately include off-grid times (:15, :45, :50) so 30-min grids get tested.
const minuteOfHour = fc.constantFrom(0, 15, 30, 45, 50);
const timeIn = (fromH: number, toH: number) =>
  fc.tuple(fc.integer({ min: fromH, max: toH }), minuteOfHour).map(([h, m]) => h * 60 + m);
const day = fc.constantFrom(...DAYS);
const recurrence = fc.constantFrom<'weekly' | 'biweekly'>('weekly', 'weekly', 'weekly', 'biweekly');

const slot = (startFromH: number, startToH: number, minDur: number, maxDur: number) =>
  fc.record({
    day,
    start: timeIn(startFromH, startToH),
    dur: fc.integer({ min: minDur, max: maxDur }),
    recurrence,
  }).map(({ day, start, dur, recurrence }) => ({ day, start: hhmm(start), end: hhmm(start + dur), recurrence }));

export interface GeneratedCase {
  input: PlannerInput;
  from: string; // opts.from: semesterStart 00:00 local, as UTC
}

export const plannerCase: fc.Arbitrary<GeneratedCase> = fc
  .record({
    startMonday: fc.constantFrom(...START_MONDAYS),
    weeks: fc.integer({ min: 2, max: 4 }),
    hasBreak: fc.boolean(),
    sleepStart: fc.constantFrom(22 * 60, 23 * 60, 23 * 60 + 30, 0, 60),
    sleepLen: fc.integer({ min: 6, max: 9 }),
    studyStart: fc.constantFrom(7, 8, 9, 10),
    studyEnd: fc.constantFrom(20, 21, 22, 23),
    maxFlex: fc.integer({ min: 2, max: 8 }),
    intlWorkCap: fc.boolean(),
    courses: fc.array(
      fc.record({
        credits: fc.constantFrom(1.5, 3, 3, 3, 4),
        difficulty: fc.constantFrom<'easy' | 'normal' | 'hard'>('easy', 'normal', 'hard'),
        targetBand: fc.constantFrom<'A' | 'B' | 'C'>('A', 'B', 'C'),
        meetings: fc.array(slot(8, 18, 50, 180), { minLength: 0, maxLength: 3 }),
        deliverables: fc.array(
          fc.record({
            type: fc.constantFrom(...TYPES),
            weight: fc.integer({ min: 5, max: 60 }),
            dayOffset: fc.integer({ min: 1, max: 27 }),
            dueMins: fc.constantFrom(8 * 60, 9 * 60 + 30, 13 * 60, 18 * 60, 23 * 60 + 59),
            status: fc.constantFrom<'scheduled' | 'TBA' | 'done'>('scheduled', 'scheduled', 'scheduled', 'scheduled', 'TBA', 'done'),
            share: fc.option(fc.integer({ min: 20, max: 100 }), { nil: undefined }),
          }),
          { minLength: 0, maxLength: 4 },
        ),
      }),
      { minLength: 1, maxLength: 6 },
    ),
    jobs: fc.array(
      fc.record({ offCampus: fc.boolean(), slots: fc.array(slot(6, 16, 180, 480), { minLength: 1, maxLength: 3 }) }),
      { minLength: 0, maxLength: 3 },
    ),
    confirmed: fc.array(
      fc.record({ dayOffset: fc.integer({ min: 0, max: 27 }), start: timeIn(6, 16), dur: fc.integer({ min: 120, max: 480 }) }),
      { minLength: 0, maxLength: 2 },
    ),
    protectedSlots: fc.array(slot(8, 20, 60, 360), { minLength: 0, maxLength: 3 }),
    events: fc.array(
      fc.record({ dayOffset: fc.integer({ min: 0, max: 27 }), start: timeIn(8, 20), dur: fc.integer({ min: 30, max: 240 }) }),
      { minLength: 0, maxLength: 3 },
    ),
    apps: fc.array(
      fc.record({
        dayOffset: fc.integer({ min: 1, max: 27 }),
        hours: fc.constantFrom(1, 1.5, 2, 2.5, 3, 4),
        stage: fc.constantFrom(...STAGES),
      }),
      { minLength: 0, maxLength: 3 },
    ),
    careerGoal: fc.boolean(),
  })
  .map((g): GeneratedCase => {
    const termDays = g.weeks * 7;
    const start = g.startMonday;
    const end = addDays(start, termDays - 3); // a Friday
    const inTerm = (offset: number) => addDays(start, Math.min(offset, termDays - 3));
    const breakWeeks = g.hasBreak ? [addDays(start, 7)] : [];

    const courses: Course[] = g.courses.map((c, ci) => {
      const id = `c${ci + 1}`;
      const deliverables: Deliverable[] = c.deliverables.map((d, di) => {
        const base = { id: `${id}-d${di + 1}`, courseId: id, title: `${d.type} ${di + 1}`, type: d.type, weightPct: d.weight };
        const share = d.share === undefined ? {} : { userSharePct: d.share };
        if (d.status === 'TBA') return { ...base, ...share, due: null, status: 'TBA' };
        return { ...base, ...share, due: localToUtc(inTerm(d.dayOffset), d.dueMins), status: d.status };
      });
      return {
        id,
        code: `TEST ${101 + ci}`,
        name: `Test course ${ci + 1}`,
        credits: c.credits,
        difficulty: c.difficulty,
        targetBand: c.targetBand,
        classMeetings: c.meetings,
        deliverables,
      };
    });

    const shiftPatterns: ShiftPattern[] = g.jobs.flatMap((j, ji) =>
      j.slots.map((s) => ({ ...s, jobLabel: `Job ${ji + 1}`, offCampus: j.offCampus })),
    );
    const shifts: Shift[] = g.confirmed.map((c, i) => {
      const date = inTerm(c.dayOffset);
      return {
        id: `shift-${i + 1}`,
        jobLabel: 'Job 1',
        offCampus: true,
        start: localToUtc(date, c.start),
        end: localToUtc(date, c.start + c.dur),
        confirmed: true,
      };
    });
    const protectedBlocks: ProtectedBlock[] = g.protectedSlots.map((s, i) => ({ ...s, id: `prot-${i + 1}`, label: `Protected ${i + 1}` }));
    const oneOffEvents: OneOffEvent[] = g.events.map((e, i) => {
      const date = inTerm(e.dayOffset);
      return { id: `event-${i + 1}`, title: `Event ${i + 1}`, start: localToUtc(date, e.start), end: localToUtc(date, e.start + e.dur) };
    });
    const applications: ApplicationTask[] = g.apps.map((a, i) => ({
      id: `app-${i + 1}`,
      company: `Company ${i + 1}`,
      role: 'Intern',
      deadline: localToUtc(inTerm(a.dayOffset), 23 * 60 + 59),
      hours: a.hours,
      stage: a.stage,
      ...(a.stage === 'researching' ? {} : { submittedAt: localToUtc(start, 12 * 60) }),
    }));
    const goals: Goal[] = [
      { id: 'goal-academic', type: 'academic', title: 'Grades', target: 'B average', priority: 2, endDate: end },
      ...(g.careerGoal
        ? [{ id: 'goal-career', type: 'career' as const, title: 'Apply', target: '5 applications', priority: 1 as const, endDate: addDays(start, 10) }]
        : []),
    ];

    const input: PlannerInput = {
      semesterStart: start,
      semesterEnd: end,
      breakWeeks,
      profile: {
        timezone: ZONE,
        sleepStart: hhmm(g.sleepStart),
        sleepEnd: hhmm(g.sleepStart + g.sleepLen * 60),
        livingTimeH: 21,
        socialReserveH: 7,
        commuteH: 5,
        slack: 0.1,
        maxFlexHoursPerDay: g.maxFlex,
        intlWorkCap: g.intlWorkCap,
        preferredStudyStart: hhmm(g.studyStart * 60),
        preferredStudyEnd: hhmm(g.studyEnd * 60),
        notifications: { email: false, crunch: true, deadlines: true, weeklyReview: true },
      },
      goals,
      courses,
      shiftPatterns,
      shifts,
      protectedBlocks,
      applications,
      oneOffEvents,
      checkins: [],
      weeklyReviews: [],
      pace: {},
      grades: [],
    };
    return { input, from: localToUtc(start, 0) };
  });
