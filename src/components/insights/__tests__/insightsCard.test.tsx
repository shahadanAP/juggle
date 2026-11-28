import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { testInput } from '../../week/__tests__/weekFixture';
import { InsightsCard } from '../InsightsCard';

afterEach(cleanup);

describe('InsightsCard', () => {
  it('shows follow-through and the course that slips, from real counts', () => {
    const input = testInput();
    input.checkins = [{ date: '2026-10-20', results: { 'app:a#1': 'done', 'app:b#1': 'done', 'app:c#1': 'done', 'upkeep:c1:2026-10-19#1': 'partly' } }];
    render(<MemoryRouter><InsightsCard input={input} schedule={null} now="2026-10-21T18:00:00Z" tz="America/Edmonton" /></MemoryRouter>);
    expect(screen.getByText('88%')).toBeInTheDocument();
    expect(screen.getByText(/3½ of 4/)).toBeInTheDocument();
    expect(screen.getByText(/sessions slip most \(½ of 1 done\)/)).toBeInTheDocument();
  });

  it('says nothing about pace before any check-in, and offers no fixes on the last day', () => {
    const input = testInput();
    input.checkins = [];
    input.courses[0].deliverables = [{ id: 'mid', courseId: 'c1', title: 'Midterm', type: 'midterm', due: '2026-10-22T18:00:00Z', weightPct: 30, status: 'scheduled' }];
    const schedule = {
      blocks: [{ id: 'prep:mid#1', taskId: 'prep:mid', title: 'Midterm prep', kind: 'study' as const, start: '2026-10-22T14:00:00Z', end: '2026-10-22T16:00:00Z', pinned: false, done: false }],
      unplaced: [{ taskId: 'prep:mid', title: 'Midterm prep', hours: 3, reason: '' }],
      options: [],
    };
    render(<MemoryRouter><InsightsCard input={input} schedule={schedule} now="2026-10-21T20:00:00Z" tz="America/Edmonton" /></MemoryRouter>);
    expect(screen.getByText('3 h short')).toBeInTheDocument();
    expect(screen.queryByText('At your recent pace')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /See fixes/ })).not.toBeInTheDocument();
  });

  it('never advises using planned time when nothing is planned', () => {
    const input = testInput();
    input.courses[0].deliverables = [{ id: 'mid', courseId: 'c1', title: 'Midterm', type: 'midterm', due: '2026-10-22T18:00:00Z', weightPct: 30, status: 'scheduled' }];
    const schedule = { blocks: [], unplaced: [{ taskId: 'prep:mid', title: 'Midterm prep', hours: 12.5, reason: '' }], options: [] };
    render(<MemoryRouter><InsightsCard input={input} schedule={schedule} now="2026-10-21T20:00:00Z" tz="America/Edmonton" /></MemoryRouter>);
    expect(screen.getByText(/no free study time left before it/)).toBeInTheDocument();
    expect(screen.queryByText(/use the time that's planned/)).not.toBeInTheDocument();
    expect(screen.queryByText('If you do every planned session')).not.toBeInTheDocument();
  });

  it('says there is nothing to show yet, and where to start, without check-ins, tests or an application goal', () => {
    const input = testInput();
    input.checkins = [];
    input.goals = [];
    input.courses.forEach((c) => (c.deliverables = []));
    const { container } = render(<MemoryRouter><InsightsCard input={input} schedule={null} now="2026-10-21T18:00:00Z" tz="America/Edmonton" /></MemoryRouter>);
    expect(container).toHaveTextContent('Nothing to show yet');
    expect(container.querySelector('a[href="/today"]')).not.toBeNull();
  });
});
