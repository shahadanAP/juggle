import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/supabase', () => ({ supabase: null }));
vi.mock('../../lib/engine', () => ({
  engineReady: () => Promise.resolve(),
  reportPreviewUse: vi.fn(),
  isNotImplemented: (err: unknown) => err instanceof Error && err.message.startsWith('not implemented'),
  buildPlanSchedule: vi.fn(),
  rebalance: vi.fn(),
  computeWeeklyLoad: vi.fn(),
}));
vi.mock('../../lib/api', () => ({ draftMessage: vi.fn(), explainStream: vi.fn() }));

import { testInput } from '../../components/week/__tests__/weekFixture';
import { draftMessage } from '../../lib/api';
import { computeWeeklyLoad } from '../../lib/engine';
import type { DraftResponse, WeekLoad } from '../../types';
import { Message } from '../Message';
import { renderPage } from './planHarness';

const draft = vi.mocked(draftMessage);
const load = vi.mocked(computeWeeklyLoad);
const week = (weekStart: string, status: WeekLoad['status']) => ({ weekStart, status }) as WeekLoad;
const body = () => screen.findByLabelText('Message') as Promise<HTMLTextAreaElement>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-20T16:00:00Z')); // Tue Oct 20, 10 am in Calgary
  load.mockReturnValue([week('2026-10-19', 'green'), week('2026-10-26', 'amber'), week('2026-11-02', 'red')]);
  draft.mockRejectedValue(new Error('down'));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.resetAllMocks();
});

describe('Message your manager', () => {
  it('opens on the first overloaded week and lists it first', async () => {
    renderPage(<Message />, '/message', testInput());
    const select = (await screen.findByLabelText('Week')) as HTMLSelectElement;
    expect(select.value).toBe('2026-11-02');
    expect(select.options[0].text).toBe('Week 9 · Nov 2 – 8 · Overloaded');
  });

  it('uses ?week= and falls back to a template that shares only dates', async () => {
    renderPage(<Message />, '/message?week=2026-10-19', testInput());
    expect(((await screen.findByLabelText('Week')) as HTMLSelectElement).value).toBe('2026-10-19');
    fireEvent.click(screen.getByRole('button', { name: 'Write a draft' }));
    expect(screen.getByText('Pick at least one shift.')).toBeInTheDocument();
    expect(draft).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('checkbox', { name: /Sat, Oct 24/ }));
    fireEvent.change(screen.getByLabelText(/Manager's name/), { target: { value: 'Jordan' } });
    fireEvent.click(screen.getByRole('button', { name: 'Write a draft' }));
    expect(draft.mock.calls[0][0]).toEqual({
      kind: 'manager_shift_change',
      context: { dates: 'Sat, Oct 24 (10 am – 5 pm)', request: 'Swap with someone', reason: 'a scheduling conflict', managerName: 'Jordan' },
    });
    const text = (await body()).value;
    expect(text).toContain('Hi Jordan,');
    expect(text).toContain('Sat, Oct 24 (10 am – 5 pm)');
    expect(text).not.toMatch(/grade|school|FNCE|permit|study/i);
    expect(screen.getByText(/Juggle never sends it for you/)).toBeInTheDocument();
  });

  it('shows an AI draft that can be edited and copied, and flags changed details', async () => {
    draft.mockResolvedValue({ body: 'Hi Jordan, could we swap Saturday?', source: 'llm' });
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    renderPage(<Message />, '/message?week=2026-10-26', testInput()); // one confirmed shift: picked already
    fireEvent.click(await screen.findByRole('button', { name: 'Write a draft' }));
    const area = await body();
    expect(area.value).toBe('Hi Jordan, could we swap Saturday?');
    fireEvent.change(area, { target: { value: 'Edited' } });
    fireEvent.click(screen.getByRole('button', { name: 'Copy message' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('Edited'));
    fireEvent.click(screen.getByRole('switch', { name: 'Mention school deadlines' }));
    expect(screen.getByText(/You changed the details since this draft/)).toBeInTheDocument();
  });

  it('can use the template while waiting, and ignores the late reply', async () => {
    let resolve: (r: DraftResponse) => void = () => {};
    draft.mockImplementation(() => new Promise((r) => (resolve = r)));
    renderPage(<Message />, '/message?week=2026-10-26', testInput());
    fireEvent.click(await screen.findByRole('button', { name: 'Write a draft' }));
    fireEvent.click(screen.getByRole('button', { name: 'Use the standard template now' }));
    const area = await body();
    await act(async () => resolve({ body: 'Late', source: 'llm' }));
    expect(area.value).toContain('would it be possible'.replace('w', 'W'));
    expect(draft.mock.calls[0][1]?.signal?.aborted).toBe(true);
  });

  it('works without a forecast, and explains when there are no shifts', async () => {
    load.mockImplementation(() => {
      throw new Error('not implemented: computeWeeklyLoad');
    });
    renderPage(<Message />, '/message', testInput());
    expect(((await screen.findByLabelText('Week')) as HTMLSelectElement).value).toBe('2026-10-19');
    cleanup();
    renderPage(<Message />, '/message', { ...testInput(), shiftPatterns: [], shifts: [] });
    expect(await screen.findByText('No shifts in your plan')).toBeInTheDocument();
  });
});
