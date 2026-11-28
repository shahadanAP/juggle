// The desktop overview: the whole week in short labels, with more shown on hover and in a widened day.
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

import { renderWeek, testInput, testSchedule } from './weekFixture';

const wideScreen = () =>
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('min-width: 1024px'), media: query, addEventListener: () => {}, removeEventListener: () => {} }));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-20T14:00:00Z')); // Tue 8 am
  wideScreen();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('This week, desktop overview', () => {
  it('shows more about a block only while it is pointed at', async () => {
    renderWeek();
    const mon = await screen.findByRole('region', { name: /^Mon/ });
    expect(screen.queryByTestId('peek')).not.toBeInTheDocument();
    const box = within(mon).getByText('FNCE 341').closest('li')!;
    fireEvent.mouseEnter(box);
    expect(screen.getByTestId('peek')).toHaveTextContent('Class');
    fireEvent.mouseLeave(box);
    expect(screen.queryByTestId('peek')).not.toBeInTheDocument();
  });

  it('widens a day from its date, and goes back', async () => {
    renderWeek();
    await screen.findByRole('region', { name: /^Mon/ });
    const date = within(screen.getByRole('region', { name: /^Mon/ })).getByRole('button', { name: /^Mon/ });
    expect(date).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(date);
    expect(date).toHaveAttribute('aria-pressed', 'true');
    // A widened day needs no hover card: it says everything in place.
    fireEvent.mouseEnter(within(screen.getByRole('region', { name: /^Mon/ })).getByText('FNCE 341').closest('li')!);
    expect(screen.queryByTestId('peek')).not.toBeInTheDocument();
    fireEvent.click(date);
    expect(date).toHaveAttribute('aria-pressed', 'false');
  });

  it("folds a day's several deadlines into one count that opens the list", async () => {
    const input = testInput();
    input.courses[0].deliverables = ['Quiz', 'Case'].map((title, i) => ({
      id: `d${i}`, courseId: input.courses[0].id, title, type: 'quiz' as const, due: `2026-10-23T2${i}:00:00Z`, weightPct: 5, status: 'scheduled' as const,
    }));
    renderWeek(input, testSchedule());
    const fri = await screen.findByRole('region', { name: /^Fri/ });
    fireEvent.click(within(fri).getByRole('button', { name: /^2 due: / }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /Case/ }));
    expect(screen.getByRole('dialog', { name: 'Case' })).toBeInTheDocument();
  });
});
