import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../lib/supabase', () => ({ supabase: null }));
vi.mock('../../../lib/engine', () => ({
  engineReady: () => Promise.resolve(),
  reportPreviewUse: vi.fn(),
  isNotImplemented: () => false,
  buildPlanSchedule: vi.fn(),
  rebalance: vi.fn(),
}));
vi.mock('../../../lib/api', () => ({ explainStream: vi.fn() }));

import { renderWeek } from './weekFixture';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-20T14:00:00Z'));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('daily life on This week', () => {
  it('keeps meals and travel off the grid until asked, then draws them behind the plan', async () => {
    renderWeek();
    const tue = await screen.findByRole('region', { name: /^Tue/ });
    const toggle = screen.getByRole('button', { name: 'Daily life' });
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByRole('list', { name: 'Daily life' })).not.toBeInTheDocument();
    fireEvent.click(toggle);
    const life = within(tue).getByRole('list', { name: 'Daily life' });
    expect(life).toHaveTextContent('Lunch');
    expect(life).toHaveTextContent('Travel');
    fireEvent.click(toggle);
    expect(screen.queryByRole('list', { name: 'Daily life' })).not.toBeInTheDocument();
  });
});
