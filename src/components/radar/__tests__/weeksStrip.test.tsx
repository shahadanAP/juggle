import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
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
  it('shows the weeks from this one, each with its status in words', () => {
    const input = testInput();
    input.courses[0].deliverables = [{ id: 'm', courseId: 'c1', title: 'Midterm', type: 'midterm', due: '2026-10-30T18:00:00Z', weightPct: 30, status: 'scheduled' }];
    const schedule = { blocks: [], unplaced: [{ taskId: 'prep:m', title: 'Midterm prep', hours: 6, reason: '' }], options: [] };
    render(<MemoryRouter><WeeksStrip input={input} schedule={schedule} /></MemoryRouter>);
    const weeks = screen.getAllByRole('link').filter((l) => l.getAttribute('href')?.startsWith('/week'));
    expect(weeks.filter((l) => l.hasAttribute('aria-label'))).toHaveLength(5);
    expect(weeks[0]).toHaveAccessibleName(/^This week, on track, \d+% of free time, open$/);
    expect(weeks[0]).toHaveAttribute('href', '/week');
    expect(weeks[2]).toHaveAttribute('href', '/week?week=2026-11-02');
    // Over the 24 h work limit reads as tight, with the reason, never as "On track".
    expect(weeks[1]).toHaveAccessibleName(/^Week of Oct 26, work 24 h\+/);
    expect(weeks[2]).toHaveAccessibleName(/^Week of Nov 2, overloaded/);
    // The headline counts overloaded weeks to the end of term, and mentions hours not placed yet.
    expect(screen.getByText('Week of Nov 2 looks overloaded')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'See fixes' })).toHaveAttribute('href', '/radar?week=2026-11-02');
    expect(screen.getByRole('link', { name: 'All weeks' })).toHaveAttribute('href', '/radar');
    expect(screen.getByText('1 week overloaded')).toBeInTheDocument();
    expect(screen.getByText(/6 h not placed yet/)).toBeInTheDocument();
  });

  it('stays out of the way before there is anything to forecast', () => {
    const { container } = render(<MemoryRouter><WeeksStrip input={testInput()} schedule={null} /></MemoryRouter>);
    expect(container).toBeEmptyDOMElement();
  });
});
