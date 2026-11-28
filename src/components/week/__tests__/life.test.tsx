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
  it('draws meals and travel behind the plan, and can hide them', async () => {
    renderWeek();
    const tue = await screen.findByRole('region', { name: /^Tue/ });
    const life = within(tue).getByRole('list', { name: 'Daily life' });
    expect(life).toHaveTextContent('Lunch');
    expect(life).toHaveTextContent('Travel');
    const toggle = screen.getByRole('button', { name: 'Daily life' });
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(toggle);
    expect(screen.queryByRole('list', { name: 'Daily life' })).not.toBeInTheDocument();
  });
});
