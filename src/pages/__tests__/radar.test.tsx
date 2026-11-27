import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppContextValue } from '../../lib/appState';
import type { FixSuggestion, PlanBlock, PlannerInput, ScheduleResult, UserState, WeekLoad } from '../../types';

// ---------- mocks ----------

const app = vi.hoisted(() => ({ current: null as unknown as AppContextValue }));
vi.mock('../../lib/appState', () => ({ useApp: () => app.current }));

const engine = vi.hoisted(() => ({
  computeWeeklyLoad: vi.fn(),
  suggestFixes: vi.fn(),
  workCapMessages: vi.fn(),
  buildPlanSchedule: vi.fn(),
}));
vi.mock('../../lib/engine', () => ({
  ...engine,
  isNotImplemented: (err: unknown) => err instanceof Error && err.message.startsWith('not implemented'),
  isUsingMocks: () => false,
  subscribeMockUsage: () => () => {},
}));

const store = vi.hoisted(() => ({ track: vi.fn(async () => {}) }));
vi.mock('../../lib/store', () => store);

import { Radar } from '../Radar';

// ---------- fixtures (America/Edmonton, term starts Mon Sep 7 2026; "today" is Thu Oct 1 = week 4) ----------

function makeInput(overrides: Partial<PlannerInput> = {}): PlannerInput {
  return {
    semesterStart: '2026-09-07',
    semesterEnd: '2026-10-25',
    breakWeeks: [],
    profile: {
      timezone: 'America/Edmonton',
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
      notifications: { email: false, crunch: false, deadlines: false, weeklyReview: false },
    },
    goals: [],
    courses: [
      {
        id: 'fnce',
        code: 'FNCE 341',
        name: 'Finance',
        credits: 3,
        difficulty: 'normal',
        targetBand: 'B',
        classMeetings: [],
        deliverables: [
          { id: 'd1', courseId: 'fnce', title: 'Midterm', type: 'midterm', due: '2026-10-16T21:00:00Z', weightPct: 30, status: 'scheduled' },
          { id: 'd2', courseId: 'fnce', title: 'Quiz 2', type: 'quiz', due: '2026-10-08T23:00:00Z', weightPct: 5, status: 'scheduled' },
          { id: 'd3', courseId: 'fnce', title: 'Problem set', type: 'assignment', due: '2026-10-09T05:00:00Z', weightPct: 10, status: 'scheduled' },
        ],
      },
    ],
    shiftPatterns: [],
    shifts: [],
    protectedBlocks: [],
    applications: [],
    oneOffEvents: [],
    checkins: [],
    weeklyReviews: [],
    pace: {},
    grades: [],
    ...overrides,
  };
}

function week(n: number, weekStart: string, partial: Partial<WeekLoad> = {}): WeekLoad {
  return {
    weekStart,
    weekNumber: n,
    capacityH: 40,
    demandH: 20,
    load: 0.5,
    status: 'green',
    confidence: 'confirmed',
    sameDayFlags: [],
    offCampusH: 0,
    overWorkCap: false,
    topItems: [],
    ...partial,
  };
}

const WEEKS: WeekLoad[] = [
  week(3, '2026-09-21', { topItems: ['Old item'] }),
  week(4, '2026-09-28'),
  week(5, '2026-10-05', { status: 'amber', load: 0.95, demandH: 38, confidence: 'estimated', sameDayFlags: ['2026-10-08'], topItems: ['Hidden amber item'] }),
  week(6, '2026-10-12', { status: 'red', load: 1.13, demandH: 45, capacityH: 40, topItems: ['FNCE 341 Midterm', '3 applications'] }),
  week(7, '2026-10-19', { topItems: ['Hidden green item'] }),
];

const MOVE_FIX: FixSuggestion = {
  weekStart: '2026-10-12',
  taskId: 'prep:d1',
  text: 'Start FNCE 341 midterm prep in week 5 (moves 1 h)',
  hoursMoved: 1,
  toWeekStart: '2026-10-05',
};
const GUIDANCE_FIX: FixSuggestion = {
  weekStart: '2026-10-12',
  taskId: '',
  text: 'No earlier week has room. See the options under unplaced hours on This week.',
  hoursMoved: 0,
  toWeekStart: '2026-10-12',
};

const RED_WEEK_BLOCK: PlanBlock = {
  id: 'prep:d1#1',
  taskId: 'prep:d1',
  title: 'FNCE 341 midterm prep',
  kind: 'study',
  start: '2026-10-13T15:00:00Z',
  end: '2026-10-13T16:00:00Z',
  pinned: false,
  done: false,
};
const SCHEDULE: ScheduleResult = { blocks: [RED_WEEK_BLOCK], unplaced: [], options: [] };

