import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WeekLoad } from '../../../types';
import { testInput } from '../../week/__tests__/weekFixture';

const week = (weekStart: string, load: number, status: WeekLoad['status'], overWorkCap = false): WeekLoad => ({
  weekStart, weekNumber: 1, capacityH: 40, demandH: load * 40, load, status, confidence: 'estimated', sameDayFlags: [], offCampusH: overWorkCap ? 26 : 10, overWorkCap, topItems: [],
});

vi.mock('../../../lib/engine', () => ({
  computeWeeklyLoad: () => [
    week('2026-10-12', 0.5, 'green'),
    week('2026-10-19', 0.6, 'green'),
    week('2026-10-26', 0.95, 'amber', true),
    week('2026-11-02', 1.2, 'red'),
    week('2026-11-09', 0.4, 'green'),
    week('2026-11-16', 0.4, 'green'),
  ],
}));

const { WeeksStrip } = await import('../WeeksStrip');

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-10-21T18:00:00Z'));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('WeeksStrip', () => {
  it('shows four weeks from this one, each with its status in words', () => {
    const input = testInput();
    input.courses[0].deliverables = [{ id: 'm', courseId: 'c1', title: 'Midterm', type: 'midterm', due: '2026-10-30T18:00:00Z', weightPct: 30, status: 'scheduled' }];
    render(<WeeksStrip input={input} />);
    const weeks = screen.getAllByRole('listitem');
    expect(weeks).toHaveLength(4);
    expect(weeks[0]).toHaveAccessibleName(/^This week: On track/);
    expect(weeks[3]).toHaveAccessibleName(/^Nov 9/);
    expect(screen.getByText(/Off-campus work is over 24 h in Oct 26/)).toBeInTheDocument();
  });

  it('stays out of the way before there is anything to forecast', () => {
    const { container } = render(<WeeksStrip input={testInput()} />);
    expect(container).toBeEmptyDOMElement();
  });
});
