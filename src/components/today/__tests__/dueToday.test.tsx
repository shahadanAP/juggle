import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlanBlock, ScheduleResult } from '../../../types';
import { renderWithPlan, testInput, testSchedule } from '../../week/__tests__/weekFixture';
import { useApp } from '../../../lib/appState';
import { DueToday } from '../DueToday';
import { dueBadge, timeLeft } from '../dueText';
import { ringOffset } from '../dayPlan';
import { TodaySkeleton } from '../TodaySkeleton';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-10-20T14:00:00Z')); // Tue 8 am in Denver
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function inputDue(...dues: string[]) {
  const input = testInput();
  input.courses[0].deliverables = dues.map((due, i) => ({
    id: `d${i}`, courseId: 'c1', title: `Quiz ${i}`, type: 'quiz', due, weightPct: 5, status: 'scheduled',
  }));
  return input;
}

/** Tue 10–11 am: prep for Quiz 0 (the Cafe shift is 5–9 pm the same day). */
const PREP: PlanBlock = { id: 'prep:d0#1', taskId: 'prep:d0', title: 'FNCE 341 Quiz 0 prep', kind: 'study', start: '2026-10-20T16:00:00Z', end: '2026-10-20T17:00:00Z', pinned: false, done: false };
const withPrep = (): ScheduleResult => ({ blocks: [structuredClone(PREP)], unplaced: [], options: [] });

/** Today as the page renders it: from the app's saved plan. */
function Screen() {
  const { state } = useApp();
  return state ? <DueToday state={state} /> : null;
}