// ---------- harness: a tiny stand-in for AppProvider that keeps state ----------

function Harness({ input, schedule = SCHEDULE, overrides = {} }: { input: PlannerInput; schedule?: ScheduleResult | null; overrides?: Partial<AppContextValue> }) {
  const [state, setState] = useState<UserState>({ tier: 'free', upgradeIntentAt: null, input, schedule, lastRebalance: null });
  app.current = {
    mode: 'demo',
    ready: true,
    session: null,
    user: null,
    authAvailable: false,
    state,
    hasPlan: true,
    stateLoading: false,
    loadError: null,
    saveStatus: 'idle',
    saveError: null,
    demoStatus: 'idle',
    canUndo: false,
    startDemo: async () => true,
    exitDemo: () => {},
    signOut: async () => {},
    reloadState: async () => {},
    createPlan: () => {},
    updateInput: () => {},
    setSchedule: (s) => setState((cur) => ({ ...cur, schedule: s })),
    applyRebalance: () => {
      throw new Error('unused');
    },
    setRebalanceExplanation: () => {},
    acceptRebalance: () => {},
    undoRebalance: () => {},
    retrySave: () => {},
    deleteData: async () => {},
    exportData: () => {},
    ...overrides,
  } as AppContextValue;
  return <Radar />;
}

