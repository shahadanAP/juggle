import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../lib/supabase', () => ({ supabase: null }));

import { getStudyMethod, loadStudyMethod } from '../../../lib/studyPrefs';
import { app, renderWithPlan, testInput, testSchedule } from '../../week/__tests__/weekFixture';
import { RoutineCard } from '../RoutineCard';
import { StudyScreen } from '../StudyScreen';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-19T15:00:00Z'));
  loadStudyMethod(null);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('Study style', () => {
  it('previews a method, uses it, and can undo', async () => {
    const input = testInput();
    input.courses[0].deliverables = [
      { id: 'm', courseId: 'c1', title: 'Midterm', type: 'midterm', due: '2026-10-29T18:00:00Z', weightPct: 30, status: 'scheduled' },
    ];
    const schedule = testSchedule();
    renderWithPlan(<StudyScreen state={{ input, schedule } as never} />, input, schedule);

    fireEvent.click(await screen.findByRole('radio', { name: /Practice testing/ }));
    expect(screen.getByRole('heading', { name: 'Your next 7 days with Practice testing' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Use Practice testing' }));
    expect(getStudyMethod()).toBe('retrieval');
    expect(app.current?.state?.schedule?.blocks.some((b) => b.title.endsWith('practice test') || b.title.endsWith('self-quiz'))).toBe(true);
    await vi.waitFor(() => expect(screen.getByRole('status').parentElement).toHaveFocus()); // the confirmation, with its Undo

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(getStudyMethod()).toBe('balanced');
    expect(app.current?.state?.schedule?.blocks).toEqual(schedule.blocks);
    await vi.waitFor(() => expect(screen.getByRole('radio', { name: 'Balanced' })).toHaveFocus());
  });

  it('works as a radio group from the keyboard, and compares every number with the plan now', async () => {
    const input = testInput();
    const schedule = testSchedule();
    renderWithPlan(<StudyScreen state={{ input, schedule } as never} />, input, schedule);
    const balanced = await screen.findByRole('radio', { name: 'Balanced' });
    expect(balanced).toHaveAttribute('tabindex', '0');
    expect(screen.getByRole('radio', { name: 'Spaced practice' })).toHaveAttribute('tabindex', '-1');
    fireEvent.keyDown(balanced, { key: 'ArrowRight' }); // wraps to the first method
    const spaced = screen.getByRole('radio', { name: 'Spaced practice' });
    expect(spaced).toHaveAttribute('aria-checked', 'true');
    expect(spaced).toHaveFocus();
    expect(spaced).toHaveAccessibleDescription(/Strong evidence\. Little and often/);
    expect(screen.queryAllByText('Same as now').length + screen.queryAllByText('→').length).toBe(4); // every number compared
    expect(screen.getByText('Whole term')).toBeInTheDocument();
  });
});

describe('Templates', () => {
  it('picks a template, tunes the longest day, uses it, and can undo', async () => {
    const input = testInput();
    const schedule = testSchedule();
    renderWithPlan(<StudyScreen state={{ input, schedule } as never} />, input, schedule);
    fireEvent.click(await screen.findByRole('button', { name: 'Templates' }));
    fireEvent.click(screen.getByRole('button', { name: /Night owl/ }));
    expect(screen.getByRole('heading', { name: 'What is the longest study day you want?' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '4 hours' }));
    expect(screen.getByRole('heading', { name: 'Use this setup?' })).toBeInTheDocument();
    expect(screen.getByText(/up to 4 hours a day/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Use this setup' }));
    expect(getStudyMethod()).toBe('interleaved');
    expect(app.current?.state?.input.profile.maxFlexHoursPerDay).toBe(4);
    expect(app.current?.state?.input.profile.preferredStudyStart).not.toBe(input.profile.preferredStudyStart);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(getStudyMethod()).toBe('balanced');
    expect(app.current?.state?.input.profile.maxFlexHoursPerDay).toBe(input.profile.maxFlexHoursPerDay);
  });
});

describe('Your routine', () => {
  it('plans gym time and a study window around it, and can undo', async () => {
    const input = testInput();
    const schedule = testSchedule();
    renderWithPlan(<RoutineCard state={{ input, schedule } as never} />, input, schedule);
    const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
    await screen.findByRole('heading', { name: 'Gym or sport?' });
    expect(screen.queryByRole('heading', { name: 'When do you study best?' })).not.toBeInTheDocument(); // one at a time
    press('2 a week');
    press('Next'); // keep the training time
    press('Mornings');
    press('Next'); // keep the applications
    press('Use this routine');
    const after = app.current?.state?.input;
    expect(after?.protectedBlocks.filter((p) => p.label === 'Gym')).toHaveLength(2);
    expect(after?.profile.preferredStudyEnd).toBe('15:00');
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(app.current?.state?.input.protectedBlocks).toEqual(input.protectedBlocks);
  });
});