describe('DueToday', () => {
  it("shows today's deadlines as tiles with the time left and the prep planned, and nothing from later days", async () => {
    const input = inputDue('2026-10-20T21:00:00Z', '2026-10-23T21:00:00Z');
    renderWithPlan(<Screen />, input, withPrep());
    expect(await screen.findByRole('heading', { name: '1 due today · 2 sessions left today' })).toBeInTheDocument();
    const tiles = screen.getByRole('list', { name: 'Due today' });
    for (const part of ['Quiz 0', 'FNCE 341', '3 pm', 'in 7 h', '0 / 1 h prep']) expect(tiles).toHaveTextContent(part);
    expect(within(tiles).getByRole('button', { name: /0 of 1 h prep done$/ })).toBeInTheDocument();
    expect(tiles).not.toHaveTextContent('Quiz 1');
    // Later deadlines live on Home and the Radar; Today is today only.
    expect(screen.queryByRole('region', { name: 'Coming up' })).not.toBeInTheDocument();
  });

  it('lays the day out as a ribbon and focuses what comes next', async () => {
    const input = inputDue('2026-10-23T21:00:00Z');
    renderWithPlan(<Screen />, input, withPrep());
    const day = await screen.findByRole('listbox', { name: 'Your day' });
    const options = within(day).getAllByRole('option');
    expect(options.map((o) => o.getAttribute('aria-label'))).toEqual(['FNCE 341 Quiz 0 prep, Study, 10 to 11 am', 'Cafe, Shift, 5 to 9 pm']);
    expect(options[0]).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Next · in 2 h')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Quiz 0 prep' })).toBeInTheDocument();
  });

  it('shows any part of the day when it is picked, by tap or arrow key', async () => {
    const input = inputDue();
    renderWithPlan(<Screen />, input, withPrep());
    const day = await screen.findByRole('listbox', { name: 'Your day' });
    const [prep, cafe] = within(day).getAllByRole('option');
    fireEvent.click(cafe);
    expect(cafe).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('heading', { level: 2, name: 'Cafe' })).toBeInTheDocument();
    expect(screen.getByText('Later · in 9 h')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Back to now' }));
    expect(prep).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('heading', { level: 2, name: /Quiz 0 prep/ })).toHaveFocus();
    fireEvent.click(cafe);
    fireEvent.keyDown(day, { key: 'ArrowLeft' });
    expect(prep).toHaveAttribute('aria-selected', 'true');
    expect(prep).toHaveFocus();
  });

  it('pins deadlines on the ribbon, and a pin opens the details', async () => {
    const input = inputDue('2026-10-20T21:00:00Z');
    renderWithPlan(<Screen />, input, null);
    fireEvent.click(await screen.findByRole('button', { name: 'Due 3 pm: FNCE 341 Quiz 0' }));
    expect(screen.getByRole('dialog', { name: 'Quiz 0' })).toHaveTextContent('5% of the course');
  });

  it('never counts a block that is over as done until it is checked in', async () => {
    vi.setSystemTime(new Date('2026-10-23T02:00:00Z')); // Thu 8 pm
    const input = inputDue();
    const schedule = testSchedule();
    renderWithPlan(<Screen />, input, schedule);
    expect(await screen.findByRole('heading', { name: "That's today's plan" })).toBeInTheDocument();
    expect(screen.getByText(/One block has no check-in yet/)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Study checked in as done: 0 of 1 hour' })).toBeInTheDocument();
  });

  it('checks in right here, and keeps the result with undo', async () => {
    vi.setSystemTime(new Date('2026-10-23T02:00:00Z')); // Thu 8 pm, the 2 pm block is over
    const input = inputDue();
    const schedule = testSchedule();
    renderWithPlan(<Screen />, input, schedule);
    fireEvent.click(await screen.findByRole('button', { name: 'Check in' }));
    const sheet = screen.getByRole('dialog', { name: 'Check in' });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Mark all done' }));
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save check-in' }));
    expect(await screen.findByRole('heading', { name: /Checked in: 1 done/ })).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Check in' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByText('Check-in undone. Your plan is back to how it was.')).toBeInTheDocument();
  });

  it('offers no check-in while a block still has a while to go', async () => {
    vi.setSystemTime(new Date('2026-10-22T20:10:00Z')); // Thu 2:10 pm, 50 min left of the 2–3 pm block
    const input = inputDue();
    const schedule = testSchedule();
    renderWithPlan(<Screen />, input, schedule);
    expect(await screen.findByText('On now')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Check in' })).not.toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Study planned today: 1 hour' })).toBeInTheDocument();
  });

  it('draws an exam as a block on the ribbon, with its pin on top', async () => {
    const input = inputDue('2026-10-20T21:00:00Z');
    input.courses[0].deliverables[0] = { ...input.courses[0].deliverables[0], type: 'midterm', title: 'Midterm' };
    renderWithPlan(<Screen />, input, null);
    const day = await screen.findByRole('listbox', { name: 'Your day' });
    expect(within(day).getByRole('option', { name: 'FNCE 341 Midterm, Exam, 3 to 5 pm' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Due 3 pm: FNCE 341 Midterm' })).toBeInTheDocument();
  });

  it('keeps ended blocks on the ribbon in the shared past style, ready to check in', async () => {
    vi.setSystemTime(new Date('2026-10-23T02:00:00Z')); // Thu 8 pm
    const input = inputDue();
    const schedule = testSchedule();
    renderWithPlan(<Screen />, input, schedule);
    const day = await screen.findByRole('listbox', { name: 'Your day' });
    const prep = within(day).getByRole('option', { name: /midterm prep, Study, 2 to 3 pm/i });
    expect(prep).toHaveClass('opacity-60');
    expect(prep).not.toHaveAccessibleName(/done$/);
    expect(screen.getByRole('button', { name: 'Check in' })).toBeInTheDocument();
  });

  it('says so calmly when nothing is due today', async () => {
    const input = inputDue();
    renderWithPlan(<Screen />, input, null);
    expect(await screen.findByRole('heading', { name: 'Nothing due today · 1 session left today' })).toBeInTheDocument();
    expect(screen.getByText('Nothing is due today.')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Due today' })).not.toBeInTheDocument();
  });

  it('opens the details of a deadline from its tile', async () => {
    const input = inputDue('2026-10-20T21:00:00Z');
    renderWithPlan(<Screen />, input, null);
    fireEvent.click(await screen.findByRole('button', { name: /^FNCE 341 Quiz 0, due/ }));
    const dialog = screen.getByRole('dialog', { name: 'Quiz 0' });
    expect(dialog).toHaveTextContent('Nothing more is planned before it is due.');
    expect(within(dialog).getByRole('link', { name: 'Open course' })).toHaveAttribute('href', '/courses');
  });

  it('keeps more than three deadlines to one row until asked', async () => {
    const input = inputDue('2026-10-20T19:00:00Z', '2026-10-20T20:00:00Z', '2026-10-20T21:00:00Z', '2026-10-20T22:00:00Z');
    renderWithPlan(<Screen />, input, null);
    const tiles = await screen.findByRole('list', { name: 'Due today' });
    expect(within(tiles).getAllByRole('listitem')).toHaveLength(3);
    fireEvent.click(within(tiles).getByRole('button', { name: 'Show 2 more' }));
    expect(within(tiles).getAllByRole('listitem')).toHaveLength(4);
  });

  it('words the time left', () => {
    expect(timeLeft('2026-10-20T14:40:00Z', '2026-10-20T14:00:00Z')).toBe('in 40 min');
    expect(timeLeft('2026-10-20T22:59:00Z', '2026-10-20T14:00:00Z')).toBe('in 9 h');
    expect(timeLeft('2026-10-20T13:00:00Z', '2026-10-20T14:00:00Z')).toBe('Time has passed');
  });

  it('fills the progress ring in proportion, never past full or below empty', () => {
    expect(ringOffset(0.25, 100)).toBe(75);
    expect(ringOffset(0, 100)).toBe(100);
    expect(ringOffset(1.4, 100)).toBe(0);
    expect(ringOffset(-1, 100)).toBe(100);
  });

  it('holds the layout while the plan loads', () => {
    render(<TodaySkeleton />);
    expect(screen.getByRole('status', { name: 'Loading today…' })).toBeInTheDocument();
  });
});

// Pure badge rules, kept apart from the screen tests: a fixed "now", UTC times and the UTC zone, so the
// result never depends on the clock, fake timers or the machine's time-zone data.
describe('dueBadge', () => {
  const now = '2026-10-20T08:00:00Z';
  it('keeps solid red for deadlines under 3 hours away, and says Tonight for the end of the day', () => {
    expect(dueBadge('2026-10-20T10:00:00Z', now, 'UTC')).toEqual({ text: 'in 2 h', tone: 'soon' });
    expect(dueBadge('2026-10-20T15:00:00Z', now, 'UTC')).toEqual({ text: 'in 7 h', tone: 'today' });
    expect(dueBadge('2026-10-20T23:59:00Z', now, 'UTC')).toEqual({ text: 'Tonight', tone: 'today' });
    expect(dueBadge('2026-10-20T07:00:00Z', now, 'UTC').tone).toBe('passed');
  });

  it('says Writing now during an exam sitting and a calm Done after it', () => {
    expect(dueBadge('2026-10-20T07:00:00Z', now, 'UTC', true)).toEqual({ text: 'Writing now', tone: 'writing' });
    expect(dueBadge('2026-10-20T05:00:00Z', now, 'UTC', true)).toEqual({ text: 'Done', tone: 'passed' });
  });
});
