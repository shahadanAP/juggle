import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { testInput } from '../../week/__tests__/weekFixture';
import { DueSoon } from '../DueSoon';

afterEach(cleanup);

/** Deadlines at 3 pm Edmonton time, one per date given. */
function view(...dates: string[]) {
  const input = testInput();
  input.courses[0].deliverables = dates.map((date, i) => ({
    id: `d${i}`, courseId: 'c1', title: `Quiz ${i}`, type: 'quiz', due: `${date}T21:00:00Z`, weightPct: 5, status: 'scheduled',
  }));
  render(<DueSoon input={input} today="2026-10-20" tz="America/Edmonton" />);
}
const alerts = () => document.querySelectorAll('[data-days-left]');

describe('DueSoon', () => {
  it('puts several things due the same day in one even tile: the first by name, then a count', () => {
    view('2026-10-20', '2026-10-20');
    expect(alerts()).toHaveLength(1);
    const tile = within(alerts()[0] as HTMLElement);
    expect(tile.getByText('Today')).toBeInTheDocument();
    expect(alerts()[0]).toHaveTextContent('2 things due');
    expect(tile.getByText('Quiz 0')).toBeInTheDocument();
    expect(tile.getByText('+1 more')).toBeInTheDocument();
    expect(alerts()[0]).toHaveClass('h-[132px]');
  });

  it('gives only the closest day the attention tile', () => {
    view('2026-10-21', '2026-10-22', '2026-10-28');
    expect(alerts()).toHaveLength(1);
    expect(alerts()[0]).toHaveAttribute('data-days-left', '1');
    expect(alerts()[0]).toHaveClass('bg-due-next');
    expect(screen.getByRole('region', { name: 'Due soon' })).toHaveTextContent('2days');
  });

  it('stays calm when nothing is due within two days', () => {
    view('2026-10-25', '2026-10-25');
    expect(alerts()).toHaveLength(0);
    expect(screen.getByText('2 things')).toBeInTheDocument();
  });

  it('gives every tile an equal share of the row', () => {
    view('2026-10-21', '2026-10-25', '2026-10-28');
    expect(screen.getAllByRole('list')[0]).toHaveClass('sm:grid-cols-3');
  });
});
