import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { AppProvider } from '../../../lib/appState';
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
    <AppProvider>
      <MemoryRouter>
        <DueSoon input={input} schedule={null} today="2026-10-20" now="2026-10-20T14:00:00Z" tz="America/Denver" />
      </MemoryRouter>
    </AppProvider>,
  );
}
const region = () => within(screen.getByRole('region', { name: 'Due soon' }));
const day = (name: RegExp) => region().getByRole('button', { name });

describe('DueSoon', () => {
  it('marks each day with work on a calendar and starts on the soonest one', () => {
    view('2026-10-21', '2026-10-23', '2026-10-23');
    expect(day(/^Wed, Oct 21, 1 due: FNCE 341 Quiz 0$/)).toHaveAttribute('aria-pressed', 'true');
    expect(day(/^Fri, Oct 23, 2 due/)).toHaveAttribute('aria-pressed', 'false');
    expect(region().getByText(/Tomorrow · Wed, Oct 21/)).toBeInTheDocument();
    expect(region().queryByRole('button', { name: /^FNCE 341 Quiz 1/ })).not.toBeInTheDocument();
  });

  it('shows the chosen day with its deadlines side by side', () => {
    view('2026-10-21', '2026-10-23', '2026-10-23');
    fireEvent.click(day(/^Fri, Oct 23/));
    expect(region().getByText(/In 3 days · Fri, Oct 23/)).toBeInTheDocument();
    expect(region().getByRole('button', { name: 'FNCE 341 Quiz 1, due 3 pm' })).toBeInTheDocument();
    expect(region().getByRole('button', { name: 'FNCE 341 Quiz 2, due 3 pm' })).toBeInTheDocument();
  });

  it('opens a deadline in place', () => {
    view('2026-10-21');
    fireEvent.click(region().getByRole('button', { name: 'FNCE 341 Quiz 0, due 3 pm' }));
    expect(screen.getByRole('dialog', { name: 'Quiz 0' })).toBeInTheDocument();
  });

  it('stays out of the way with nothing due', () => {
    view();
    expect(screen.queryByRole('region', { name: 'Due soon' })).not.toBeInTheDocument();
  });
});
