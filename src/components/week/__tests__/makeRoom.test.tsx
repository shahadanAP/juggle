import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RoomPlan } from '../../../logic';

vi.mock('../../../lib/supabase', () => ({ supabase: null }));
vi.mock('../../../lib/engine', () => ({
  engineReady: () => Promise.resolve(),
  reportPreviewUse: vi.fn(),
  isNotImplemented: () => false,
  buildPlanSchedule: vi.fn(),
  rebalance: vi.fn(),
}));
vi.mock('../../../lib/api', () => ({ explainStream: vi.fn() }));
const makeRoom = vi.hoisted(() => vi.fn());
vi.mock('../../../logic', async (original) => ({ ...(await original<typeof import('../../../logic')>()), makeRoom }));

import { roomOf } from '../../../logic';
import { app, renderWeek, testInput, testSchedule } from './weekFixture';

const input = testInput();
const schedule = { ...testSchedule(), unplaced: [{ taskId: 'prep:x', title: 'ACCT 323 midterm prep', hours: 6, reason: 'No free study time before Thu, Oct 22' }] };
const roomier = { ...testSchedule(), unplaced: [] };
const plan: RoomPlan = {
  id: 'most',
  placedH: 6,
  leftH: 0,
  costs: [{ kind: 'free_time', hours: 2 }],
  cost: 4,
  freeLeftH: 10,
  input: { ...input },
  schedule: roomier,
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-20T14:00:00Z'));
  makeRoom.mockReturnValue({ leftH: 6, plans: [plan] });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  makeRoom.mockReset();
});

async function open() {
  renderWeek(input, schedule);
  fireEvent.click(await screen.findByRole('button', { name: /6 h not placed/ }));
  return screen.getByRole('dialog', { name: 'Make room' });
}

describe('Make room', () => {
  it('shows protected time as locked until the student unlocks it', async () => {
    const dialog = await open();
    const family = within(dialog).getByRole('switch', { name: input.protectedBlocks[0].label });
    expect(family).toHaveAttribute('aria-checked', 'false');
    expect(family).toHaveTextContent('Locked');
    fireEvent.click(family);
    expect(roomOf(app.current!.state!.input).movable).toEqual([input.protectedBlocks[0].id]);
    expect(within(screen.getByRole('dialog')).getByRole('switch', { name: input.protectedBlocks[0].label })).toHaveAttribute('aria-checked', 'true');
  });

  it('applies a suggestion only when asked, and undoes it exactly', async () => {
    const dialog = await open();
    expect(await within(dialog).findByText('Use 2 h of your free time')).toBeInTheDocument();
    expect(app.current!.state!.schedule).toEqual(schedule);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Apply "Fits the most"' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(app.current!.state!.schedule).toEqual(roomier);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(app.current!.state!.schedule).toEqual(schedule);
    expect(app.current!.state!.input).toEqual(input);
  });

  it('says so plainly when nothing unlocked fits more', async () => {
    makeRoom.mockReturnValue({ leftH: 6, plans: [] });
    const dialog = await open();
    expect(await within(dialog).findByText(/Nothing you've unlocked fits more/)).toBeInTheDocument();
  });
});
