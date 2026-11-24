/**
 * Test-only data and harness for the week screen. Week 7 = Oct 19–25, 2026 (UTC-6 until Nov 1).
 * Uses the real AppProvider + reducer; tests mock src/lib/engine, src/lib/api and src/lib/supabase.
 */
import { render } from '@testing-library/react';
import { useEffect, useRef, type ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { AppProvider, useApp, type AppContextValue } from '../../../lib/appState';
import { Week } from '../../../pages/Week';
import type { PlanBlock, PlannerInput, RebalanceResult, ScheduleResult } from '../../../types';

// Denver still changes clocks, so these tests cover DST. (Alberta stays on UTC-6 from Nov 2026.)
export const TZ = 'America/Denver';

export function testInput(): PlannerInput {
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
      notifications: { email: false, crunch: false, deadlines: false, weeklyReview: false },
    },
    goals: [{ id: 'g1', type: 'career', title: '10 applications', target: '10', priority: 1, endDate: '2026-11-30' }],
    courses: [
      {
        id: 'c1',
        code: 'FNCE 341',
        name: 'Corporate Finance',
        credits: 3,
        difficulty: 'hard',
        targetBand: 'A',
        classMeetings: [
          { day: 'MON', start: '10:00', end: '11:15' },
          { day: 'WED', start: '14:00', end: '15:50', recurrence: 'biweekly' },
        ],
        deliverables: [],
      },
    ],
    shiftPatterns: [
      { day: 'TUE', start: '17:00', end: '21:00', jobLabel: 'Cafe', offCampus: true },
      { day: 'SAT', start: '10:00', end: '17:00', jobLabel: 'Cafe', offCampus: true },
    ],
    shifts: [
      // Week 8 (Oct 26) has a confirmed roster: one Tuesday shift.
      { id: 's8', jobLabel: 'Cafe', offCampus: true, start: '2026-10-27T23:00:00Z', end: '2026-10-28T03:00:00Z', confirmed: true },
    ],
    protectedBlocks: [{ id: 'p1', day: 'SUN', start: '16:00', end: '20:00', label: 'Sunday family time' }],
    applications: [],
    oneOffEvents: [{ id: 'e1', title: 'Dentist', start: '2026-10-22T21:00:00Z', end: '2026-10-22T22:00:00Z' }],
    checkins: [],
    weeklyReviews: [],
    pace: {},
    grades: [],
  };
}

export const BLOCK_THU: PlanBlock = {
  id: 'prep:fnce#1',
  taskId: 'prep:fnce',
  title: 'FNCE 341 midterm prep',
  kind: 'study',
  start: '2026-10-22T20:00:00Z', // Thu 2 pm
  end: '2026-10-22T21:00:00Z',
  pinned: false,
  done: false,
};

export const BLOCK_FRI: PlanBlock = {
  id: 'app:rbc#1',
  taskId: 'app:rbc',
  title: 'RBC application',
  kind: 'application',
  start: '2026-10-23T15:00:00Z', // Fri 9 am
  end: '2026-10-23T16:00:00Z',
  pinned: false,
  done: false,
};

export function testSchedule(): ScheduleResult {
  return {
    blocks: [structuredClone(BLOCK_THU), structuredClone(BLOCK_FRI)],
    unplaced: [{ taskId: 'prep:acct', title: 'ACCT 323 midterm prep', hours: 3, reason: 'No free time before Thu, Oct 22, 6 pm' }],
    options: [
      { kind: 'reduce_goal', text: 'Do one fewer application this week (frees 3 h)', hoursFreed: 3 },
      { kind: 'shift_message', text: 'Ask your manager to swap your Sat Cafe shift (frees 7 h)', hoursFreed: 7 },
    ],
  };
}

/** A rebalance result: the Thu prep moves to Sat 9 am. */
export function movedResult(): RebalanceResult {
  const moved: PlanBlock = { ...BLOCK_THU, start: '2026-10-24T15:00:00Z', end: '2026-10-24T16:00:00Z' };
  return {
    schedule: { blocks: [structuredClone(BLOCK_FRI), moved], unplaced: [], options: [] },
    diff: {
      moved: [{ blockId: BLOCK_THU.id, title: BLOCK_THU.title, from: { start: BLOCK_THU.start, end: BLOCK_THU.end }, to: { start: moved.start, end: moved.end } }],
      added: [],
      removed: [],
      protectedTouched: false,
    },
  };
}

/** Holds the latest useApp() value for assertions. */
export const app: { current: AppContextValue | null } = { current: null };

function Seed({ input, schedule, children }: { input: PlannerInput | null; schedule: ScheduleResult | null; children: ReactNode }) {
  const ctx = useApp();
  app.current = ctx;
  const seeded = useRef(false);
  useEffect(() => {
    if (ctx.ready && !seeded.current && input) {
      seeded.current = true;
      ctx.createPlan(input, schedule);
    }
  }, [ctx, input, schedule]);
  if (!ctx.ready || (input && !ctx.state)) return <p>Seeding…</p>;
  return children;
}

/** Render any screen with a plan (or none) under the real AppProvider. */
export function renderWithPlan(ui: ReactNode, input: PlannerInput | null, schedule: ScheduleResult | null, path = '/') {
  app.current = null;
  return render(
    <AppProvider>
      <MemoryRouter initialEntries={[path]}>
        <Seed input={input} schedule={schedule}>
          {ui}
        </Seed>
      </MemoryRouter>
    </AppProvider>,
  );
}

/** Render /week with a plan (or none). */
export function renderWeek(input: PlannerInput | null = testInput(), schedule: ScheduleResult | null = testSchedule()) {
  return renderWithPlan(<Week />, input, schedule, '/week');
}
