import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { MemoryRouter } from 'react-router-dom';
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
      <Harness input={input} schedule={opts.schedule === undefined ? SCHEDULE : opts.schedule} overrides={opts.overrides} />
    </MemoryRouter>,
  );
}

function row(container: HTMLElement, weekStart: string): HTMLElement {
  const el = container.querySelector<HTMLElement>(`[data-week="${weekStart}"]`);
  if (!el) throw new Error(`no row for ${weekStart}`);
  return el;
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

describe('Crunch Radar', () => {
  it('renders a row per week with label, status word + icon, %, hours and a text equivalent for the bar', () => {
    const { container } = renderRadar();
    expect(screen.getByRole('heading', { level: 1, name: 'Your semester, week by week' })).toBeInTheDocument();

    const red = row(container, '2026-10-12');
    expect(within(red).getByText('Week 6 · Oct 12 – 18')).toBeInTheDocument();
    const badge = within(red).getByText('Overloaded').closest('[data-status]')!;
    expect(badge).toHaveAttribute('data-status', 'red');
    expect(badge.querySelector('svg')).not.toBeNull();
    // The % counts up on screen; screen readers (and this test) read the final value.
    expect(within(red).getByText('113%', { selector: '.sr-only' })).toBeInTheDocument();
    expect(within(red).getByText('45 h needed / 40 h free')).toBeInTheDocument();
    expect(within(red).getByRole('img', { name: /113% of free time: 13% more than fits/ })).toBeInTheDocument();
    expect(within(red).getByTestId('load-overflow')).toBeInTheDocument();

    expect(within(row(container, '2026-10-05')).getByText('Tight')).toBeInTheDocument();
    expect(within(row(container, '2026-10-19')).getByText('On track')).toBeInTheDocument();
    expect(store.track).toHaveBeenCalledWith('radar_viewed', { weeks: 5, overloaded: 1 });
  });

  it('marks the current week, keeps past weeks collapsed and de-emphasised, and shows a calm summary', () => {
    const { container } = renderRadar();
    const current = row(container, '2026-09-28');
    expect(current).toHaveAttribute('aria-current', 'date');
    expect(within(current).getByText('This week')).toBeInTheDocument();

    expect(container.querySelector('[data-week="2026-09-21"]')).toBeNull();
    const toggle = screen.getByRole('button', { name: 'Show 1 earlier week' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(row(container, '2026-09-21')).toHaveAttribute('data-timing', 'past');

    expect(screen.getByRole('heading', { name: '1 week looks overloaded in the next 4 weeks' })).toBeInTheDocument();
    // With a heavy week ahead, the one primary action is "See fixes"; it opens that week's fixes.
    fireEvent.click(screen.getByRole('button', { name: 'See fixes' }));
    expect(screen.getByRole('button', { name: /Hide fixes/ })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('link', { name: 'Something came up' })).toHaveAttribute('href', '/week?add=1');
  });

  it("opens the asked week's fixes, as linked from Home", () => {
    const { container } = renderRadar(makeInput(), { path: '/radar?week=2026-10-12' });
    expect(within(row(container, '2026-10-12')).getByRole('button', { name: /Hide fixes/ })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(MOVE_FIX.text)).toBeInTheDocument();
  });

  it('says nothing is overloaded when no week ahead is red', () => {
    engine.computeWeeklyLoad.mockReturnValue(WEEKS.map((w) => ({ ...w, status: 'green' as const })));
    renderRadar();
    expect(screen.getByRole('heading', { name: 'Nothing overloaded ahead' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /See fixes/ })).not.toBeInTheDocument();
    expect(engine.suggestFixes).not.toHaveBeenCalled();
  });

  it('shows the est. badge with an accessible explanation, and same-day flags (bolt icon) with the date', () => {
    const { container } = renderRadar();
    const amber = row(container, '2026-10-05');
    expect(within(amber).getByText('est.')).toBeInTheDocument();
    expect(amber).toHaveTextContent('est. (estimated from your usual shifts until the real roster is in)');
    expect(within(row(container, '2026-10-12')).queryByText('est.')).not.toBeInTheDocument();

    const flag = amber.querySelector('[data-flag="same-day"]')!;
    expect(flag.querySelector('svg')).not.toBeNull();
    expect(flag).toHaveTextContent('Same-day deadlines: 2 things due Thu, Oct 8');
    expect(amber).toHaveTextContent('2 things due Thu, Oct 8');
  });

  it('lists topItems under red weeks only', () => {
    const { container } = renderRadar();
    const red = row(container, '2026-10-12');
    // Course items wear their course colour, and always name the course too.
    expect(within(red).getByText('FNCE 341 Midterm')).toHaveClass('bg-course-sky');
    expect(within(red).getByText('3 applications')).toBeInTheDocument();
    expect(screen.queryByText('Hidden amber item')).not.toBeInTheDocument();
    expect(screen.queryByText('Hidden green item')).not.toBeInTheDocument();
  });

  it('expands fixes, applies one as pinned prep in the earlier week, and undoes it exactly', () => {
    const { container } = renderRadar();
    const red = row(container, '2026-10-12');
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
    const red = row(container, '2026-10-12');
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
    const { container, unmount } = renderRadar(makeInput({ shiftPatterns }));
    expect(within(row(container, '2026-10-12')).getByRole('link', { name: /Message your manager/ })).toHaveAttribute(
      'href',
      '/message?week=2026-10-12',
    );
    expect(within(row(container, '2026-10-05')).queryByRole('link', { name: /Message your manager/ })).not.toBeInTheDocument();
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
    expect(screen.getByText('Week 6 · Oct 12 – 18')).toBeInTheDocument();
  });

  it('shows a loading state while the plan loads', () => {
    renderRadar(makeInput(), { overrides: { stateLoading: true } });
    expect(screen.getByRole('status')).toHaveTextContent('Loading your forecast…');
  });
});
