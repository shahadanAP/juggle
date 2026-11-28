import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../lib/supabase', () => ({ supabase: null }));
vi.mock('../../../lib/engine', () => ({
  engineReady: () => Promise.resolve(),
  reportPreviewUse: vi.fn(),
  isNotImplemented: (err: unknown) => err instanceof Error && err.message.startsWith('not implemented'),
  isUsingMocks: () => false,
  subscribeMockUsage: () => () => {},
  buildPlanSchedule: vi.fn(),
  rebalance: vi.fn(),
  computeWeeklyLoad: vi.fn(() => []),
  suggestFixes: vi.fn(() => []),
  workCapMessages: vi.fn(() => []),
}));
vi.mock('../../../lib/api', () => ({ explainStream: vi.fn(() => new Promise(() => {})) }));

import { rebalance } from '../../../lib/engine';
import { Home } from '../../../pages/Home';
import { Week } from '../../../pages/Week';
import type { ChangeEvent, PlanBlock, PlannerInput, ScheduleResult } from '../../../types';
import { app, renderWithPlan, testInput } from '../../week/__tests__/weekFixture';
import * as weekModel from '../../week/weekModel';
import { TodayCard } from '../TodayCard';
import { Progress } from '../../../pages/Progress';

const mockRebalance = vi.mocked(rebalance);

function block(id: string, start: string, end: string, extra: Partial<PlanBlock> = {}): PlanBlock {
  return { id, taskId: id.split('#')[0], title: id, kind: 'study', start, end, pinned: false, done: false, ...extra };
}

// Tue Oct 20, 2026 (UTC-6).
const A = block('prep:a#1', '2026-10-20T15:00:00Z', '2026-10-20T16:00:00Z', { title: 'ACCT quiz prep' }); // 9 am
const B = block('prep:b#1', '2026-10-20T19:00:00Z', '2026-10-20T21:00:00Z', { title: 'FNCE midterm prep' }); // 1 pm
const plan = (): ScheduleResult => ({ blocks: [structuredClone(A), structuredClone(B)], unplaced: [], options: [] });

/** A check-in rebalance: B's 2 h become a carry block on Thursday. */
function carryToThursday() {
  mockRebalance.mockImplementation((input: PlannerInput, current: ScheduleResult, change: ChangeEvent) => {
    const next = structuredClone(input);
    if (change.type === 'checkin') next.checkins.push(change.checkin);
    const results = change.type === 'checkin' ? change.checkin.results : {};
    const carry = block('carry:prep:b#1#1', '2026-10-22T15:00:00Z', '2026-10-22T17:00:00Z', { taskId: 'carry:prep:b#1', title: 'FNCE midterm prep' });
    const blocks = current.blocks.map((b) => (results[b.id] === 'done' ? { ...b, done: true } : b));
    const added = results['prep:b#1'] === 'not_done' ? [carry] : [];
    return {
      input: next,
      result: { schedule: { blocks: [...blocks, ...added], unplaced: [], options: [] }, diff: { moved: [], added, removed: [], protectedTouched: false } },
    };
  });
}

const group = (name: RegExp) => screen.getByRole('group', { name });
const answer = (name: RegExp, label: string) => fireEvent.click(within(group(name)).getByRole('button', { name: label }));
const back = () => fireEvent.click(screen.getByRole('button', { name: 'Back' }));
const chosen = (name: RegExp, label: string) => expect(within(group(name)).getByRole('button', { name: label })).toHaveAttribute('aria-pressed', 'true');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-20T23:30:00Z')); // 5:30 pm
  carryToThursday();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  mockRebalance.mockReset();
});

