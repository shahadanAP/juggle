import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { testInput } from '../../week/__tests__/weekFixture';
import { DueSoon } from '../DueSoon';

afterEach(cleanup);

/** Deadlines at 3 pm Denver time, one per date given; now is Tue Oct 20, 8 am. */
function view(...dates: string[]) {
  const input = testInput();
  input.courses[0].deliverables = dates.map((date, i) => ({
    id: `d${i}`, courseId: 'c1', title: `Quiz ${i}`, type: 'quiz', due: `${date}T21:00:00Z`, weightPct: 5, status: 'scheduled',
  }));
  render(
    <MemoryRouter>
      <DueSoon input={input} schedule={null} today="2026-10-20" now="2026-10-20T14:00:00Z" tz="America/Denver" />
    </MemoryRouter>,
  );
}
const rows = () => within(screen.getByRole('region', { name: 'Due soon' })).getAllByRole('listitem');

describe('DueSoon', () => {
  it('lists the next deadlines as the same rows Today uses, with one countdown wording', () => {
    view('2026-10-20', '2026-10-21', '2026-10-23');
    const [today, tomorrow, later] = rows();
    expect(today).toHaveTextContent('Today');
    expect(today).toHaveTextContent('3 pm');
    expect(tomorrow).toHaveTextContent('Tomorrow');
    expect(later).toHaveTextContent('In 3 days');
  });

  it('shows four, then says how many more', () => {
    view('2026-10-20', '2026-10-21', '2026-10-22', '2026-10-23', '2026-10-24', '2026-10-26');
    expect(rows()).toHaveLength(5);
    expect(screen.getByRole('link', { name: /2 more in the next two weeks/ })).toBeInTheDocument();
  });

  it('opens a deadline in place', () => {
    view('2026-10-21');
    fireEvent.click(screen.getByRole('button', { name: /FNCE 341 Quiz 0/ }));
    expect(screen.getByRole('dialog', { name: 'Quiz 0' })).toBeInTheDocument();
  });

  it('stays out of the way with nothing due', () => {
    view();
    expect(screen.queryByRole('region', { name: 'Due soon' })).not.toBeInTheDocument();
  });
});
