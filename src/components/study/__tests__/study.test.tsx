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

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(getStudyMethod()).toBe('balanced');
    expect(app.current?.state?.schedule?.blocks).toEqual(schedule.blocks);
  });
});

describe('Your routine', () => {
  it('plans gym time and a study window around it, and can undo', async () => {
    const input = testInput();
    const schedule = testSchedule();
    renderWithPlan(<RoutineCard state={{ input, schedule } as never} />, input, schedule);
    fireEvent.click(await screen.findByRole('radio', { name: '2 a week' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Mornings' }));
    fireEvent.click(screen.getByRole('button', { name: 'Use this routine' }));
    const after = app.current?.state?.input;
    expect(after?.protectedBlocks.filter((p) => p.label === 'Gym')).toHaveLength(2);
    expect(after?.profile.preferredStudyEnd).toBe('15:00');
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(app.current?.state?.input.protectedBlocks).toEqual(input.protectedBlocks);
  });
});
