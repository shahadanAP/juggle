// A self-contained Fall 2026 semester for the Phase 3 tests (16 weeks, up to 6 courses).
// Kept separate from seed/ so these tests don't depend on the demo students.
import { DateTime } from 'luxon';
import type { ApplicationTask, Course, Deliverable, PlanBlock, PlannerInput, Weekday } from '../../src/types';

export const ZONE = 'America/Edmonton';

/** Local Calgary wall-clock time → UTC ISO string (uses the tz database, never a fixed offset). */
export function local(date: string, time: string): string {
  return DateTime.fromISO(`${date}T${time}`, { zone: ZONE }).toUTC().toISO({ suppressMilliseconds: true })!;
}

/** The date `days` after the Monday of term week `week` (week 1 = Aug 31, 2026). */
export function dayOf(week: number, days: number): string {
  return DateTime.fromISO('2026-08-31').plus({ weeks: week - 1, days }).toISODate()!;
}

const MEETINGS: [Weekday, Weekday][] = [
  ['MON', 'WED'],
  ['TUE', 'THU'],
];
const TIMES: [string, string][] = [
  ['09:00', '10:15'],
  ['10:30', '11:45'],
  ['12:00', '13:15'],
];

function course(i: number): Course {
  const id = `c${i}`;
  const [d1, d2] = MEETINGS[i % 2];
  const [start, end] = TIMES[Math.floor(i / 2) % 3];
  const d = (suffix: string, title: string, type: Deliverable['type'], due: string, weightPct: number): Deliverable => ({
    id: `${id}-${suffix}`,
    courseId: id,
    title,
    type,
    due,
    weightPct,
    status: 'scheduled',
  });
  return {
    id,
    code: `TEST ${i + 1}01`,
    name: `Test course ${i + 1}`,
    credits: 3,
    difficulty: 'normal',
    targetBand: 'B',
    classMeetings: [
      { day: d1, start, end },
      { day: d2, start, end },
    ],
    deliverables: [
      d('quiz', 'Quiz 1', 'quiz', local(dayOf(3 + i, 3), '10:00'), 10),
      d('a1', 'Assignment 1', 'assignment', local(dayOf(4 + (i % 3), 4), '23:59'), 15),
      d('mid', 'Midterm', 'midterm', local(dayOf(7 + (i % 3), 1), '18:00'), 25),
      d('proj', 'Project', 'project', local(dayOf(11 + (i % 2), 4), '23:59'), 20),
      d('final', 'Final exam', 'final', local(dayOf(16, i % 4), '09:00'), 30),
    ],
  };
}

function application(n: number, week: number): ApplicationTask {
  return {
    id: `app${n}`,
    company: `Company ${n}`,
    role: 'Summer analyst',
    deadline: local(dayOf(week, 4), '23:59'),
    hours: 2.5,
    stage: 'researching',
  };
}

/** A 16-week Fall 2026 semester (Aug 31 – Dec 18) with `courses` courses, a café job and Sunday family time. */
export function semester(courses = 6): PlannerInput {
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
      notifications: { email: true, crunch: true, deadlines: true, weeklyReview: true },
    },
    goals: [{ id: 'g1', type: 'academic', title: 'B average this term', target: 'B in every course', priority: 1, endDate: '2026-12-18' }],
    courses: Array.from({ length: courses }, (_, i) => course(i)),
    shiftPatterns: [
      { day: 'FRI', start: '17:00', end: '21:00', jobLabel: 'Cafe', offCampus: true },
      { day: 'SAT', start: '12:00', end: '19:00', jobLabel: 'Cafe', offCampus: true },
    ],
    shifts: [],
    protectedBlocks: [{ id: 'family', day: 'SUN', start: '13:00', end: '19:00', label: 'Sunday family time' }],
    applications: [application(1, 6), application(2, 8), application(3, 10)],
    oneOffEvents: [],
    checkins: [],
    weeklyReviews: [],
    pace: {},
    grades: [],
  };
}

/** A hand-made plan block (for updatePace, which reads the planned hours from the schedule). */
export function block(id: string, taskId: string, date: string, startTime: string, hours: number): PlanBlock {
  const start = DateTime.fromISO(`${date}T${startTime}`, { zone: ZONE });
  return {
    id,
    taskId,
    title: taskId,
    kind: taskId.startsWith('app:') ? 'application' : 'study',
    start: start.toUTC().toISO({ suppressMilliseconds: true })!,
    end: start.plus({ minutes: Math.round(hours * 60) }).toUTC().toISO({ suppressMilliseconds: true })!,
    pinned: false,
    done: true,
  };
}
