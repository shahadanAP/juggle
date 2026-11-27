import { act, cleanup, screen, waitFor } from '@testing-library/react';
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

import { Home } from '../../../pages/Home';
import type { PlanBlock, ScheduleResult } from '../../../types';
import { renderWithPlan, testInput } from '../../week/__tests__/weekFixture';
import * as weekModel from '../../week/weekModel';

function block(id: string, start: string, end: string, extra: Partial<PlanBlock> = {}): PlanBlock {
  return { id, taskId: id.split('#')[0], title: id, kind: 'study', start, end, pinned: false, done: false, ...extra };
}

// Tue Oct 20, 2026 (UTC-6).
const A = block('prep:a#1', '2026-10-20T15:00:00Z', '2026-10-20T16:00:00Z', { title: 'ACCT quiz prep' }); // 9 am
const B = block('prep:b#1', '2026-10-20T19:00:00Z', '2026-10-20T21:00:00Z', { title: 'FNCE midterm prep' }); // 1 pm
const plan = (): ScheduleResult => ({ blocks: [structuredClone(A), structuredClone(B)], unplaced: [], options: [] });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-20T23:30:00Z')); // 5:30 pm
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('Home (today + the Crunch Radar on one screen)', () => {
  it("shows today's plan above the radar", async () => {
    renderWithPlan(<Home />, testInput(), plan());
    expect(await screen.findByRole('heading', { level: 1, name: 'Your semester, week by week' })).toBeInTheDocument();
    expect(screen.getAllByText(/Tue, Oct 20/).length).toBeGreaterThan(0);
    expect(screen.getAllByText('FNCE midterm prep').length).toBeGreaterThan(0);
  });

  it('a Today failure leaves the radar working', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(weekModel, 'itemsForWeek').mockImplementation(() => {
      throw new Error('broken');
    });
    renderWithPlan(<Home />, testInput(), plan());
    expect(await screen.findByText("Today didn't load")).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Your semester, week by week' })).toBeInTheDocument();
  });

  it('does not scroll today out of view, and links to the weekly review only on Sundays', async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    renderWithPlan(<Home />, testInput(), plan());
    await screen.findByRole('heading', { level: 1, name: 'Your semester, week by week' });
    await act(async () => {});
    expect(scroll).not.toHaveBeenCalled();
    expect(screen.queryByRole('link', { name: 'Review this week' })).not.toBeInTheDocument();
    cleanup();
    vi.setSystemTime(new Date('2026-10-25T18:00:00Z'));
    renderWithPlan(<Home />, testInput(), plan());
    await waitFor(() => expect(screen.getByRole('link', { name: 'Review this week' })).toHaveAttribute('href', '/review'));
  });

  it('offers the look-back once the term is over', async () => {
    vi.setSystemTime(new Date('2027-01-10T18:00:00Z'));
    renderWithPlan(<Home />, testInput(), plan());
    expect(await screen.findByRole('link', { name: 'Look back on the term' })).toHaveAttribute('href', '/retro');
  });
});