describe('Today card', () => {
  it("shows what's next and what's due, and no check-in before a block is ending", async () => {
    vi.setSystemTime(new Date('2026-10-20T14:00:00Z')); // 8 am
    const input = testInput();
    input.courses[0].deliverables = [
      { id: 'd1', courseId: 'c1', title: 'Midterm', type: 'midterm', due: '2026-10-22T00:00:00Z', weightPct: 30, status: 'scheduled' },
    ];
    renderWithPlan(<TodayCard />, input, plan());
    expect(await screen.findByRole('heading', { name: 'Today, Tue, Oct 20' })).toBeInTheDocument();
    // The next block is named in the plain date row at the top; the day's timeline lives on Today only.
    expect(screen.getByText(/^· Next: ACCT quiz prep in 1 h$/)).toBeInTheDocument();
    expect(screen.queryByRole('listbox', { name: 'Your day' })).not.toBeInTheDocument();
    // Home is a summary: nothing is due today, so the next deadline is named, and counted on its day.
    const due = screen.getByRole('region', { name: 'Nothing due today' });
    expect(due).toHaveTextContent('FNCE 341 · Midterm');
    expect(due).toHaveTextContent('Tomorrow');
    // The list below starts after the deadline the summary already names.
    const after = screen.getByRole('region', { name: 'After that' });
    expect(after).toHaveTextContent('Nothing else due in the next two weeks.');
    expect(after).not.toHaveTextContent('Midterm');
    // Same rule as Today: nothing to check in until a block is within 10 minutes of ending.
    expect(screen.queryByRole('button', { name: 'Check in' })).not.toBeInTheDocument();
  });

  it('says there is nothing to check in on a day without blocks', async () => {
    renderWithPlan(<TodayCard />, testInput(), { blocks: [], unplaced: [], options: [] });
    await screen.findByRole('heading', { name: 'Today, Tue, Oct 20' });
    expect(screen.queryByRole('button', { name: 'Check in' })).not.toBeInTheDocument();
  });

  it('checks in, shows "2 h carried to Thu", and accepts without asking again', async () => {
    renderWithPlan(<TodayCard />, testInput(), plan());
    fireEvent.click(await screen.findByRole('button', { name: 'Check in' }));
    // One block at a time; both are over, so neither can be left for later.
    expect(screen.queryByRole('group', { name: /FNCE midterm prep/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Not yet' })).not.toBeInTheDocument();
    answer(/ACCT quiz prep/, 'Done');
    expect(screen.getByRole('heading', { name: 'FNCE midterm prep' })).toHaveFocus();
    expect(mockRebalance).not.toHaveBeenCalled();

    answer(/FNCE midterm prep/, 'Not done');
    fireEvent.click(screen.getByRole('button', { name: 'Save check-in' }));
    expect(mockRebalance.mock.calls[0][2]).toEqual({
      type: 'checkin',
      checkin: { date: '2026-10-20', results: { 'prep:a#1': 'done', 'prep:b#1': 'not_done' } },
    });
    expect(screen.getByText('2 h carried to Thu.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Checked in: 1 done · 1 not done' })).toHaveFocus();

    fireEvent.click(screen.getByRole('button', { name: 'Accept' }));
    expect(screen.getByText('Checked in today')).toBeInTheDocument();
    expect(screen.getByText('2 h carried to Thu.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Check in/ })).not.toBeInTheDocument();
    expect(app.current?.state?.lastRebalance).toBeNull();
    expect(app.current?.state?.input.checkins).toHaveLength(1);
  });

  it('undoes a check-in exactly, and can reopen the answers', async () => {
    const before = plan();
    renderWithPlan(<TodayCard />, testInput(), before);
    fireEvent.click(await screen.findByRole('button', { name: 'Check in' }));
    fireEvent.click(screen.getByRole('button', { name: 'Mark all done' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save check-in' }));
    expect(screen.getByText('All checked off. Nothing to carry over.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Change answers' }));
    chosen(/ACCT quiz prep/, 'Done');
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    chosen(/FNCE midterm prep/, 'Done');
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(app.current?.state?.input.checkins).toEqual([]);

    fireEvent.click(screen.getByRole('button', { name: 'Save check-in' }));
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(app.current?.state?.schedule).toEqual(before);
    expect(app.current?.state?.input).toEqual(testInput());
    expect(screen.getByText(/Check-in undone/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Check in' })).toBeInTheDocument();
  });

  it('lets blocks still ahead wait, then offers the rest', async () => {
    vi.setSystemTime(new Date('2026-10-20T17:00:00Z')); // 11 am: only the first block is over
    renderWithPlan(<TodayCard />, testInput(), plan());
    fireEvent.click(await screen.findByRole('button', { name: 'Check in' }));
    answer(/ACCT quiz prep/, 'Done');
    fireEvent.click(screen.getByRole('button', { name: 'Not yet' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save check-in' }));
    fireEvent.click(screen.getByRole('button', { name: 'Accept' }));
    // The 1–3 pm block can't be checked in yet; at 2:55 pm it can.
    expect(screen.queryByRole('button', { name: 'Check in the rest' })).not.toBeInTheDocument();
    act(() => {
      vi.setSystemTime(new Date('2026-10-20T20:55:00Z'));
      document.dispatchEvent(new Event('visibilitychange'));
    });
    fireEvent.click(screen.getByRole('button', { name: 'Check in the rest' }));
    expect(screen.queryByRole('group', { name: /ACCT quiz prep/ })).not.toBeInTheDocument();
    answer(/FNCE midterm prep/, 'Not done');
    fireEvent.click(screen.getByRole('button', { name: 'Save check-in' }));
    // Planned from after the called-off block (3 pm), not from now.
    expect(mockRebalance.mock.calls[1][3]).toBe('2026-10-20T21:00:00Z');
  });

  it('keeps the answers and the plan when replanning fails', async () => {
    mockRebalance.mockImplementation(() => {
      throw new Error('not implemented: rebalance');
    });
    renderWithPlan(<TodayCard />, testInput(), plan());
    fireEvent.click(await screen.findByRole('button', { name: 'Check in' }));
    fireEvent.click(screen.getByRole('button', { name: 'Mark all done' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save check-in' }));
    expect(screen.getByRole('alert')).toHaveTextContent("Your check-in wasn't saved");
    back();
    chosen(/FNCE midterm prep/, 'Done');
    expect(app.current?.state?.input.checkins).toEqual([]);
  });

  it('gives one calm, dismissible reminder after 2 missed check-ins, and none for a new plan', async () => {
    const input = { ...testInput(), checkins: [{ date: '2026-10-14', results: {} }] };
    const missed = {
      ...plan(),
      blocks: [block('m#1', '2026-10-15T18:00:00Z', '2026-10-15T19:00:00Z'), block('m#2', '2026-10-19T18:00:00Z', '2026-10-19T19:00:00Z'), ...plan().blocks],
    };
    renderWithPlan(<TodayCard />, input, missed);
    expect(await screen.findByText(/No check-ins for a couple of days, and that.s fine/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByText(/No check-ins for a couple of days/)).not.toBeInTheDocument();
    cleanup();
    renderWithPlan(<TodayCard />, input, missed); // still dismissed after coming back
    await screen.findByRole('heading', { name: 'Today, Tue, Oct 20' });
    expect(screen.queryByText(/No check-ins for a couple of days/)).not.toBeInTheDocument();
    cleanup();
    renderWithPlan(<TodayCard />, testInput(), missed); // never checked in, first visit today
    await screen.findByRole('heading', { name: 'Today, Tue, Oct 20' });
    expect(screen.queryByText(/No check-ins for a couple of days/)).not.toBeInTheDocument();
  });

  it('a pending check-in on This week has Accept and Undo but no Edit form', async () => {
    renderWithPlan(
      <>
        <TodayCard />
        <Week />
      </>,
      testInput(),
      plan(),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Check in' }));
    fireEvent.click(screen.getByRole('button', { name: 'Mark all done' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save check-in' }));
    const card = screen.getByRole('region', { name: 'Your plan changed' });
    expect(within(card).getByRole('button', { name: 'Undo' })).toBeInTheDocument();
    expect(within(card).queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
  });
});

describe('Home', () => {
  it('a Today failure still offers the radar', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(weekModel, 'itemsForWeek').mockImplementation(() => {
      throw new Error('broken');
    });
    renderWithPlan(<Home />, testInput(), plan());
    expect(await screen.findByText("Today didn't load")).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open the Crunch Radar' })).toHaveAttribute('href', '/radar');
  });

  it('shows what is due today as cards that open', async () => {
    const input = testInput();
    input.courses[0].deliverables = [
      { id: 'q', courseId: 'c1', title: 'Quiz', type: 'quiz', due: '2026-10-21T01:00:00Z', weightPct: 5, status: 'scheduled' },
    ];
    renderWithPlan(<Home />, input, plan());
    const due = await screen.findByRole('region', { name: '1 due today' });
    fireEvent.click(within(due).getByRole('button', { name: /^FNCE 341 Quiz, due 7 pm$/ }));
    expect(screen.getByRole('dialog', { name: 'Quiz' })).toBeInTheDocument();
  });

  it('makes a before-you-submit checklist from a pasted description, and keeps the ticks', async () => {
    const input = testInput();
    input.courses[0].deliverables = [
      { id: 'q', courseId: 'c1', title: 'Quiz', type: 'quiz', due: '2026-10-21T01:00:00Z', weightPct: 5, status: 'scheduled' },
    ];
    renderWithPlan(<Home />, input, plan());
    const due = await screen.findByRole('region', { name: '1 due today' });
    fireEvent.click(within(due).getByRole('button', { name: /^FNCE 341 Quiz/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Make a checklist' }));
    fireEvent.change(screen.getByLabelText(/Paste the assignment description/), { target: { value: 'You must include a title page.\nSubmit one PDF.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Make my checklist' }));
    expect(await screen.findByText('Include a title page'.replace('Include', 'You must include'))).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('0 of 5 checked');
    fireEvent.click(screen.getByRole('checkbox', { name: /Submit one PDF/ }));
    expect(screen.getByRole('status')).toHaveTextContent('1 of 5 checked');
  });

  it('keeps progress off Home, and does not scroll Today out of view', async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    renderWithPlan(<Home />, testInput(), plan());
    await screen.findByRole('heading', { name: 'Today, Tue, Oct 20' });
    await act(async () => {});
    expect(scroll).not.toHaveBeenCalled();
    expect(screen.queryByRole('region', { name: "How you're doing" })).not.toBeInTheDocument();
  });

  it('offers the weekly review on Progress, only on Sundays', async () => {
    renderWithPlan(<Progress />, testInput(), plan());
    await screen.findByRole('heading', { level: 1, name: "How you're getting on" });
    expect(screen.queryByRole('link', { name: 'Review this week' })).not.toBeInTheDocument();
    cleanup();
    vi.setSystemTime(new Date('2026-10-25T18:00:00Z'));
    renderWithPlan(<Progress />, testInput(), plan());
    await waitFor(() => expect(screen.getByRole('link', { name: 'Review this week' })).toHaveAttribute('href', '/review'));
  });

  it('asks once about an application still Researching after its deadline, then never again once answered', async () => {
    const input = testInput();
    input.applications = [{ id: 'a1', company: 'Acme', role: 'Analyst', deadline: '2026-10-18T18:00:00Z', hours: 2.5, stage: 'researching' }];
    renderWithPlan(<TodayCard />, input, plan());
    // One quiet line until the student chooses to answer.
    expect(await screen.findByText('An application deadline passed. Did you send it?')).toBeInTheDocument();
    expect(screen.queryByText('Did you send this application?')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Answer' }));
    expect(screen.getByText('Did you send this application?')).toBeInTheDocument();
    expect(screen.getByText(/Acme/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Yes, I sent it' }));
    await waitFor(() => expect(screen.queryByText('Did you send this application?')).not.toBeInTheDocument());
    expect(app.current?.state?.input.applications[0]).toMatchObject({ stage: 'applied' });
  });

  it('never asks about a same-day application deadline, or one already answered', async () => {
    const input = testInput();
    input.applications = [{ id: 'a1', company: 'Acme', role: 'Analyst', deadline: '2026-10-20T18:00:00Z', hours: 2.5, stage: 'researching' }];
    renderWithPlan(<TodayCard />, input, plan());
    await screen.findByRole('heading', { name: 'Today, Tue, Oct 20' });
    expect(screen.queryByText(/deadline passed/)).not.toBeInTheDocument();
  });
});

describe('Home: coming up', () => {
  it('lists the deadlines after the next one, and says what an exam needs', async () => {
    vi.setSystemTime(new Date('2026-10-20T14:00:00Z'));
    const input = testInput();
    input.courses[0].targetBand = 'B';
    input.courses[0].deliverables = [
      { id: 'q1', courseId: 'c1', title: 'Quiz 1', type: 'quiz', due: '2026-10-01T00:00:00Z', weightPct: 20, status: 'scheduled' },
      { id: 'a1', courseId: 'c1', title: 'Case 2', type: 'case_report', due: '2026-10-22T00:00:00Z', weightPct: 30, status: 'scheduled' },
      { id: 'm1', courseId: 'c1', title: 'Midterm', type: 'midterm', due: '2026-10-28T00:00:00Z', weightPct: 50, status: 'scheduled' },
    ];
    input.grades = [{ deliverableId: 'q1', scorePct: 80 }];
    renderWithPlan(<TodayCard />, input, plan());
    const after = await screen.findByRole('region', { name: 'After that' });
    expect(screen.getByRole('region', { name: 'Nothing due today' })).toHaveTextContent('Case 2');
    expect(after).not.toHaveTextContent('Case 2');
    // 16 of 20 in; B (75) needs (75 − 16) / 80 = 73.75 → 73.8% on average across what's left.
    expect(within(after).getByRole('button', { name: /FNCE 341 · Midterm/ })).toHaveTextContent('Need 73.8% on average for a B');
  });
});
