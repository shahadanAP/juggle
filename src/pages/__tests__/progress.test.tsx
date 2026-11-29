import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/supabase', () => ({ supabase: null }));
vi.mock('../../lib/engine', () => ({
  engineReady: () => Promise.resolve(),
  reportPreviewUse: vi.fn(),
  isNotImplemented: (err: unknown) => err instanceof Error && err.message.startsWith('not implemented'),
  buildPlanSchedule: vi.fn(),
  rebalance: vi.fn(),
}));
vi.mock('../../lib/api', () => ({ explainStream: vi.fn() }));

import { renderWithPlan, testInput, testSchedule } from '../../components/week/__tests__/weekFixture';
import { Progress } from '../Progress';

afterEach(cleanup);

describe('Progress', () => {
  it('shows Overview first, and switches to the new Stats tab', async () => {
    renderWithPlan(<Progress />, testInput(), testSchedule(), '/progress');
    expect(await screen.findByText("How you're getting on")).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Stats' }));
    expect(await screen.findByText('Whole semester')).toBeInTheDocument();
  });

  it('has no By course tab: each course lives in Courses now', async () => {
    renderWithPlan(<Progress />, testInput(), testSchedule(), '/progress');
    await screen.findByText("How you're getting on");
    expect(screen.queryByRole('button', { name: 'By course' })).toBeNull();
  });
});
