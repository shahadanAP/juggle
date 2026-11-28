import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { shareCode, type FreeShare } from '../../../logic/meetup';
import { renderWithPlan, testInput } from '../../week/__tests__/weekFixture';
import { MeetScreen } from '../MeetScreen';
import { useApp } from '../../../lib/appState';
import type { ReactNode } from 'react';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function Screen(): ReactNode {
  const { state } = useApp();
  return state ? <MeetScreen state={state} /> : null;
}

const friend: FreeShare = {
  v: 1,
  name: 'Sam',
  tz: 'America/Denver',
  weekStart: '2026-10-19',
  days: [[], [], [], [], [[600, 780]], [], []], // Friday 10 am to 1 pm
};

describe('Find a time to meet', () => {
  it('shows the times the group shares once a teammate’s code is added', async () => {
    vi.setSystemTime(new Date('2026-10-20T15:00:00Z'));
    renderWithPlan(<Screen />, testInput(), null);
    fireEvent.click(await screen.findByRole('button', { name: /Find a time for the group/ }));
    fireEvent.change(screen.getByLabelText('Paste a teammate’s code'), { target: { value: shareCode(friend) } });
    fireEvent.click(screen.getByRole('button', { name: 'Add them' }));
    expect(screen.getByRole('list', { name: 'People in the group' })).toHaveTextContent('Sam');
    expect(screen.getByRole('list', { name: 'Times that work' })).toHaveTextContent('Friday, Oct 23');
    fireEvent.click(screen.getByRole('button', { name: 'Remove Sam' }));
    expect(screen.getByText('Add at least one teammate')).toBeInTheDocument();
  });

  it('rejects text that is not a code, and offers the PDF and code to share', async () => {
    renderWithPlan(<Screen />, testInput(), null);
    fireEvent.click(await screen.findByRole('button', { name: /Find a time for the group/ }));
    fireEvent.change(screen.getByLabelText('Paste a teammate’s code'), { target: { value: 'hello there' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add them' }));
    expect(screen.getByRole('alert')).toHaveTextContent('doesn’t look like a Juggle code');
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    fireEvent.click(screen.getByRole('button', { name: /Share my free times/ }));
    expect(screen.getByRole('button', { name: 'Download PDF' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copy code' })).toBeInTheDocument();
  });
});
