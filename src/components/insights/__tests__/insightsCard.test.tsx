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

  it('shows nothing without check-ins, tests or an application goal', () => {
    const input = testInput();
    input.checkins = [];
    input.goals = [];
    input.courses.forEach((c) => (c.deliverables = []));
    const { container } = render(<MemoryRouter><InsightsCard input={input} schedule={null} now="2026-10-21T18:00:00Z" tz="America/Edmonton" /></MemoryRouter>);
    expect(container).toBeEmptyDOMElement();
  });
});
