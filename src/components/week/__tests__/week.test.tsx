import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../lib/supabase', () => ({ supabase: null }));
vi.mock('../../../lib/engine', () => ({
  engineReady: () => Promise.resolve(),
  reportPreviewUse: vi.fn(),
  isNotImplemented: (err: unknown) => err instanceof Error && err.message.startsWith('not implemented'),
  buildPlanSchedule: vi.fn(),
  rebalance: vi.fn(),
}));
vi.mock('../../../lib/api', () => ({ explainStream: vi.fn() }));

import { explainStream } from '../../../lib/api';
import { buildPlanSchedule, rebalance } from '../../../lib/engine';
import type { ChangeEvent, ExplainResponse, PlannerInput, ScheduleResult } from '../../../types';
import { BLOCK_THU, app, movedResult, renderWeek, renderWithPlan, testInput, testSchedule } from './weekFixture';
import { Week } from '../../../pages/Week';

const mockRebalance = vi.mocked(rebalance);
const mockExplain = vi.mocked(explainStream);
const mockBuild = vi.mocked(buildPlanSchedule);

/** rebalance() stand-in: applies nothing to the input except a marker, returns the "moved" result. */
function rebalanceMovesThuPrep() {
  mockRebalance.mockImplementation((input: PlannerInput, _current: ScheduleResult, change: ChangeEvent) => {
    const next = structuredClone(input);
    if (change.type === 'add_event') next.oneOffEvents.push(change.event);
    if (change.type === 'remove_event') next.oneOffEvents = next.oneOffEvents.filter((e) => e.id !== change.eventId);
    return { input: next, result: movedResult() };
  });
}

async function openSheet() {
  fireEvent.click(await screen.findByRole('button', { name: 'Something came up' }));
  return screen.getByRole('dialog');
}

