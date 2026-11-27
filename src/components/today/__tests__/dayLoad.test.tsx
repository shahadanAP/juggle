import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { WeekItem } from '../../week/weekModel';
import { DayLoad } from '../DayLoad';

const items: WeekItem[] = [
  { kind: 'class', id: 'c', title: 'FNCE 341', detail: '', start: '2026-11-27T16:00:00Z', end: '2026-11-27T17:30:00Z' },
  { kind: 'shift', id: 's', title: 'Cafe', projected: true, offCampus: true, start: '2026-11-28T00:00:00Z', end: '2026-11-28T04:00:00Z' },
];
const view = (list: WeekItem[]) => render(<DayLoad items={list} date="2026-11-27" now="2026-11-27T22:00:00Z" tz="America/Edmonton" courses={[]} />);

afterEach(cleanup);

describe('DayLoad', () => {
  it('sums the booked hours and names each kind', () => {
    view(items);
    expect(screen.getByText('5.5 h')).toBeInTheDocument();
    expect(screen.getByRole('list', { name: /Your day: 5.5 h booked. Class 1.5 h, Work 4 h./ })).toBeInTheDocument();
  });

  it('tags each stretch with its name, kind and length', () => {
    view(items);
    expect(screen.getByTitle('FNCE 341')).toHaveTextContent('FNCE 341Class · 1.5 h');
    expect(screen.getByTitle('Cafe')).toHaveTextContent('CafeWork · 4 h');
  });

  it('describes every hour in words, free hours included', () => {
    view(items);
    const columns = within(screen.getByRole('list', { name: /Your day/ })).getAllByRole('listitem');
    expect(columns).toHaveLength(16);
    expect(columns[0]).toHaveAccessibleName(/7 – 8 am · Free/);
    expect(columns[10]).toHaveAccessibleName(/5 – 6 pm · Cafe \(Work\) 60 min/);
  });

  it('writes the free time over long gaps', () => {
    view(items);
    expect(screen.getByText('6.5 h')).toBeInTheDocument(); // 10:30 am to 5 pm
  });

  it('shows the current time on the chart', () => {
    view(items);
    expect(screen.getByText('Now 3 pm')).toBeInTheDocument();
  });

  it('renders nothing on an empty day', () => {
    const { container } = view([]);
    expect(container).toBeEmptyDOMElement();
  });
});
