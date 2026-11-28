import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../lib/supabase', () => ({ supabase: null }));
vi.mock('../../../lib/engine', () => ({
  engineReady: () => Promise.resolve(),
  reportPreviewUse: vi.fn(),
  isNotImplemented: (err: unknown) => err instanceof Error && err.message.startsWith('not implemented'),
  buildPlanSchedule: vi.fn(),
  rebalance: vi.fn(),
  updatePace: vi.fn(),
}));

import { buildPlanSchedule, updatePace } from '../../../lib/engine';
import { Review } from '../../../pages/Review';
import type { PlanBlock, PlannerInput, ScheduleResult, WeeklyReview } from '../../../types';
import { app, renderWithPlan, testInput } from '../../week/__tests__/weekFixture';
import { buildReview, defaultReviewWeek, lockedForPace, paceWords, parseHours, prefillAnswers, taskGroups } from '../reviewModel';

const mockPace = vi.mocked(updatePace);
const mockBuild = vi.mocked(buildPlanSchedule);

function block(id: string, start: string, hours: number, extra: Partial<PlanBlock> = {}): PlanBlock {
  const end = new Date(Date.parse(start) + hours * 3_600_000).toISOString().replace('.000Z', 'Z');
  return { id, taskId: id.split('#')[0], title: id, kind: 'study', start, end, pinned: false, done: false, ...extra };
}

// "Today" is Sun Oct 25, noon in Calgary (week 7 = Oct 19).
const PAST = block('prep:mid#1', '2026-10-20T15:00:00Z', 2, { title: 'FNCE midterm prep' });
const PAST_APP = block('app:rbc#1', '2026-10-22T15:00:00Z', 1, { title: 'RBC application', kind: 'application' });
const FUTURE_MID = block('prep:mid#2', '2026-10-27T15:00:00Z', 2, { title: 'FNCE midterm prep' });
const FUTURE_PINNED = block('prep:mid#3', '2026-10-28T15:00:00Z', 1, { title: 'FNCE midterm prep', pinned: true });
const FUTURE_APP = block('app:rbc#2', '2026-10-27T18:00:00Z', 1, { title: 'RBC application', kind: 'application' });
const LAST_WEEK = block('prep:old#1', '2026-10-13T15:00:00Z', 1, { title: 'Old work' });

