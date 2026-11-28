import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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

describe('Progress by course', () => {
  it('ranks every course, says which needs the most work, and keeps deadlines off Progress', async () => {
    const input = testInput();
    renderWithPlan(<Progress />, input, testSchedule());
    expect(await screen.findByRole('heading', { name: /How you.re getting on/ })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Due soon' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'By course' }));
    const list = screen.getByRole('list', { name: 'Courses, most work first' });
    expect(within(list).getAllByRole('listitem').length).toBe(input.courses.length);
    expect(screen.getByRole('heading', { name: 'Course by course' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Overview' }));
    expect(screen.queryByRole('list', { name: 'Courses, most work first' })).not.toBeInTheDocument();
  });

  it('offers more prep time for a course under its target, and undoes it', async () => {
    const input = testInput();
    const first = input.courses[0];
    first.targetBand = 'A';
    first.difficulty = 'normal';
    first.deliverables = [
      { id: 'q1', courseId: first.id, title: 'Quiz 1', type: 'quiz', due: '2026-10-01T18:00:00Z', weightPct: 20, status: 'scheduled' },
      { id: 'm1', courseId: first.id, title: 'Midterm', type: 'midterm', due: '2026-10-29T18:00:00Z', weightPct: 30, status: 'scheduled' },
    ];
    input.grades = [{ deliverableId: 'q1', scorePct: 60 }] as never;
    renderWithPlan(<Progress />, input, testSchedule());
    fireEvent.click(await screen.findByRole('button', { name: 'By course' }));
    const region = screen.getByRole('region', { name: 'What your marks say' });
    expect(region).toHaveTextContent(`${first.code}: 60% so far, aiming for 85%`);
    fireEvent.click(within(region).getByRole('button', { name: new RegExp(`Plan more time for ${first.code}`) }));
    expect(app.current?.state?.input.courses[0].difficulty).toBe('hard');
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(app.current?.state?.input.courses[0].difficulty).toBe(first.difficulty);
  });
});
