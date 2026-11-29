import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PlanBlock } from '../../../types';
import { CheckInForm } from '../CheckInForm';
import { describeChange } from '../../week/weekText';

afterEach(cleanup);

const TZ = 'America/Edmonton';
const NOW = '2026-10-19T23:00:00Z';
const classes = [
  { key: 'c1@10:00', courseId: 'c1', code: 'FNCE 341', name: 'Corporate Finance', start: '2026-10-19T16:00:00Z', end: '2026-10-19T17:15:00Z' },
  { key: 'c2@13:00', courseId: 'c2', code: 'ACCT 323', name: 'Accounting', start: '2026-10-19T19:00:00Z', end: '2026-10-19T20:15:00Z' },
];
const block: PlanBlock = { id: 'b1', taskId: 'prep:x', title: 'FNCE 341 Quiz 2 prep', kind: 'study', start: '2026-10-19T21:00:00Z', end: '2026-10-19T22:00:00Z', pinned: false, done: false };

describe('check-in: classes', () => {
  it('counts classes as attended unless the student says otherwise', () => {
    const onSave = vi.fn();
    render(<CheckInForm blocks={[]} classes={classes} tz={TZ} now={NOW} error={null} onSave={onSave} onCancel={() => {}} />);
    expect(screen.getByText('Your classes today')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('You went to all 2 classes.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save check-in' }));
    expect(onSave).toHaveBeenCalledWith({}, { 'c1@10:00': 'went', 'c2@13:00': 'went' });
  });

  it('records a missed and a cancelled class after the study blocks, and says what happens', () => {
    const onSave = vi.fn();
    render(<CheckInForm blocks={[block]} classes={classes} tz={TZ} now={NOW} error={null} onSave={onSave} onCancel={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /Done/ }));
    expect(screen.getByText('Your classes today')).toBeInTheDocument();
    const [fnce, acct] = screen.getAllByRole('group');
    fireEvent.click(fnce.querySelector('button:nth-child(2)')!); // Missed
    fireEvent.click(acct.querySelector('button:nth-child(3)')!); // Cancelled
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText(/Missed FNCE 341: Juggle plans time to catch up/)).toBeInTheDocument();
    expect(screen.getByText(/ACCT 323 was cancelled: that time is free/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save check-in' }));
    expect(onSave).toHaveBeenCalledWith({ b1: 'done' }, { 'c1@10:00': 'missed', 'c2@13:00': 'cancelled' });
  });

  it('explains the change in plain words', () => {
    const line = describeChange({ type: 'checkin', checkin: { date: '2026-10-19', results: {}, classes: { 'c1@10:00': 'missed' } } }, { profile: { timezone: TZ }, courses: [] } as never);
    expect(line).toBe('You checked in on today’s plan and missed a class, so Juggle planned catch-up time.');
  });
});
