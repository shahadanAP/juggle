// Test-only builders. The default student is the PRD capacity example: 40.5 free hours a week.
import type { Course, Deliverable, PlannerInput, Shift } from '../../types';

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
