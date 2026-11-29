import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { testInput } from '../../week/__tests__/weekFixture';
import { StatsPanel } from '../StatsPanel';

afterEach(cleanup);

describe('StatsPanel', () => {
  it('shows the term projection from real plan data, by kind', () => {
    const input = testInput();
    input.courses[0].deliverables = [
      { id: 'a1', courseId: 'c1', title: 'Assignment 1', type: 'assignment', due: '2026-11-01T18:00:00Z', weightPct: 15, status: 'scheduled' },
    ];
    render(<MemoryRouter><StatsPanel input={input} schedule={null} now="2026-10-21T18:00:00Z" /></MemoryRouter>);
    expect(screen.getByText('Whole semester')).toBeInTheDocument();
    expect(screen.getByText('Planned work split')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Time & life' }));
    expect(screen.getByText('Sleep')).toBeInTheDocument();
  });

  it('says there is nothing to show yet for pace, before any day has passed', () => {
    const input = testInput();
    render(<MemoryRouter><StatsPanel input={input} schedule={null} now="2026-10-21T18:00:00Z" /></MemoryRouter>);
    expect(screen.getByText(/Once a planned block's time has passed/)).toBeInTheDocument();
  });

  it('shows the term-so-far percentage once a planned day has passed', () => {
    const input = testInput();
    const schedule = {
      blocks: [{ id: 'b1', taskId: 't1', title: 'Prep', kind: 'study' as const, start: '2026-10-19T14:00:00Z', end: '2026-10-19T16:00:00Z', pinned: false, done: true }],
      unplaced: [],
      options: [],
    };
    render(<MemoryRouter><StatsPanel input={input} schedule={schedule} now="2026-10-21T18:00:00Z" /></MemoryRouter>);
    expect(screen.getByText('100%')).toBeInTheDocument();
    expect(screen.getByText(/2 h of 2 h elapsed planned hours counted done/)).toBeInTheDocument();
  });

  it('shows the by-course breakdown, biggest course first, once there is more than one course', () => {
    const input = testInput();
    input.courses = [
      { id: 'c1', code: 'FNCE 341', name: 'Corporate Finance', credits: 3, difficulty: 'hard', targetBand: 'A', classMeetings: [], deliverables: [] },
      { id: 'c2', code: 'ACCT 323', name: 'Intermediate Accounting', credits: 3, difficulty: 'easy', targetBand: 'B', classMeetings: [], deliverables: [] },
    ];
    render(<MemoryRouter><StatsPanel input={input} schedule={null} now="2026-10-21T18:00:00Z" /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'By course' }));
    const codes = screen.getAllByText(/FNCE 341|ACCT 323/).map((el) => el.textContent);
    expect(codes[0]).toBe('FNCE 341'); // harder course needs more upkeep hours, so it leads
  });
});
