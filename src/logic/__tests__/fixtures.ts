// Test-only builders. The default student is the PRD capacity example: 40.5 free hours a week.
import type { Course, Deliverable, PlannerInput, Shift } from '../../types/index.js';

export const ZONE = 'America/Edmonton';

/** 13 hours of class a week. */
const classMeetings: Course['classMeetings'] = [
  { day: 'MON', start: '09:00', end: '13:00' },
  { day: 'TUE', start: '09:00', end: '13:00' },
  { day: 'WED', start: '09:00', end: '14:00' },
];

export function deliverable(over: Partial<Deliverable> = {}): Deliverable {
  return {
    id: 'd1',
    courseId: 'c1',
    title: 'Midterm',
    type: 'midterm',
    due: '2026-10-28T18:00:00Z', // Wed Oct 28, week 9
    weightPct: 30,
    status: 'scheduled',
    ...over,
  };
}

export function course(over: Partial<Course> = {}): Course {
  return {
    id: 'c1',
    code: 'FNCE 341',
    name: 'Finance',
    credits: 3,
    difficulty: 'normal',
    targetBand: 'B',
    classMeetings: [],
    deliverables: [],
    ...over,
  };
}

/** 15 hours of pattern shifts, 13 of class and 6 of protected time. */
export function student(over: Partial<PlannerInput> = {}): PlannerInput {
  return {
    semesterStart: '2026-08-31',
    semesterEnd: '2026-12-18',
    breakWeeks: ['2026-11-09'],
    profile: {
      timezone: ZONE,
      sleepStart: '23:00',
      sleepEnd: '07:00',
      livingTimeH: 21,
      socialReserveH: 7,
      commuteH: 5,
      slack: 0.1,
      maxFlexHoursPerDay: 6,
      intlWorkCap: false,
      preferredStudyStart: '08:00',
      preferredStudyEnd: '22:00',
      notifications: { email: false, crunch: true, deadlines: true, weeklyReview: true },
    },
    goals: [],
    courses: [course({ classMeetings })],
    shiftPatterns: [
      { day: 'FRI', start: '14:00', end: '22:00', jobLabel: 'Cafe', offCampus: true },
      { day: 'SAT', start: '10:00', end: '17:00', jobLabel: 'Cafe', offCampus: true },
    ],
    shifts: [],
    protectedBlocks: [{ id: 'p1', label: 'Family time', day: 'SUN', start: '13:00', end: '19:00' }],
    applications: [],
    oneOffEvents: [],
    checkins: [],
    weeklyReviews: [],
    pace: {},
    grades: [],
    ...over,
  };
}

export function shift(start: string, end: string, over: Partial<Shift> = {}): Shift {
  return { id: `shift-${start}`, jobLabel: 'Cafe', offCampus: true, start, end, confirmed: true, ...over };
}

const due = (date: string) => `${date}T18:00:00Z`;
const items = (c: number): Deliverable[] => [
  deliverable({ id: `c${c}-a1`, type: 'assignment', weightPct: 10, due: due(`2026-09-${10 + c}`) }),
  deliverable({ id: `c${c}-case`, type: 'case_report', weightPct: 15, due: due(`2026-10-0${c}`) }),
  deliverable({ id: `c${c}-mid`, type: 'midterm', weightPct: 30, due: due(`2026-10-${20 + c}`) }),
  deliverable({ id: `c${c}-proj`, type: 'project', weightPct: 20, due: due(`2026-11-${15 + c}`) }),
  deliverable({ id: `c${c}-fin`, type: 'final', weightPct: 25, due: due(`2026-12-${String(8 + c).padStart(2, '0')}`) }),
];
/** A full 16-week term: six courses with five graded items each, usual shifts and a career goal. */
const courses: Course[] = [1, 2, 3, 4, 5, 6].map((c) =>
  course({ id: `c${c}`, code: `TEST ${c}`, deliverables: items(c).map((d) => ({ ...d, courseId: `c${c}` })) }),
);
export const busyTerm = (): PlannerInput => student({
  courses,
  goals: [{ id: 'g', type: 'career', title: 'Apply', target: '5', priority: 1, endDate: '2026-11-30' }],
  applications: [1, 2, 3].map((n) => ({ id: `a${n}`, company: `Co ${n}`, role: 'Intern', deadline: due(`2026-10-1${n}`), hours: 2.5, stage: 'researching' as const })),
});