function input(): PlannerInput {
  const i = testInput();
  i.courses[0].deliverables = [
    { id: 'mid', courseId: 'c1', title: 'Midterm', type: 'midterm', due: '2026-10-30T18:00:00Z', weightPct: 30, status: 'scheduled' },
  ];
  return i;
}
const plan = (): ScheduleResult => ({
  blocks: structuredClone([LAST_WEEK, PAST, PAST_APP, FUTURE_MID, FUTURE_APP, FUTURE_PINNED]),
  unplaced: [],
  options: [],
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-25T18:00:00Z'));
  mockPace.mockImplementation((i: PlannerInput, review: WeeklyReview) => ({
    ...i,
    pace: { ...i.pace, midterm: 1.15 },
    weeklyReviews: [...i.weeklyReviews, review],
  }));
  mockBuild.mockImplementation((_i, opts) => ({
    blocks: [...(opts.locked ?? []), { ...FUTURE_MID, start: '2026-10-29T15:00:00Z', end: '2026-10-29T17:00:00Z' }],
    unplaced: [],
    options: [],
  }));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

const answer = (name: RegExp, label: string) =>
  fireEvent.click(within(screen.getByRole('group', { name })).getByRole('radio', { name: label }));

const card = (name: RegExp) => fireEvent.click(screen.getByRole('tab', { name }));

async function saveReview() {
  expect(await screen.findByLabelText('Week to review')).toHaveValue('2026-10-19');
  answer(/FNCE midterm prep/, 'Done');
  fireEvent.change(screen.getByLabelText('Hours it took: FNCE midterm prep'), { target: { value: '3' } });
  card(/Applications/);
  answer(/RBC application/, 'Skipped');
  fireEvent.click(screen.getByRole('button', { name: 'Save review' }));
}

describe('Weekly review', () => {
  it('saves the checklist + hours, explains the new estimates, and replans only what changed', async () => {
    renderWithPlan(<Review />, input(), plan());
    await screen.findByLabelText('Week to review');
    card(/Applications/);
    expect(screen.getByLabelText('Hours it took: RBC application')).toBeDisabled();
    card(/FNCE 341/);
    expect(screen.getByLabelText('Hours it took: FNCE midterm prep')).toHaveValue(2); // planned hours, prefilled
    await saveReview();

    expect(mockPace.mock.calls[0][1]).toEqual({
      weekStart: '2026-10-19',
      results: { 'prep:mid#1': 'done', 'app:rbc#1': 'skipped' },
      actualHours: { 'prep:mid': 3 }, // a task that was only skipped says nothing about pace
    });
    expect(screen.getByRole('heading', { name: "Next week's estimates adjusted" })).toHaveFocus();
    expect(screen.getByRole('list', { name: 'Estimates that changed' })).toHaveTextContent('Midterms: the standard time → 15% more than standard');
    expect(screen.getByRole('list', { name: 'What changed' })).toHaveTextContent('Moved: FNCE midterm prep · Tue 9 am → Thu 9 am');

    const locked = mockBuild.mock.calls[0][1].locked!.map((b) => b.id);
    expect(locked).toEqual(['prep:old#1', 'prep:mid#1', 'app:rbc#1', 'app:rbc#2', 'prep:mid#3']);
    const state = app.current!.state!;
    expect(state.input.pace.midterm).toBe(1.15);
    expect(state.schedule!.blocks.find((b) => b.id === PAST.id)?.done).toBe(true);
    expect(screen.getByRole('option', { name: 'Week 7 · Oct 19 – 25 (reviewed)' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save review' })).not.toBeInTheDocument();
  });

  it('undo restores the input and schedule exactly', async () => {
    renderWithPlan(<Review />, input(), plan());
    await saveReview();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(app.current!.state!.input).toEqual(input());
    expect(app.current!.state!.schedule).toEqual(plan());
    expect(screen.getByText(/Review undone/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save review' })).toBeInTheDocument();
  });

  it('keeps the plan when the rebuild fails, and everything when learning fails', async () => {
    mockBuild.mockImplementation(() => {
      throw new Error('not implemented: buildSchedule');
    });
    renderWithPlan(<Review />, input(), plan());
    await saveReview();
    expect(screen.getByText(/your plan couldn't be rebuilt just now/)).toBeInTheDocument();
    expect(app.current!.state!.schedule!.blocks).toHaveLength(6);
    cleanup();

    mockPace.mockImplementation(() => {
      throw new Error('not implemented: updatePace');
    });
    renderWithPlan(<Review />, input(), plan());
    await saveReview();
    expect(screen.getByRole('alert')).toHaveTextContent("Your review wasn't saved");
    expect(app.current!.state!.input).toEqual(input());
    card(/FNCE 341/);
    expect(within(screen.getByRole('group', { name: /FNCE midterm prep/ })).getByRole('radio', { name: 'Done' })).toBeChecked();
  });

  it('a past week can be picked, and hours and answers are validated', async () => {
    renderWithPlan(<Review />, input(), plan());
    fireEvent.change(await screen.findByLabelText('Week to review'), { target: { value: '2026-10-12' } });
    expect(screen.getByRole('heading', { name: 'Old work' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save review' }));
    expect(screen.getByText('Answer at least one block.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Mark the rest done' }));
    fireEvent.change(screen.getByLabelText('Hours it took: Old work'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save review' }));
    expect(screen.getByText('Enter hours between 0 and 100.')).toBeInTheDocument();
    expect(mockPace).not.toHaveBeenCalled();
  });

  it('shows one course at a time, keeps answers, and fills only the blanks', async () => {
    renderWithPlan(<Review />, input(), plan());
    await screen.findByLabelText('Week to review');
    expect(screen.getByRole('tab', { name: /FNCE 341 0\/1 answered/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByRole('group', { name: /RBC application/ })).not.toBeInTheDocument();
    answer(/FNCE midterm prep/, 'Partial');
    card(/Applications/);
    fireEvent.click(screen.getByRole('button', { name: 'All done in Applications' }));
    expect(screen.getByRole('tab', { name: /Applications 1\/1 answered/ })).toBeInTheDocument();
    card(/FNCE 341/);
    expect(within(screen.getByRole('group', { name: /FNCE midterm prep/ })).getByRole('radio', { name: 'Partial' })).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Mark the rest done' }));
    expect(within(screen.getByRole('group', { name: /FNCE midterm prep/ })).getByRole('radio', { name: 'Partial' })).toBeChecked();
    expect(mockPace).not.toHaveBeenCalled();
  });

  it('jumps to the course whose hours need fixing, and shows a saved course read-only', async () => {
    renderWithPlan(<Review />, input(), plan());
    await screen.findByLabelText('Week to review');
    answer(/FNCE midterm prep/, 'Done');
    fireEvent.change(screen.getByLabelText('Hours it took: FNCE midterm prep'), { target: { value: '' } });
    card(/Applications/);
    fireEvent.click(screen.getByRole('button', { name: 'Save review' }));
    expect(screen.getByRole('tab', { name: /FNCE 341/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('alert')).toHaveTextContent('Enter hours between 0 and 100.');
    fireEvent.change(screen.getByLabelText('Hours it took: FNCE midterm prep'), { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save review' }));
    card(/FNCE 341/);
    expect(screen.getByText(/Took 4 h, planned 2 h/)).toBeInTheDocument();
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  });

  it('has empty and no-plan states', async () => {
    renderWithPlan(<Review />, input(), { blocks: [FUTURE_MID], unplaced: [], options: [] });
    expect(await screen.findByText('Nothing to review yet')).toBeInTheDocument();
    cleanup();
    renderWithPlan(<Review />, null, null);
    expect(await screen.findByText('No plan yet')).toBeInTheDocument();
  });
});

describe('review helpers', () => {
  it('counts only done and partial blocks as hours worked unless the student typed a number', () => {
    const blocks = [PAST, { ...PAST, id: 'prep:mid#4' }, { ...PAST, id: 'prep:mid#5' }];
    const answers = { 'prep:mid#1': 'done', 'prep:mid#4': 'skipped' } as const;
    expect(buildReview('2026-10-19', taskGroups(blocks), answers, {}).actualHours).toEqual({ 'prep:mid': 2 });
    expect(buildReview('2026-10-19', taskGroups(blocks), answers, { 'prep:mid': '3' }).actualHours).toEqual({ 'prep:mid': 3 });
  });

  it('puts pace in words', () => {
    expect(paceWords(1)).toBe('the standard time');
    expect(paceWords(1.2)).toBe('20% more than standard');
    expect(paceWords(0.85)).toBe('15% less than standard');
  });

  it('opens on this week on Sundays and the last finished week otherwise', () => {
    const weeks = ['2026-10-19', '2026-10-12'];
    expect(defaultReviewWeek(weeks, '2026-10-25')).toBe('2026-10-19');
    expect(defaultReviewWeek(weeks, '2026-10-21')).toBe('2026-10-12');
    expect(defaultReviewWeek(['2026-10-19'], '2026-10-21')).toBe('2026-10-19');
    expect(defaultReviewWeek([], '2026-10-21')).toBeNull();
  });

  it('prefers a week that still needs a review over one already reviewed', () => {
    const reviewed = (w: string) => w === '2026-10-12';
    // The only finished week is reviewed (the demo case): open this week instead.
    expect(defaultReviewWeek(['2026-10-19', '2026-10-12'], '2026-10-21', reviewed)).toBe('2026-10-19');
    // An unreviewed finished week still comes before this week.
    expect(defaultReviewWeek(['2026-10-19', '2026-10-12', '2026-10-05'], '2026-10-21', reviewed)).toBe('2026-10-05');
    // Everything reviewed: fall back to the latest finished week, as before.
    expect(defaultReviewWeek(['2026-10-19', '2026-10-12'], '2026-10-21', () => true)).toBe('2026-10-12');
  });

  it('prefills from check-ins and done blocks, and reads hours safely', () => {
    const i = { ...input(), checkins: [{ date: '2026-10-20', results: { 'prep:mid#1': 'partly' as const } }] };
    expect(prefillAnswers(i, [PAST, { ...PAST_APP, done: true }, FUTURE_MID])).toEqual({ 'prep:mid#1': 'partial', 'app:rbc#1': 'done' });
    // A check-in from another day says nothing about a block that was moved here.
    const moved = { ...i, checkins: [{ date: '2026-10-19', results: { 'prep:mid#1': 'not_done' as const } }] };
    expect(prefillAnswers(moved, [PAST])).toEqual({});
    expect(parseHours('2,5')).toBe(2.5);
    expect(parseHours('-1')).toBeNull();
    expect(parseHours('')).toBeNull();
  });

  it('locks everything past, done, pinned or unaffected', () => {
    const now = '2026-10-25T18:00:00Z';
    const free = lockedForPace(input(), plan(), [{ key: 'application', from: 1, to: 1.2 }], now).map((b) => b.id);
    expect(free).not.toContain('app:rbc#2');
    expect(free).toContain('prep:mid#2');
  });
});
