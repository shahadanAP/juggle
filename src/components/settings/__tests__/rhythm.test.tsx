import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../lib/supabase', () => ({ supabase: null }));

import { app, renderWithPlan, testInput, testSchedule } from '../../week/__tests__/weekFixture';
import { RhythmCard } from '../RhythmCard';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-20T14:00:00Z'));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('My daily rhythm', () => {
  it('saves travel hours, replans around them, and undoes the replan', async () => {
    const schedule = testSchedule();
    renderWithPlan(<RhythmCard />, testInput(), schedule);
    fireEvent.change(await screen.findByLabelText('Travel, hours a week'), { target: { value: '10' } });
    expect(app.current!.state!.input.profile.commuteH).toBe(10);
    fireEvent.click(screen.getByRole('button', { name: 'Replan with these hours' }));
    expect(app.current!.state!.schedule).not.toBe(schedule);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(app.current!.state!.schedule).toEqual(schedule);
  });
});
