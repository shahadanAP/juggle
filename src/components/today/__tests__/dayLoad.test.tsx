import { cleanup, render, screen } from '@testing-library/react';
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

  it('describes every hour in words, free hours included', () => {
    view(items);
    expect(screen.getByRole('listitem', { name: /10 – 11 am · Class 30 min/ })).toBeInTheDocument();
    expect(screen.getByRole('listitem', { name: /5 – 6 pm · Work 60 min/ })).toBeInTheDocument();
    expect(screen.getByRole('listitem', { name: /7 – 8 am · Free/ })).toBeInTheDocument();
  });

  it('renders nothing on an empty day', () => {
    const { container } = view([]);
    expect(container).toBeEmptyDOMElement();
  });
});