function renderRadar(input = makeInput(), opts: { schedule?: ScheduleResult | null; overrides?: Partial<AppContextValue>; path?: string } = {}) {
  return render(
    <MemoryRouter initialEntries={[opts.path ?? '/radar']}>
      <Routes>
        <Route path="/radar" element={<Harness input={input} schedule={opts.schedule === undefined ? SCHEDULE : opts.schedule} overrides={opts.overrides} />} />
        <Route path="/week" element={<p>This week screen</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-01T18:00:00Z'));
  engine.computeWeeklyLoad.mockReturnValue(WEEKS);
  engine.suggestFixes.mockReturnValue([MOVE_FIX, GUIDANCE_FIX]);
  engine.workCapMessages.mockReturnValue([]);
  engine.buildPlanSchedule.mockImplementation((_input: PlannerInput, opts: { locked?: PlanBlock[] }) => ({
    blocks: [...(opts.locked ?? [])],
    unplaced: [],
    options: [],
  }));
  store.track.mockClear();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

// ---------- tests ----------

/** The detail panel for the picked week. */
function detail(container: HTMLElement): HTMLElement {
  const el = container.querySelector<HTMLElement>('section[data-week]');
  if (!el) throw new Error('no week detail');
  return el;
}
const column = (n: number) => screen.getByRole('option', { name: new RegExp(`^Week ${n},`) });

describe('Crunch Radar', () => {
  it('shows every week of the term on one chart, each described in words', () => {
    renderRadar();
    expect(screen.getByRole('heading', { level: 1, name: 'Your semester, week by week' })).toBeInTheDocument();
    expect(within(screen.getByRole('listbox', { name: 'Weeks of the term' })).getAllByRole('option')).toHaveLength(5);
    expect(column(6)).toHaveAccessibleName(/overloaded, 113% of free time\. 45 h of work, 40 h free\. due: FNCE 341 Midterm/);
    expect(column(5)).toHaveAccessibleName(/tight, .*due: FNCE 341 Quiz 2, FNCE 341 Problem set/);
    expect(column(4)).toHaveAccessibleName(/this week\. on track/);
    expect(column(3)).toHaveAccessibleName(/past/);
    expect(screen.getByText('Whole term').parentElement).toHaveTextContent(/% full/);
    expect(store.track).toHaveBeenCalledWith('radar_viewed', { weeks: 5, overloaded: 1 });
  });

  it('answers at a glance and opens on the first overloaded week', () => {
    const { container } = renderRadar();
    expect(screen.getByRole('heading', { name: '1 heavy week ahead' })).toBeInTheDocument();
    expect(screen.getByText('Busiest: week 6, Oct 12')).toBeInTheDocument();
    expect(screen.getByText('Next exam').parentElement).toHaveTextContent('15 daysFNCE 341');
    const panel = detail(container);
    expect(panel).toHaveAttribute('data-week', '2026-10-12');
    expect(column(6)).toHaveAttribute('aria-selected', 'true');
    expect(within(panel).getByText('Overloaded').closest('[data-status]')).toHaveAttribute('data-status', 'red');
    expect(within(panel).getByText('45 h of work, 40 h free')).toBeInTheDocument();
    const due = within(panel).getByRole('list', { name: 'Due in week 6' });
    expect(due).toHaveTextContent('Exam: Fri 16FNCE 341Midterm');
  });

  it('counts exams and assignments under their week, in rows named in words', () => {
    const { container } = renderRadar();
    const row = (kind: string) => container.querySelector<HTMLElement>(`[data-row="${kind}"]`)!;
    expect(row('exam')).toHaveTextContent('Exams');
    expect(row('exam').querySelector('[data-week-count]')).toHaveAttribute('data-week-count', '2026-10-12');
    expect(row('graded')).toHaveTextContent('Assignments');
    expect(row('graded').querySelector('[data-week-count="2026-10-05"]')).toHaveTextContent('2');
    expect(row('application')).toBeNull();
  });

  it('opens any week, past ones too, from the panel or with Enter on the chart', () => {
    renderRadar();
    expect(screen.getByRole('link', { name: 'Open week 6' })).toHaveAttribute('href', '/week?week=2026-10-12');
    fireEvent.click(column(3));
    expect(screen.getByRole('link', { name: 'Open week 3' })).toHaveAttribute('href', '/week?week=2026-09-21');
    fireEvent.click(column(4));
    expect(screen.getByRole('link', { name: 'Open week 4' })).toHaveAttribute('href', '/week');
    fireEvent.keyDown(column(4), { key: 'Enter' });
    expect(screen.queryByRole('listbox', { name: 'Weeks of the term' })).not.toBeInTheDocument();
  });

  it('picks a week by tap, arrow keys or the step buttons', () => {
    const { container } = renderRadar();
    fireEvent.click(column(4));
    expect(detail(container)).toHaveAttribute('data-timing', 'current');
    expect(detail(container)).toHaveTextContent('Sep 28 – Oct 4 · This week');
    fireEvent.keyDown(column(4), { key: 'ArrowLeft' });
    expect(detail(container)).toHaveAttribute('data-timing', 'past');
    expect(column(3)).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Previous week' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Next week' }));
    expect(detail(container)).toHaveAttribute('data-week', '2026-09-28');
  });

  it("opens the asked week's fixes, as linked from Home", () => {
    const { container } = renderRadar(makeInput(), { path: '/radar?week=2026-10-12' });
    expect(within(detail(container)).getByRole('button', { name: /Hide fixes/ })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(MOVE_FIX.text)).toBeInTheDocument();
  });

  it('only asks for fixes from this week on, so nothing is moved into the past', () => {
    renderRadar();
    const weeks = engine.suggestFixes.mock.calls[0][1] as WeekLoad[];
    expect(weeks.map((w) => w.weekStart)).toEqual(WEEKS.slice(1).map((w) => w.weekStart));
  });

  it('says nothing is overloaded when no week ahead is red', () => {
    engine.computeWeeklyLoad.mockReturnValue(WEEKS.map((w) => ({ ...w, status: 'green' as const })));
    const { container } = renderRadar();
    expect(screen.getByRole('heading', { name: 'No heavy weeks ahead' })).toBeInTheDocument();
    expect(detail(container)).toHaveAttribute('data-timing', 'current');
    expect(screen.queryByRole('button', { name: /See fixes/ })).not.toBeInTheDocument();
    expect(engine.suggestFixes).not.toHaveBeenCalled();
  });

  it('shows the est. badge with an accessible explanation, and same-day flags (bolt icon) with the date', () => {
    const { container } = renderRadar();
    expect(within(detail(container)).queryByText('est.')).not.toBeInTheDocument();
    fireEvent.click(column(5));
    const panel = detail(container);
    expect(within(panel).getByText('est.')).toBeInTheDocument();
    expect(panel).toHaveTextContent('est. (estimated from your usual shifts until the real roster is in)');
    const flag = panel.querySelector('[data-flag="same-day"]')!;
    expect(flag.querySelector('svg')).not.toBeNull();
    expect(flag).toHaveTextContent('Same-day deadlines: 2 things due Thu, Oct 8');
  });

  it('expands fixes, applies one as pinned prep in the earlier week, and undoes it exactly', () => {
    const { container } = renderRadar();
    const red = detail(container);
    const toggle = within(red).getByRole('button', { name: /See fixes/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');

    expect(within(red).getByText(MOVE_FIX.text)).toBeInTheDocument();
    expect(within(red).getByText('Moves 1 h into Week 5 · Oct 5 – 11')).toBeInTheDocument();
    // The no-room suggestion is guidance pointing to This week.
    expect(within(red).getByText(GUIDANCE_FIX.text)).toBeInTheDocument();
    expect(within(red).getByRole('link', { name: 'See options on This week' })).toHaveAttribute('href', '/week');

    act(() => {
      fireEvent.click(within(red).getByRole('button', { name: `Apply: ${MOVE_FIX.text}` }));
    });

    // Rebuilt with every block locked, the moved one pinned in Mon Oct 5, 8 am (14:00 UTC).
    const opts = engine.buildPlanSchedule.mock.calls.at(-1)![1] as { locked: PlanBlock[] };
    expect(opts.locked).toHaveLength(1);
    const after = app.current.state!.schedule!;
    expect(after.blocks).toEqual([{ ...RED_WEEK_BLOCK, start: '2026-10-05T14:00:00Z', end: '2026-10-05T15:00:00Z', pinned: true }]);
    expect(within(red).getByText(/Moved 1 h into Week 5 · Oct 5 – 11 and pinned it/)).toBeInTheDocument();
    expect(store.track).toHaveBeenCalledWith('fix_applied', { hours: 1 });

    act(() => {
      fireEvent.click(within(red).getByRole('button', { name: 'Undo' }));
    });
    expect(app.current.state!.schedule).toEqual(SCHEDULE);
    expect(within(red).getByText('Undone. Your plan is back to how it was.')).toBeInTheDocument();
    expect(within(red).getByRole('button', { name: `Apply: ${MOVE_FIX.text}` })).toBeInTheDocument();
  });

  it("explains instead of changing anything when there's no free time in the target week", () => {
    const busy = makeInput({
      oneOffEvents: [{ id: 'e1', title: 'Trip', start: '2026-10-05T06:00:00Z', end: '2026-10-12T06:00:00Z' }],
    });
    const { container } = renderRadar(busy);
    const red = detail(container);
    fireEvent.click(within(red).getByRole('button', { name: /See fixes/ }));
    fireEvent.click(within(red).getByRole('button', { name: `Apply: ${MOVE_FIX.text}` }));
    expect(within(red).getByText(/Week 5 has no free study time left for this/)).toBeInTheDocument();
    expect(app.current.state!.schedule).toEqual(SCHEDULE);
    expect(store.track).not.toHaveBeenCalledWith('fix_applied', expect.anything());
  });

  it('shows the work-cap banner with the IRCC page as a real link, and hides it when no week is over', () => {
    const url = 'https://www.canada.ca/en/immigration-refugees-citizenship/services/study-canada/work/work-off-campus.html';
    engine.workCapMessages.mockReturnValue([
      `Week 6 (Oct 12): 26 h of off-campus work. That's over the 24 h weekly limit for international students during classes. Planning aid only, not legal advice. ${url}`,
    ]);
    const { unmount } = renderRadar();
    expect(screen.getByText('Off-campus work over 24 h')).toBeInTheDocument();
    expect(screen.getByText(/26 h of off-campus work/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /IRCC: working off campus/ })).toHaveAttribute('href', url);
    unmount();

    engine.workCapMessages.mockReturnValue([]);
    renderRadar();
    expect(screen.queryByText('Off-campus work over 24 h')).not.toBeInTheDocument();
  });

  it('links overloaded weeks ahead to the manager message, only for students with a job', () => {
    const shiftPatterns = [{ day: 'SAT' as const, start: '10:00', end: '17:00', jobLabel: 'Cafe', offCampus: true }];
    const { unmount } = renderRadar(makeInput({ shiftPatterns }));
    expect(screen.getByRole('link', { name: /Message your manager/ })).toHaveAttribute('href', '/message?week=2026-10-12');
    fireEvent.click(column(5));
    expect(screen.queryByRole('link', { name: /Message your manager/ })).not.toBeInTheDocument();
    unmount();
    renderRadar();
    expect(screen.queryByRole('link', { name: /Message your manager/ })).not.toBeInTheDocument();
  });

  it('shows an empty state linking to /start when there are no courses', () => {
    renderRadar(makeInput({ courses: [] }));
    expect(screen.getByText('No weeks to forecast yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Add courses' })).toHaveAttribute('href', '/start');
    expect(engine.computeWeeklyLoad).not.toHaveBeenCalled();
  });

  it('shows an error state with a plain message when the forecast throws, and retries', () => {
    engine.computeWeeklyLoad.mockImplementation(() => {
      throw new Error('not implemented: computeWeeklyLoad');
    });
    renderRadar();
    expect(screen.getByRole('alert')).toHaveTextContent("Your forecast didn't load");
    expect(screen.getByRole('alert')).toHaveTextContent("isn't switched on in this version yet");

    engine.computeWeeklyLoad.mockReturnValue(WEEKS);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.queryByText("Your forecast didn't load")).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /^Week 6/ })).toBeInTheDocument();
  });

  it('shows a loading state while the plan loads', () => {
    renderRadar(makeInput(), { overrides: { stateLoading: true } });
    expect(screen.getByRole('status')).toHaveTextContent('Loading your forecast…');
  });
});
