/**
 * PREVIEW ONLY. A realistic Priya semester for building screens before seed/priya.json and the
 * real logic exist. Never import this from screens: it reaches the app only through
 * `src/lib/engine.ts` and `src/lib/demo.ts`, and only in dev (`import.meta.env.DEV`).
 * Marker for the production-bundle check: PREVIEW_FIXTURE_7f3a.
 */
import { DateTime } from 'luxon';
import type {
  ApplicationTask,
  Course,
  Deliverable,
  DeliverableType,
  PlannerInput,
  Shift,
  ShiftPattern,
  Weekday,
} from '../../types';

export const PREVIEW_MARKER = 'PREVIEW_FIXTURE_7f3a';
const TZ = 'America/Edmonton';
export const PREVIEW_JOB = 'Kensington Bean Cafe';

/** Local Calgary wall time → UTC ISO. */
function at(date: string, time: string): string {
  return DateTime.fromISO(`${date}T${time}`, { zone: TZ }).toUTC().toISO({ suppressMilliseconds: true }) ?? '';
}

function d(
  courseId: string,
  n: number,
  title: string,
  type: DeliverableType,
  due: string | null,
  weightPct: number,
  extra: Partial<Deliverable> = {},
): Deliverable {
  return {
    id: `${courseId}:${n}`,
    courseId,
    title,
    type,
    due,
    weightPct,
    status: due === null && type === 'final' ? 'TBA' : 'scheduled',
    ...extra,
  };
}

const courses: Course[] = [
  {
    id: 'pv-fnce341',
    code: 'FNCE 341',
    name: 'Corporate Finance',
    credits: 3,
    difficulty: 'hard',
    targetBand: 'A',
    classMeetings: [
      { day: 'MON', start: '10:00', end: '11:15' },
      { day: 'WED', start: '10:00', end: '11:15' },
    ],
    deliverables: [
      d('pv-fnce341', 1, 'Problem set 1', 'assignment', at('2026-09-25', '23:59'), 10),
      d('pv-fnce341', 2, 'Midterm', 'midterm', at('2026-10-21', '18:00'), 30),
      d('pv-fnce341', 3, 'Capital budgeting case', 'case_report', at('2026-11-27', '23:59'), 15),
      d('pv-fnce341', 4, 'Problem set 2', 'assignment', at('2026-12-04', '23:59'), 10),
      d('pv-fnce341', 5, 'Final exam', 'final', null, 35),
    ],
  },
  {
    id: 'pv-acct323',
    code: 'ACCT 323',
    name: 'Intermediate Financial Accounting I',
    credits: 3,
    difficulty: 'normal',
    targetBand: 'B',
    classMeetings: [
      { day: 'TUE', start: '09:30', end: '10:45' },
      { day: 'THU', start: '09:30', end: '10:45' },
    ],
    deliverables: [
      d('pv-acct323', 1, 'Quiz 1', 'quiz', at('2026-09-29', '09:30'), 5),
      d('pv-acct323', 2, 'Midterm', 'midterm', at('2026-10-22', '18:00'), 30),
      d('pv-acct323', 3, 'Quiz 2', 'quiz', at('2026-10-27', '09:30'), 5),
      d('pv-acct323', 4, 'Quiz 3', 'quiz', at('2026-11-24', '09:30'), 5),
      d('pv-acct323', 5, 'Final exam', 'final', at('2026-12-14', '09:00'), 40),
    ],
  },
  {
    id: 'pv-mktg317',
    code: 'MKTG 317',
    name: 'Consumer Behaviour',
    credits: 3,
    difficulty: 'normal',
    targetBand: 'B',
    classMeetings: [
      { day: 'TUE', start: '14:00', end: '15:15' },
      { day: 'THU', start: '14:00', end: '15:15' },
    ],
    deliverables: [
      d('pv-mktg317', 1, 'Brand diary assignment', 'assignment', at('2026-10-01', '23:59'), 15),
      d('pv-mktg317', 2, 'Midterm', 'midterm', at('2026-10-29', '14:00'), 25),
      d('pv-mktg317', 3, 'Group project', 'project', at('2026-12-04', '17:00'), 40),
      d('pv-mktg317', 4, 'Participation', 'assignment', null, 20),
    ],
  },
  {
    id: 'pv-hrod321',
    code: 'HROD 321',
    name: 'Human Resource Management',
    credits: 3,
    difficulty: 'easy',
    targetBand: 'B',
    classMeetings: [{ day: 'MON', start: '14:00', end: '16:45' }],
    deliverables: [
      d('pv-hrod321', 1, 'Hiring case report', 'case_report', at('2026-10-19', '23:59'), 20),
      d('pv-hrod321', 2, 'Reflection paper', 'assignment', at('2026-11-16', '23:59'), 15),
      d('pv-hrod321', 3, 'Final exam', 'final', at('2026-12-16', '13:00'), 40),
      d('pv-hrod321', 4, 'Participation', 'assignment', null, 25),
    ],
  },
  {
    id: 'pv-econ357',
    code: 'ECON 357',
    name: 'Money and Banking',
    credits: 3,
    difficulty: 'normal',
    targetBand: 'B',
    classMeetings: [
      { day: 'WED', start: '13:00', end: '14:15' },
      { day: 'FRI', start: '13:00', end: '14:15' },
    ],
    deliverables: [
      d('pv-econ357', 1, 'Quiz 1', 'quiz', at('2026-09-18', '13:00'), 10),
      d('pv-econ357', 2, 'Quiz 2', 'quiz', at('2026-10-22', '13:00'), 10),
      d('pv-econ357', 3, 'Midterm', 'midterm', at('2026-10-23', '13:00'), 30),
      d('pv-econ357', 4, 'Policy brief', 'assignment', at('2026-11-20', '23:59'), 10),
      d('pv-econ357', 5, 'Final exam', 'final', at('2026-12-15', '09:00'), 40),
    ],
  },
];

