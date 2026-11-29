import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Courses } from '../../../pages/Courses';
import { Progress } from '../../../pages/Progress';
import { app, renderWithPlan, testInput, testSchedule } from '../../week/__tests__/weekFixture';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-20T16:00:00Z'));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('Courses and Progress', () => {
  it('keeps deadlines and the course-by-course list off Progress', async () => {
    renderWithPlan(<Progress />, testInput(), testSchedule());
    expect(await screen.findByRole('heading', { name: /How you.re getting on/ })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Due soon' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'By course' })).not.toBeInTheDocument();
  });

  it('offers more prep time on Courses for a course under its target, and undoes it', async () => {
    const input = testInput();
    const first = input.courses[0];
    first.targetBand = 'A';
    first.difficulty = 'normal';
    first.deliverables = [
      { id: 'q1', courseId: first.id, title: 'Quiz 1', type: 'quiz', due: '2026-10-01T18:00:00Z', weightPct: 20, status: 'scheduled' },
      { id: 'm1', courseId: first.id, title: 'Midterm', type: 'midterm', due: '2026-10-29T18:00:00Z', weightPct: 30, status: 'scheduled' },
    ];
    input.grades = [{ deliverableId: 'q1', scorePct: 60 }] as never;
    renderWithPlan(<Courses />, input, testSchedule());
    const region = await screen.findByRole('region', { name: 'What your marks say' });
    expect(region).toHaveTextContent(`${first.code}: 60% so far, aiming for 85%`);
    fireEvent.click(within(region).getByRole('button', { name: new RegExp(`Plan more time for ${first.code}`) }));
    expect(app.current?.state?.input.courses[0].difficulty).toBe('hard');
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(app.current?.state?.input.courses[0].difficulty).toBe(first.difficulty);
  });
});
