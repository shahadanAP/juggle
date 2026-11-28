import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../lib/supabase', () => ({ supabase: null }));
vi.mock('../../../lib/engine', () => ({
  engineReady: () => Promise.resolve(),
  reportPreviewUse: vi.fn(),
  isNotImplemented: (err: unknown) => err instanceof Error && err.message.startsWith('not implemented'),
  buildPlanSchedule: vi.fn(),
  rebalance: vi.fn(),
  whatIf: vi.fn(),
}));

import { rebalance, whatIf } from '../../../lib/engine';
import { WhatIf } from '../../../pages/WhatIf';
import type { ChangeEvent, PlannerInput, ScheduleResult, WeekLoad } from '../../../types';
import { BLOCK_THU, app, movedResult, renderWithPlan, testInput, testSchedule } from '../../week/__tests__/weekFixture';
import { clashes, dueChange, movableDeliverables, shiftTimes, suggestSlot, validateDue, workChanges, type WorkValues } from '../whatIfModel';

const mockWhatIf = vi.mocked(whatIf);
const mockRebalance = vi.mocked(rebalance);
const NOW = '2026-10-20T16:00:00Z'; // Tue Oct 20, 10 am in Calgary (week 7)

function load(n: number, weekStart: string, partial: Partial<WeekLoad> = {}): WeekLoad {
  return {
    weekStart,
    weekNumber: n,
    capacityH: 40,
    demandH: 36,
    load: 0.9,
    status: 'amber',
    confidence: 'confirmed',
    sameDayFlags: [],
    offCampusH: 0,
    overWorkCap: false,
    topItems: [],
    ...partial,
  };
}
const BEFORE = [load(7, '2026-10-19'), load(8, '2026-10-26'), load(9, '2026-11-02')];
const AFTER = [BEFORE[0], load(8, '2026-10-26', { capacityH: 32, load: 1.13, status: 'red' }), BEFORE[2]];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(NOW));
  mockWhatIf.mockReturnValue({ before: BEFORE, after: AFTER, diff: movedResult().diff });
  mockRebalance.mockImplementation((input: PlannerInput, _s: ScheduleResult, change: ChangeEvent) => {
    const next = structuredClone(input);
    if (change.type === 'add_shift') next.shifts.push(change.shift);
    return { input: next, result: movedResult() };
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

async function compareWork(week = '2026-10-26') {
  fireEvent.click(await screen.findByRole('button', { name: /Extra work hours/ }));
  fireEvent.change(screen.getByLabelText('Week'), { target: { value: week } });
  fireEvent.click(screen.getByRole('button', { name: 'Compare' }));
}

describe('What if', () => {
  it('compares +8 h of work before and after without saving anything', async () => {
    renderWithPlan(<WhatIf />, testInput(), testSchedule());
    expect(await screen.findByText(/Your real plan stays as it is\./)).toBeInTheDocument();
    await compareWork();

    const change = mockWhatIf.mock.calls[0][2] as Extract<ChangeEvent, { type: 'add_shift' }>;
    // Week 8 has a confirmed roster: a confirmed shift, 8 h, on the free Saturday.
    expect(change).toMatchObject({
      type: 'add_shift',
      shift: { jobLabel: 'Cafe', offCampus: true, start: '2026-10-31T14:00:00Z', end: '2026-10-31T22:00:00Z', confirmed: true },
    });
    expect(screen.getByText('Week 8 goes from Tight (90%) to Overloaded (113%).')).toBeInTheDocument();
    const before = screen.getByRole('region', { name: 'Before' });
    const after = screen.getByRole('region', { name: 'After' });
    expect(within(before).getAllByRole('listitem')).toHaveLength(1);
    expect(within(before).getByText('Tight')).toBeInTheDocument();
    expect(within(after).getByText('Overloaded')).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'What changed' })).toHaveTextContent('Moved: FNCE 341 midterm prep · Thu 2 pm → Sat 9 am');
    fireEvent.click(screen.getByRole('button', { name: 'Show all 3 weeks' }));
    expect(within(before).getAllByRole('listitem')).toHaveLength(3);

    // Nothing saved, and the logic only ever saw copies.
    expect(mockRebalance).not.toHaveBeenCalled();
    expect(app.current!.state!.input).toEqual(testInput());
    expect(app.current!.state!.schedule).toEqual(testSchedule());
    expect(app.current!.state!.lastRebalance).toBeNull();
    expect(mockWhatIf.mock.calls[0][0]).not.toBe(app.current!.state!.input);
  });

  it('applies that same change, with Undo back to the exact plan', async () => {
    renderWithPlan(<WhatIf />, testInput(), testSchedule());
    await compareWork();
    fireEvent.click(screen.getByRole('button', { name: 'Apply to my plan' }));
    expect(mockRebalance.mock.calls[0][2]).toBe(mockWhatIf.mock.calls[0][2]);
    expect(screen.getByRole('heading', { name: 'Applied to your plan' })).toHaveFocus();
    expect(app.current!.state!.schedule!.blocks.find((b) => b.id === BLOCK_THU.id)?.start).toBe('2026-10-24T15:00:00Z');

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(app.current!.state!.schedule).toEqual(testSchedule());
    expect(app.current!.state!.input).toEqual(testInput());
    expect(screen.getByText('Back to your previous plan.')).toBeInTheDocument();
  });

  it('editing the form clears an old comparison, and invalid values are explained', async () => {
    renderWithPlan(<WhatIf />, testInput(), testSchedule());
    await compareWork();
    fireEvent.change(screen.getByLabelText('Extra hours'), { target: { value: '40' } });
    expect(screen.queryByRole('heading', { name: 'Before and after' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Compare' }));
    expect(screen.getByText('Enter between 0.5 and 16 hours.')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Extra hours'), { target: { value: '4' } });
    fireEvent.change(screen.getByLabelText('Start'), { target: { value: '22:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Compare' }));
    expect(screen.getByText(/ends by midnight/)).toBeInTheDocument();
    expect(mockWhatIf).toHaveBeenCalledTimes(1);
  });

  it('warns about overlaps but still compares, using the time the student chose', async () => {
    renderWithPlan(<WhatIf />, testInput(), testSchedule());
    fireEvent.click(await screen.findByRole('button', { name: /Extra work hours/ }));
    fireEvent.change(screen.getByLabelText('Week'), { target: { value: '2026-10-26' } });
    fireEvent.change(screen.getByLabelText('Day'), { target: { value: '2026-11-01' } });
    fireEvent.change(screen.getByLabelText('Start'), { target: { value: '12:00' } });
    expect(screen.getByText(/It overlaps protected time \(Sunday family time\)/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Compare' }));
    // Nov 1 is the clock change: noon is UTC-7, and the shift is still 8 h.
    expect(mockWhatIf.mock.calls[0][2]).toMatchObject({ shift: { start: '2026-11-01T19:00:00Z', end: '2026-11-02T03:00:00Z' } });
  });

  it('falls back to listing the week when the forecast ignores an estimated shift', async () => {
    mockWhatIf.mockImplementation((_i, _s, change) => ({
      before: [load(7, '2026-10-19')],
      after: [load(7, '2026-10-19', change.type === 'confirm_week_shifts' ? { capacityH: 32 } : {})],
      diff: { moved: [], added: [], removed: [], protectedTouched: false },
    }));
    renderWithPlan(<WhatIf />, testInput(), testSchedule());
    await compareWork('2026-10-19');
    expect(mockWhatIf.mock.calls.map((c) => c[2].type)).toEqual(['add_shift', 'confirm_week_shifts']);
    expect(screen.getByText(/lists your usual shifts plus this one/)).toBeInTheDocument();
  });

  it('adds and removes events, and moves a due date', async () => {
    const input = testInput();
    input.courses[0].deliverables = [
      { id: 'mid', courseId: 'c1', title: 'Midterm', type: 'midterm', due: '2026-10-30T18:00:00Z', weightPct: 30, status: 'scheduled' },
    ];
    renderWithPlan(<WhatIf />, input, testSchedule());
    fireEvent.click(await screen.findByRole('button', { name: /Remove an event/ }));
    fireEvent.click(screen.getByRole('radio', { name: /Dentist/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Compare' }));
    expect(mockWhatIf.mock.calls[0][2]).toEqual({ type: 'remove_event', eventId: 'e1' });

    fireEvent.click(screen.getByRole('button', { name: /Add an event/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Compare' }));
    expect(screen.getByText(/Give the event a name/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Move a due date/ }));
    fireEvent.change(screen.getByLabelText('New date'), { target: { value: '2026-11-03' } });
    fireEvent.click(screen.getByRole('button', { name: 'Compare' }));
    expect(mockWhatIf.mock.calls.at(-1)![2]).toMatchObject({
      type: 'edit_deliverable',
      deliverable: { id: 'mid', due: '2026-11-03T19:00:00Z', status: 'scheduled' }, // still noon, after the clock change
    });
  });

  it('explains when what-if is not available or applying fails', async () => {
    mockWhatIf.mockImplementationOnce(() => {
      throw new Error('not implemented: whatIf');
    });
    renderWithPlan(<WhatIf />, testInput(), testSchedule());
    await compareWork();
    expect(screen.getByRole('alert')).toHaveTextContent("What-if isn't available in this version yet");
    fireEvent.click(screen.getByRole('button', { name: 'Compare' }));
    mockRebalance.mockImplementation(() => {
      throw new Error('boom');
    });
    fireEvent.click(screen.getByRole('button', { name: 'Apply to my plan' }));
    expect(screen.getByRole('alert')).toHaveTextContent("Your plan didn't change");
    expect(app.current!.state!.input).toEqual(testInput());
  });

  it('has no-plan and term-over states', async () => {
    renderWithPlan(<WhatIf />, null, null);
    expect(await screen.findByText('No plan yet')).toBeInTheDocument();
    cleanup();
    vi.setSystemTime(new Date('2027-01-10T18:00:00Z'));
    renderWithPlan(<WhatIf />, testInput(), testSchedule());
    expect(await screen.findByText('No weeks ahead to compare')).toBeInTheDocument();
  });
});

describe('what-if helpers', () => {
  const values: WorkValues = { weekStart: '2026-11-02', hours: '8', date: '2026-11-08', start: '08:00', jobLabel: 'Cafe', newJob: '', offCampus: true };

  it('suggests a slot around fixed commitments, never in the past', () => {
    const input = testInput();
    // Saturday's usual 10–5 shift blocks 8 h; Sunday 8 am – 4 pm ends as family time starts.
    expect(suggestSlot(input, '2026-11-02', 8, NOW)).toEqual({ date: '2026-11-08', start: '08:00' });
    expect(suggestSlot(input, '2026-10-19', 2, '2026-10-26T04:30:00Z')).toEqual({ date: '2026-10-25', start: '10:00' }); // nothing left this week
    const at = shiftTimes('2026-11-08', '08:00', 8, 'America/Denver')!;
    expect(clashes(input, '2026-11-02', at)).toEqual([]);
  });

  it('keeps the usual shifts when the week has no roster', () => {
    const [first, second] = workChanges(values, testInput());
    expect(first).toMatchObject({ type: 'add_shift', shift: { confirmed: false } });
    expect(second.type === 'confirm_week_shifts' && second.shifts).toHaveLength(3);
    expect(second.type === 'confirm_week_shifts' && new Set(second.shifts.map((s) => s.id)).size).toBe(3);
  });

  it('moves TBA items to a real date and rejects an unchanged or past one', () => {
    const input = testInput();
    input.courses[0].deliverables = [
      { id: 'fin', courseId: 'c1', title: 'Final', type: 'final', due: null, weightPct: 40, status: 'TBA' },
      { id: 'mid', courseId: 'c1', title: 'Midterm', type: 'midterm', due: '2026-10-30T18:00:00Z', weightPct: 30, status: 'scheduled' },
    ];
    const tz = 'America/Denver';
    const options = movableDeliverables(input, NOW);
    expect(options.map((o) => o.deliverable.id)).toEqual(['mid', 'fin']);
    expect(validateDue({ deliverableId: 'mid', date: '2026-10-30', time: '12:00' }, options, tz, NOW).date).toMatch(/current date/);
    expect(validateDue({ deliverableId: 'mid', date: '2026-10-01', time: '12:00' }, options, tz, NOW).date).toMatch(/still ahead/);
    expect(dueChange({ deliverableId: 'fin', date: '2026-12-10', time: '09:00' }, options, tz)).toMatchObject({
      deliverable: { status: 'scheduled', due: '2026-12-10T16:00:00Z' },
    });
  });
});