// Mark the case report as a group item with Priya's share, and leave the MKTG project share unset
// (so validateInput has an info row to show).
courses[0].deliverables[2].userSharePct = 50;

const shiftPatterns: ShiftPattern[] = [
  { day: 'TUE', start: '17:00', end: '21:00', jobLabel: PREVIEW_JOB, offCampus: true },
  { day: 'THU', start: '17:00', end: '21:00', jobLabel: PREVIEW_JOB, offCampus: true },
  { day: 'SAT', start: '10:00', end: '17:00', jobLabel: PREVIEW_JOB, offCampus: true },
];

const DAY_OFFSET: Record<Weekday, number> = { MON: 0, TUE: 1, WED: 2, THU: 3, FRI: 4, SAT: 5, SUN: 6 };

function shiftsForWeek(weekStart: string, extra: ShiftPattern[] = []): Shift[] {
  const monday = DateTime.fromISO(weekStart, { zone: TZ });
  return [...shiftPatterns, ...extra].map((p) => {
    const date = monday.plus({ days: DAY_OFFSET[p.day] }).toISODate() ?? weekStart;
    return {
      id: `pv-shift:${date}:${p.start}`,
      jobLabel: p.jobLabel,
      offCampus: p.offCampus,
      start: at(date, p.start),
      end: at(date, p.end),
      confirmed: true,
    };
  });
}

/** Confirmed rosters for weeks 1–12 (Sep 7 – Nov 23, skipping reading week); weeks 13+ are projected. */
function confirmedShifts(): Shift[] {
  const out: Shift[] = [];
  let monday = DateTime.fromISO('2026-09-07', { zone: TZ });
  const last = DateTime.fromISO('2026-11-23', { zone: TZ });
  while (monday <= last) {
    const ws = monday.toISODate() ?? '';
    if (ws !== '2026-11-09') {
      // Week 7 (Oct 19): the manager added a Friday evening shift during midterms.
      const extra: ShiftPattern[] =
        ws === '2026-10-19'
          ? [{ day: 'FRI', start: '17:00', end: '22:00', jobLabel: PREVIEW_JOB, offCampus: true }]
          : [];
      out.push(...shiftsForWeek(ws, extra));
    }
    monday = monday.plus({ weeks: 1 });
  }
  return out;
}

