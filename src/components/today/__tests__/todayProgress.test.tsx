import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { PlanBlock } from '../../../types';
import { TodayProgress } from '../TodayProgress';

const block = (id: string, start: string, end: string): PlanBlock => ({
  id, taskId: id, title: `Study ${id}`, kind: 'study', start, end, pinned: false, done: false,
});
// Edmonton is UTC-7 in late November.
const blocks = [
  block('a', '2026-11-27T16:00:00Z', '2026-11-27T17:00:00Z'), // 9-10 am
  block('b', '2026-11-27T18:00:00Z', '2026-11-27T19:00:00Z'), // 11 am-12 pm
  block('c', '2026-11-28T03:00:00Z', '2026-11-28T05:00:00Z'), // 8-10 pm
];
const view = (answers: Record<string, 'done' | 'partly' | 'not_done'>, now: string) =>
  render(<TodayProgress blocks={blocks} answers={answers} now={now} tz="America/Edmonton" courses={[]} />);

afterEach(cleanup);

describe('TodayProgress', () => {
  it('shows the share of planned study time done', () => {
    view({ a: 'done', b: 'partly' }, '2026-11-27T20:00:00Z');
    expect(screen.getByText('38%')).toBeInTheDocument();
    expect(screen.getByText(/1.5 h of 4 h · 1 of 3 blocks/)).toBeInTheDocument();
  });

  it('labels every block with its time and status, not colour alone', () => {
    view({ a: 'done', b: 'not_done' }, '2026-11-28T03:30:00Z');
    expect(screen.getByRole('listitem', { name: /Study a · 9 – 10 am · Done/ })).toBeInTheDocument();
    expect(screen.getByRole('listitem', { name: /Study b · .* · Not done/ })).toBeInTheDocument();
    expect(screen.getByRole('listitem', { name: /Study c · .* · On now/ })).toBeInTheDocument();
  });

  it('says what is planned, not 0%, before any block has ended', () => {
    view({}, '2026-11-27T15:00:00Z'); // 8 am
    expect(screen.getByText('4 h planned')).toBeInTheDocument();
    expect(screen.getByText('first at 9 am')).toBeInTheDocument();
    expect(screen.queryByText('0%')).not.toBeInTheDocument();
  });

  it('asks for a check-in when a finished block has no answer', () => {
    view({}, '2026-11-27T20:00:00Z');
    expect(screen.getByText('0%')).toBeInTheDocument();
    expect(screen.getByText(/Check in to count/)).toBeInTheDocument();
  });

  it('ignores an answer for a block that has not started', () => {
    view({ c: 'done' }, '2026-11-27T20:00:00Z');
    expect(screen.getByRole('listitem', { name: /Study c · .* · Coming up/ })).toBeInTheDocument();
  });

  it('renders nothing on a day without study blocks', () => {
    const { container } = render(<TodayProgress blocks={[]} answers={{}} now="2026-11-27T20:00:00Z" tz="America/Edmonton" courses={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
