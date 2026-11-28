import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/supabase', () => ({ supabase: null }));
vi.mock('../../lib/engine', () => ({
  engineReady: () => Promise.resolve(),
  reportPreviewUse: vi.fn(),
  isNotImplemented: (err: unknown) => err instanceof Error && err.message.startsWith('not implemented'),
  buildPlanSchedule: vi.fn(),
  rebalance: vi.fn(),
}));
vi.mock('../../lib/api', () => ({ explainStream: vi.fn() }));

import { renderWithPlan, testInput, testSchedule } from '../../components/week/__tests__/weekFixture';
import { Courses } from '../Courses';

afterEach(cleanup);

describe('Courses', () => {
  it('shows a card per course, then opens a course on click', async () => {
    const input = testInput();
    renderWithPlan(<Courses />, input, testSchedule(), '/courses');
    expect(await screen.findByText('Each course, at a glance')).toBeInTheDocument();
    fireEvent.click(screen.getByText(input.courses[0].code));
    expect(await screen.findByText('Every deliverable this term')).toBeInTheDocument();
    fireEvent.click(screen.getByText('All courses'));
    expect(await screen.findByText('Each course, at a glance')).toBeInTheDocument();
  });
});
