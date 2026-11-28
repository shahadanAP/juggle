import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Progress } from '../../../pages/Progress';
import { renderWithPlan, testInput, testSchedule } from '../../week/__tests__/weekFixture';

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
});
