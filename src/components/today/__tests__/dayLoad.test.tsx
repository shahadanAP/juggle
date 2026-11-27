import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { WeekItem } from '../../week/weekModel';
import { DayLoad } from '../DayLoad';

const items: WeekItem[] = [
  { kind: 'class', id: 'c', title: 'FNCE 341', detail: '', start: '2026-11-27T16:00:00Z', end: '2026-11-27T17:30:00Z' },
  { kind: 'shift', id: 's', title: 'Cafe', projected: true, offCampus: true, start: '2026-11-28T00:00:00Z', end: '2026-11-28T04:00:00Z' },
];
const view = (list: WeekItem[]) => render(<DayLoad items={list} date="2026-11-27" now="2026-11-27T22:00:00Z" tz="America/Edmonton" />);

afterEach(cleanup);

describe('DayLoad', () => {
  it('sums the booked hours and names each kind', () => {
    view(items);
    expect(screen.getByText('5.5 h')).toBeInTheDocument();
    expect(screen.getByRole('list', { name: /Your day: 5.5 h booked. Class 1.5 h, Work 4 h./ })).toBeInTheDocument();
  });

  it('labels each activity with its name, kind and times', () => {
    view(items);
    const rows = within(screen.getByRole('list', { name: /Your day/ })).getAllByRole('listitem');
    expect(rows[0]).toHaveTextContent('FNCE 341 · Class9 – 10:30 am');
    expect(rows[1]).toHaveTextContent('Cafe · Work5 – 9 pm');
  });

  it('renders nothing on an empty day', () => {
    const { container } = view([]);
    expect(container).toBeEmptyDOMElement();
  });
});