async function addInterview() {
  const dialog = await openSheet();
  fireEvent.click(within(dialog).getByRole('button', { name: /Add an event/ }));
  fireEvent.change(within(dialog).getByLabelText('What is it?'), { target: { value: 'RBC interview' } });
  fireEvent.change(within(dialog).getByLabelText('Date'), { target: { value: '2026-10-22' } });
  fireEvent.change(within(dialog).getByLabelText('Start'), { target: { value: '14:00' } });
  fireEvent.change(within(dialog).getByLabelText('End'), { target: { value: '15:00' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Replan my week' }));
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-20T16:00:00Z')); // Tue Oct 20, 10 am in Calgary (week 7)
  mockExplain.mockImplementation(() => new Promise<ExplainResponse>(() => {})); // never finishes unless a test says so
  rebalanceMovesThuPrep();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('This week', () => {
  it('shows blocks, classes, estimated shifts, protected time and events for the next seven days', async () => {
    renderWeek();
    expect(await screen.findByRole('heading', { level: 1, name: 'Oct 20 – 26' })).toBeInTheDocument();
    expect(screen.getByText('Next 7 days · Weeks 7–8')).toBeInTheDocument();
    // Yesterday is gone; next Monday has taken its place.
    expect(screen.queryByRole('region', { name: /^Mon, Oct 19/ })).not.toBeInTheDocument();

    const day = (name: RegExp) => screen.getByRole('region', { name });
    expect(within(day(/^Mon/)).getByText('FNCE 341')).toBeInTheDocument();
    expect(within(day(/^Mon/)).getByText('Class')).toBeInTheDocument();
    // Biweekly lab runs in odd weeks (week 7).
    expect(within(day(/^Wed/)).getByText('FNCE 341')).toBeInTheDocument();
    // No confirmed shifts this week → estimated from the usual week, dashed + "est."
    const tue = day(/^Tue/);
    expect(within(tue).getByText('Cafe')).toBeInTheDocument();
    expect(within(tue).getByText('est.')).toBeInTheDocument();
    expect(within(tue).getByText('5 – 9 pm')).toBeInTheDocument();
    expect(within(day(/^Sat/)).getByText('est.')).toBeInTheDocument();
    expect(within(day(/^Sun/)).getByText('Sunday family time').closest('p')!.querySelector('svg')).not.toBeNull(); // the lock icon
    const thu = day(/^Thu/);
    expect(within(thu).getByText('Midterm prep')).toBeInTheDocument();
    expect(within(thu).getByText('Study')).toBeInTheDocument();
    expect(within(thu).getByText('Dentist')).toBeInTheDocument();
    expect(within(day(/^Fri/)).getByText('Application')).toBeInTheDocument();
    expect(within(day(/^Tue/)).getByText('Today')).toBeInTheDocument();
    expect(screen.getByText('Shifts are estimates')).toBeInTheDocument();
  });

  it('navigates weeks: confirmed shifts are solid, biweekly classes skip even weeks, empty days say so', async () => {
    renderWeek();
    await screen.findByRole('heading', { level: 1, name: 'Oct 20 – 26' });
    fireEvent.click(screen.getByRole('button', { name: /Next week/ }));
    expect(screen.getByRole('heading', { level: 1, name: 'Oct 27 – Nov 2' })).toBeInTheDocument();
    const tue = screen.getByRole('region', { name: /^Tue/ });
    expect(within(tue).getByText('Cafe')).toBeInTheDocument();
    expect(within(tue).queryByText('est.')).not.toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: /^Wed/ })).getByText('Free')).toBeInTheDocument();
    expect(screen.queryByText('Shifts are estimates')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Today' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Oct 20 – 26' })).toBeInTheDocument();
  });

  it('moves on a day at midnight, without a reload', async () => {
    renderWeek();
    await screen.findByRole('heading', { level: 1, name: 'Oct 20 – 26' });
    vi.setSystemTime(new Date('2026-10-21T16:00:00Z'));
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(screen.getByRole('heading', { level: 1, name: 'Oct 21 – 27' })).toBeInTheDocument();
  });

  it('opens the week a link asks for, clamped to the semester, and keeps navigation in the URL', async () => {
    renderWithPlan(<Week />, testInput(), testSchedule(), '/week?week=2026-10-28'); // a Wednesday: its week
    expect(await screen.findByRole('heading', { level: 1, name: 'Oct 26 – Nov 1' })).toBeInTheDocument();
    // Going back stops at today on the way past; one more step shows the days gone by.
    fireEvent.click(screen.getByRole('button', { name: /Previous week/ }));
    expect(screen.getByRole('heading', { level: 1, name: 'Oct 20 – 26' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Previous week/ }));
    expect(screen.getByRole('heading', { level: 1, name: 'Oct 13 – 19' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Next week/ }));
    expect(screen.getByRole('heading', { level: 1, name: 'Oct 20 – 26' })).toBeInTheDocument();
    cleanup();
    // This week's own link starts today; `from` asks for a day gone by.
    renderWithPlan(<Week />, testInput(), testSchedule(), '/week?week=2026-10-19');
    expect(await screen.findByRole('heading', { level: 1, name: 'Oct 20 – 26' })).toBeInTheDocument();
    cleanup();
    renderWithPlan(<Week />, testInput(), testSchedule(), '/week?from=2026-10-19');
    expect(await screen.findByRole('heading', { level: 1, name: 'Oct 19 – 25' })).toBeInTheDocument();
    cleanup();
    renderWithPlan(<Week />, testInput(), testSchedule(), '/week?week=nonsense');
    expect(await screen.findByRole('heading', { level: 1, name: 'Oct 20 – 26' })).toBeInTheDocument(); // today
    cleanup();
    renderWithPlan(<Week />, testInput(), testSchedule(), '/week?week=2030-01-07');
    expect(await screen.findByRole('heading', { level: 1, name: /Dec/ })).toBeInTheDocument(); // the last week of term
  });

  it('stops at the semester bounds', async () => {
    vi.setSystemTime(new Date('2026-09-08T16:00:00Z'));
    renderWeek();
    await screen.findByRole('heading', { level: 1, name: 'Sep 8 – 14' });
    expect(screen.getByRole('button', { name: /Previous week/ })).toBeDisabled();
  });

  it('pins and unpins a plan block', async () => {
    renderWeek();
    fireEvent.click(await screen.findByRole('button', { name: /^Pin FNCE 341 midterm prep,/ }));
    expect(screen.getByText("Pinned — Juggle won't move this")).toBeInTheDocument();
    expect(app.current?.state?.schedule?.blocks.find((b) => b.id === BLOCK_THU.id)?.pinned).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: /^Unpin FNCE 341 midterm prep,/ }));
    expect(screen.queryByText("Pinned — Juggle won't move this")).not.toBeInTheDocument();
    expect(app.current?.state?.schedule?.blocks.find((b) => b.id === BLOCK_THU.id)?.pinned).toBe(false);
  });

  it('shows back-to-back blocks of one task as one run, each block still opens and pins', async () => {
    const schedule = testSchedule();
    // Thu 12:30 – 1:45 pm, 15 min before the 2 pm block (the Dentist at 3 pm stays its own box).
    const second = { ...BLOCK_THU, id: 'prep:fnce#2', start: '2026-10-22T18:30:00Z', end: '2026-10-22T19:45:00Z' };
    schedule.blocks.push(second);
    renderWeek(testInput(), schedule);
    const thu = await screen.findByRole('region', { name: /^Thu/ });
    expect(within(thu).getByText('Midterm prep')).toBeInTheDocument(); // the title once, for the run
    expect(within(thu).getByText('12:30 – 3 pm')).toBeInTheDocument(); // the run's whole span
    expect(thu).toHaveTextContent('2 h 15 min in 2 blocks'); // its total
    expect(within(thu).getByRole('button', { name: 'FNCE 341 midterm prep, 2 – 3 pm: details' })).toBeInTheDocument();
    const pins = within(thu).getAllByRole('button', { name: /^Pin FNCE 341 midterm prep,/ });
    expect(pins).toHaveLength(2);
    fireEvent.click(pins[1]);
    const blocks = app.current?.state?.schedule?.blocks ?? [];
    expect(blocks.find((b) => b.id === BLOCK_THU.id)?.pinned).toBe(true);
    expect(blocks.find((b) => b.id === 'prep:fnce#2')?.pinned).toBe(false);
  });

  it('draws a midterm as its sitting on the grid; tapping it opens the deadline', async () => {
    const input = testInput();
    const c = input.courses[0];
    c.deliverables = [{ id: 'mid', courseId: c.id, title: 'Midterm', type: 'midterm', due: '2026-10-23T18:00:00Z', weightPct: 30, status: 'scheduled' }];
    renderWeek(input, testSchedule());
    const fri = await screen.findByRole('region', { name: /^Fri/ });
    const sitting = within(fri).getByRole('button', { name: `${c.code} Midterm, 12 – 2 pm: details` });
    expect(within(fri).getByText('Exam')).toBeInTheDocument();
    expect(within(fri).queryByRole('button', { name: /^Pin .*Midterm/ })).not.toBeInTheDocument();
    fireEvent.click(sitting);
    expect(within(screen.getByRole('dialog')).getByRole('heading', { name: 'Midterm' })).toBeInTheDocument();
  });

  it('shows unplaced hours with ranked options', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    renderWeek();
    const card = (await screen.findByRole('heading', { name: /doesn't fit yet$/ })).closest('section')!;
    // The options come first; this week's items are folded away under them.
    expect(within(card).getByText(/^Show the 1 item/)).toBeInTheDocument();
    expect(within(card).getByText('ACCT 323 midterm prep')).toBeInTheDocument();
    expect(within(card).getByText('No free time before Thu, Oct 22, 6 pm')).toBeInTheDocument();
    const options = within(card).getAllByRole('listitem').filter((li) => li.textContent?.includes('Frees'));
    expect(options[0]).toHaveTextContent('Do one fewer application this week');
    expect(options[1]).toHaveTextContent('Ask your manager to swap your Sat Cafe shift');
    expect(options[1]).toHaveTextContent('Frees 7 h');
    // The number is said once, on the "Frees" line.
    expect(options[1]).not.toHaveTextContent(/\(frees/);
  });

  it('builds a schedule when the plan has none, and shows an error state if that fails', async () => {
    mockBuild.mockReturnValueOnce(testSchedule());
    renderWeek(testInput(), null);
    // On the grid, and again in the side panel's "Coming up" list.
    expect((await screen.findAllByText('Midterm prep')).length).toBeGreaterThan(0);
    expect(mockBuild).toHaveBeenCalledWith(expect.objectContaining({ semesterStart: '2026-09-07' }), { from: expect.any(String) });
    cleanup();

    mockBuild.mockImplementation(() => {
      throw new Error('not implemented: buildScheduleSimple');
    });
    renderWeek(testInput(), null);
    expect(await screen.findByText("Your week couldn't be planned")).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('without a plan, links to setup', async () => {
    renderWeek(null);
    expect(await screen.findByText('No plan yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Build my plan' })).toHaveAttribute('href', '/start');
  });
});

describe('Something came up', () => {
  it('Add an event builds an add_event change in UTC', async () => {
    renderWeek();
    await addInterview();
    expect(mockRebalance).toHaveBeenCalledTimes(1);
    const change = mockRebalance.mock.calls[0][2];
    expect(change).toEqual({
      type: 'add_event',
      event: { id: expect.stringMatching(/^event-/), title: 'RBC interview', start: '2026-10-22T20:00:00Z', end: '2026-10-22T21:00:00Z' },
    });
  });

  it('Tell Juggle opens the form filled in from a sentence, and applies it only when asked', async () => {
    renderWeek();
    fireEvent.change(await screen.findByLabelText('Tell Juggle what came up'), { target: { value: 'Dentist tomorrow at 3pm for an hour' } });
    fireEvent.click(screen.getByRole('button', { name: 'Review' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByDisplayValue('Dentist')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Start')).toHaveValue('15:00');
    expect(mockRebalance).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Replan my week' }));
    expect(mockRebalance.mock.calls[0][2]).toMatchObject({ type: 'add_event', event: { title: 'Dentist', start: '2026-10-21T21:00:00Z' } });
  });

  it('Tell Juggle says what it could not read', async () => {
    renderWeek();
    fireEvent.change(await screen.findByLabelText('Tell Juggle what came up'), { target: { value: 'dentist tomorrow' } });
    fireEvent.click(screen.getByRole('button', { name: 'Review' }));
    expect(screen.getByRole('alert')).toHaveTextContent('What time?');
    expect(mockRebalance).not.toHaveBeenCalled();
  });

  it('validates inline and keeps the panel open', async () => {
    renderWeek();
    const dialog = await openSheet();
    fireEvent.click(within(dialog).getByRole('button', { name: /Add an event/ }));
    fireEvent.change(within(dialog).getByLabelText('Start'), { target: { value: '15:00' } });
    fireEvent.change(within(dialog).getByLabelText('End'), { target: { value: '14:00' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Replan my week' }));
    expect(within(dialog).getByText(/Give the event a name/)).toBeInTheDocument();
    expect(within(dialog).getByText('End time must be after the start time.')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('End')).toHaveAttribute('aria-invalid', 'true');
    expect(mockRebalance).not.toHaveBeenCalled();
  });

  it('Remove an event builds remove_event', async () => {
    renderWeek();
    const dialog = await openSheet();
    fireEvent.click(within(dialog).getByRole('button', { name: /Remove an event/ }));
    fireEvent.click(within(dialog).getByRole('radio', { name: /Dentist/ }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Replan my week' }));
    expect(mockRebalance.mock.calls[0][2]).toEqual({ type: 'remove_event', eventId: 'e1' });
    // The card describes the removed event by name (from the plan before the change).
    expect(await screen.findByText('You removed Dentist.')).toBeInTheDocument();
  });

  it('Add a shift builds a confirmed add_shift, including a new job', async () => {
    renderWeek();
    let dialog = await openSheet();
    fireEvent.click(within(dialog).getByRole('button', { name: /Add a shift/ }));
    expect(within(dialog).getByLabelText('Job')).toHaveValue('Cafe');
    fireEvent.change(within(dialog).getByLabelText('Date'), { target: { value: '2026-10-23' } });
    fireEvent.change(within(dialog).getByLabelText('Start'), { target: { value: '17:00' } });
    fireEvent.change(within(dialog).getByLabelText('End'), { target: { value: '22:00' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Replan my week' }));
    expect(mockRebalance.mock.calls[0][2]).toEqual({
      type: 'add_shift',
      shift: {
        id: expect.stringMatching(/^shift-/),
        jobLabel: 'Cafe',
        offCampus: true,
        start: '2026-10-23T23:00:00Z',
        end: '2026-10-24T04:00:00Z',
        confirmed: true,
      },
    });

    // Undo, then a shift at a new on-campus job.
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    dialog = await openSheet();
    fireEvent.click(within(dialog).getByRole('button', { name: /Add a shift/ }));
    fireEvent.change(within(dialog).getByLabelText('Job'), { target: { value: '__new__' } });
    fireEvent.change(within(dialog).getByLabelText('Job name'), { target: { value: 'Library desk' } });
    fireEvent.click(within(dialog).getByRole('switch', { name: 'Off-campus job' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Replan my week' }));
    const shift = (mockRebalance.mock.calls[1][2] as Extract<ChangeEvent, { type: 'add_shift' }>).shift;
    expect(shift.jobLabel).toBe('Library desk');
    expect(shift.offCampus).toBe(false);
  });

  it("Confirm this week's roster prefills the estimates and builds confirm_week_shifts", async () => {
    renderWeek();
    const dialog = await openSheet();
    fireEvent.click(within(dialog).getByRole('button', { name: /Confirm this week/ }));
    const rows = within(dialog).getAllByRole('group', { name: /^Shift \d/ });
    expect(rows).toHaveLength(2);
    expect(within(dialog).getByRole('link', { name: 'Read it from a photo' })).toHaveAttribute('href', '/import/roster?week=2026-10-19');
    expect(within(rows[0]).getByLabelText('Day')).toHaveValue('2026-10-20');
    expect(within(rows[0]).getByLabelText('Start')).toHaveValue('17:00');
    expect(within(rows[1]).getByLabelText('Day')).toHaveValue('2026-10-24');

    // Saturday is actually 11–5, and the Tuesday shift is gone; add a Friday shift.
    fireEvent.change(within(rows[1]).getByLabelText('Start'), { target: { value: '11:00' } });
    fireEvent.click(within(rows[0]).getByRole('button', { name: 'Remove shift 1' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add a shift' }));
    const added = within(dialog).getAllByRole('group', { name: /^Shift \d/ })[1];
    fireEvent.change(within(added).getByLabelText('Day'), { target: { value: '2026-10-23' } });
    fireEvent.change(within(added).getByLabelText('Start'), { target: { value: '18:00' } });
    fireEvent.change(within(added).getByLabelText('End'), { target: { value: '22:00' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Replan my week' }));

    expect(mockRebalance.mock.calls[0][2]).toEqual({
      type: 'confirm_week_shifts',
      weekStart: '2026-10-19',
      shifts: [
        { id: 'roster-2026-10-24-1100', jobLabel: 'Cafe', offCampus: true, start: '2026-10-24T17:00:00Z', end: '2026-10-24T23:00:00Z', confirmed: true },
        { id: 'roster-2026-10-23-1800', jobLabel: 'Cafe', offCampus: true, start: '2026-10-24T00:00:00Z', end: '2026-10-24T04:00:00Z', confirmed: true },
      ],
    });
  });

  it('Escape closes the panel and focus returns to the button', async () => {
    renderWeek();
    const button = await screen.findByRole('button', { name: 'Something came up' });
    button.focus();
    fireEvent.click(button);
    const dialog = screen.getByRole('dialog');
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(button).toHaveFocus());
  });

  it('keeps the form values and shows an error state when rebalancing fails', async () => {
    mockRebalance.mockImplementation(() => {
      throw new Error('not implemented: rebalance');
    });
    renderWeek();
    await addInterview();
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('alert')).toHaveTextContent("Your plan didn't change");
    expect(within(dialog).getByLabelText('What is it?')).toHaveValue('RBC interview');
    expect(app.current?.state?.lastRebalance).toBeNull();
  });
});

describe('Rebalance card', () => {
  it('shows the diff instantly, with protected time unchanged, while the explanation is written', async () => {
    renderWeek();
    await addInterview();
    const card = screen.getByRole('region', { name: 'Your plan changed' });
    const lines = within(card).getByRole('list', { name: 'What changed' });
    expect(lines).toHaveTextContent('Moved: FNCE 341 midterm prep · Thu 2 pm → Sat 9 am');
    expect(lines).toHaveTextContent('Unchanged: Sunday family time (protected time, never moved)');
    expect(within(card).getByText('Writing explanation…')).toBeInTheDocument();
    expect(within(card).getByText(/You added RBC interview/)).toBeInTheDocument();
    expect(card.querySelector('h2')).toHaveFocus();
    // The week view shows the new schedule with the moved block marked in text.
    const sat = screen.getByRole('region', { name: /^Sat/ });
    expect(within(sat).getByText('Midterm prep')).toBeInTheDocument();
    expect(within(sat).getByText('Moved')).toBeInTheDocument();
    expect(within(sat).getByText('Was Thu 2 pm')).toBeInTheDocument();
    expect(mockExplain).toHaveBeenCalledWith(
      expect.objectContaining({ change: expect.objectContaining({ type: 'add_event' }), diff: movedResult().diff }),
      expect.any(Function),
      expect.any(AbortSignal),
    );
  });

  it('says so plainly when nothing moved, and flags protected time if it was ever touched', async () => {
    mockRebalance.mockImplementation((input: PlannerInput) => ({
      input,
      result: { schedule: testSchedule(), diff: { moved: [], added: [], removed: [], protectedTouched: true } },
    }));
    renderWeek();
    await addInterview();
    expect(screen.getByText('Nothing in your plan had to move.')).toBeInTheDocument();
    expect(screen.getByText('Protected time was changed')).toBeInTheDocument();
  });

  it('streams the explanation in and stores it', async () => {
    let finish: (r: ExplainResponse) => void = () => {};
    mockExplain.mockImplementation((_req, onText) => {
      onText('Your RBC interview');
      return new Promise<ExplainResponse>((resolve) => {
        finish = resolve;
      });
    });
    renderWeek();
    await addInterview();
    expect(await screen.findByText('Your RBC interview')).toBeInTheDocument();
    const full = 'Your RBC interview took Thursday afternoon, so midterm prep moved to Saturday morning. Your protected time was untouched.';
    await act(async () => finish({ text: full, source: 'llm' }));
    expect(screen.getByText(full)).toBeInTheDocument();
    expect(screen.queryByText('Standard explanation')).not.toBeInTheDocument();
    expect(app.current?.state?.lastRebalance?.explanation).toEqual({ text: full, source: 'llm' });
  });

  it('shows the template explanation with a subtle note', async () => {
    mockExplain.mockImplementation(async (_req, onText) => {
      onText('You added RBC interview. Your protected time was untouched.');
      return { text: 'You added RBC interview. Your protected time was untouched.', source: 'template' };
    });
    renderWeek();
    await addInterview();
    expect(await screen.findByText('Standard explanation')).toBeInTheDocument();
    expect(screen.getByText('You added RBC interview. Your protected time was untouched.')).toBeInTheDocument();
  });

  it('Undo restores the previous schedule exactly and aborts the stream', async () => {
    renderWeek();
    await screen.findByRole('button', { name: 'Something came up' });
    const before = structuredClone(app.current!.state!.schedule);
    const beforeInput = structuredClone(app.current!.state!.input);
    await addInterview();
    expect(app.current?.state?.schedule).toEqual(movedResult().schedule);
    const signal = mockExplain.mock.calls[0][2]!;

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(app.current?.state?.schedule).toEqual(before);
    expect(app.current?.state?.input).toEqual(beforeInput);
    expect(app.current?.state?.lastRebalance).toBeNull();
    expect(signal.aborted).toBe(true);
    expect(screen.getByText('Back to your previous plan.')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Your plan changed' })).not.toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: /^Thu/ })).getByText('Midterm prep')).toBeInTheDocument();
  });

  it('Accept keeps the new plan and closes the card', async () => {
    renderWeek();
    await addInterview();
    fireEvent.click(screen.getByRole('button', { name: 'Accept' }));
    expect(screen.getByText('Plan updated.')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Your plan changed' })).not.toBeInTheDocument();
    expect(app.current?.state?.schedule).toEqual(movedResult().schedule);
    expect(app.current?.state?.lastRebalance).toBeNull();
  });

  it('Edit undoes and reopens the same form prefilled', async () => {
    renderWeek();
    await screen.findByRole('button', { name: 'Something came up' });
    const before = structuredClone(app.current!.state!.schedule);
    await addInterview();
    const firstId = (mockRebalance.mock.calls[0][2] as Extract<ChangeEvent, { type: 'add_event' }>).event.id;

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(app.current?.state?.schedule).toEqual(before);
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'Edit: add an event' })).toBeInTheDocument();
    expect(within(dialog).getByLabelText('What is it?')).toHaveValue('RBC interview');
    expect(within(dialog).getByLabelText('Date')).toHaveValue('2026-10-22');
    expect(within(dialog).getByLabelText('Start')).toHaveValue('14:00');
    expect(within(dialog).getByLabelText('End')).toHaveValue('15:00');

    fireEvent.change(within(dialog).getByLabelText('End'), { target: { value: '16:00' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Replan my week' }));
    expect(mockRebalance.mock.calls[1][2]).toEqual({
      type: 'add_event',
      event: { id: firstId, title: 'RBC interview', start: '2026-10-22T20:00:00Z', end: '2026-10-22T22:00:00Z' },
    });
    expect(screen.getByRole('region', { name: 'Your plan changed' })).toBeInTheDocument();
  });

  it('the Rearrange toggle turns dragging on and off, distinct from the per-item Edit button', async () => {
    renderWeek();
    const toggle = await screen.findByRole('button', { name: 'Rearrange' });
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(toggle);
    expect(screen.getByRole('button', { name: 'Done' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.getByRole('button', { name: 'Rearrange' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('the new-activity tray only shows up while Rearrange is on', async () => {
    renderWeek();
    await screen.findByRole('button', { name: 'Rearrange' });
    expect(screen.queryByPlaceholderText('Read Chapter 4')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Rearrange' }));
    expect(screen.getByPlaceholderText('Read Chapter 4')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByPlaceholderText('Read Chapter 4')).not.toBeInTheDocument();
  });
});