const applications: ApplicationTask[] = [
  {
    id: 'pv-app-atb',
    company: 'ATB Financial',
    role: 'Summer Analyst, Treasury',
    deadline: at('2026-10-16', '23:59'),
    hours: 2.5,
    stage: 'applied',
    submittedAt: at('2026-10-14', '20:00'),
    source: 'manual',
  },
  {
    id: 'pv-app-suncor',
    company: 'Suncor',
    role: 'Finance Intern (Summer 2027)',
    deadline: at('2026-10-23', '23:59'),
    hours: 2.5,
    stage: 'interview',
    submittedAt: at('2026-10-20', '21:00'),
    source: 'manual',
  },
  {
    id: 'pv-app-rbc',
    company: 'RBC Capital Markets',
    role: 'Summer Analyst, Investment Banking',
    deadline: at('2026-11-30', '23:59'),
    hours: 4,
    stage: 'researching',
    source: 'url',
  },
  {
    id: 'pv-app-td',
    company: 'TD Securities',
    role: 'Summer Analyst, Global Markets',
    deadline: at('2026-12-04', '23:59'),
    hours: 3,
    stage: 'researching',
    source: 'paste',
  },
  {
    id: 'pv-app-deloitte',
    company: 'Deloitte',
    role: 'Financial Advisory Intern',
    deadline: at('2026-12-02', '23:59'),
    hours: 2.5,
    stage: 'researching',
    source: 'manual',
  },
];

/** Priya: 3rd-year Finance, ~15 h/week café shifts, Fall 2026 (preview data). */
export function priyaPreviewInput(): PlannerInput {
  return {
    semesterStart: '2026-09-07',
    semesterEnd: '2026-12-18',
    breakWeeks: ['2026-11-09'],
    profile: {
      timezone: TZ,
      sleepStart: '23:00',
      sleepEnd: '07:00',
      livingTimeH: 21,
      socialReserveH: 7,
      commuteH: 5,
      slack: 0.1,
      maxFlexHoursPerDay: 5,
      intlWorkCap: false,
      preferredStudyStart: '08:00',
      preferredStudyEnd: '22:00',
      notifications: { email: true, crunch: true, deadlines: true, weeklyReview: true },
    },
    goals: [
      {
        id: 'pv-goal-apps',
        type: 'career',
        title: '10 internship applications by Nov 30',
        target: '10 applications',
        priority: 1,
        endDate: '2026-11-30',
      },
      {
        id: 'pv-goal-gpa',
        type: 'academic',
        title: '3.7+ GPA this term',
        target: '3.7 GPA',
        priority: 2,
        endDate: '2026-12-18',
      },
      {
        id: 'pv-goal-work',
        type: 'work',
        title: '12–15 work hours a week',
        target: '15 hours a week',
        priority: 3,
        endDate: '2026-12-18',
      },
      {
        id: 'pv-goal-family',
        type: 'personal',
        title: 'Sunday family time',
        target: '4 h every Sunday',
        priority: 4,
        endDate: '2026-12-18',
      },
    ],
    courses: structuredClone(courses),
    shiftPatterns: structuredClone(shiftPatterns),
    shifts: confirmedShifts(),
    protectedBlocks: [{ id: 'pv-protect-family', day: 'SUN', start: '16:00', end: '20:00', label: 'Sunday family time' }],
    applications: structuredClone(applications),
    oneOffEvents: [
      { id: 'pv-event-dentist', title: 'Dentist', start: at('2026-11-25', '15:00'), end: at('2026-11-25', '16:00') },
    ],
    checkins: [],
    weeklyReviews: [],
    pace: {},
    grades: [
      { deliverableId: 'pv-fnce341:1', scorePct: 88 },
      { deliverableId: 'pv-econ357:1', scorePct: 81 },
    ],
  };
}

/**
 * The same semester with the international 24 h work cap on and a 26 h confirmed week
 * (week 11, Nov 16), so the over-cap banner can be previewed.
 */
export function priyaPreviewInputWithWorkCap(): PlannerInput {
  const input = priyaPreviewInput();
  input.profile.intlWorkCap = true;
  const ws = '2026-11-16';
  input.shifts = input.shifts.filter((s) => !(s.start >= at(ws, '00:00') && s.start < at('2026-11-23', '00:00')));
  input.shifts.push(
    ...shiftsForWeek(ws, [
      { day: 'FRI', start: '16:00', end: '22:00', jobLabel: PREVIEW_JOB, offCampus: true },
      { day: 'SUN', start: '09:00', end: '14:00', jobLabel: PREVIEW_JOB, offCampus: true },
    ]),
  );
  return input;
}
