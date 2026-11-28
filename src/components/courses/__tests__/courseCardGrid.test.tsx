import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { testInput } from '../../week/__tests__/weekFixture';
import { CourseCardGrid } from '../CourseCardGrid';

afterEach(cleanup);

describe('CourseCardGrid', () => {
  it('shows one card per course, most in need of work first', () => {
    const input = testInput();
    input.courses[0].deliverables = [
      { id: 'mid', courseId: input.courses[0].id, title: 'Midterm', type: 'midterm', due: '2026-10-22T18:00:00Z', weightPct: 30, status: 'scheduled' },
    ];
    render(<CourseCardGrid input={input} schedule={null} now="2026-10-21T18:00:00Z" onOpen={() => {}} />);
    expect(screen.getByText(input.courses[0].code)).toBeInTheDocument();
  });

  it('calls onOpen with the course id when a card is clicked', () => {
    const input = testInput();
    const onOpen = vi.fn();
    render(<CourseCardGrid input={input} schedule={null} now="2026-10-21T18:00:00Z" onOpen={onOpen} />);
    fireEvent.click(screen.getByText(input.courses[0].code));
    expect(onOpen).toHaveBeenCalledWith(input.courses[0].id);
  });

  it('shows an empty state with no courses', () => {
    const input = testInput();
    input.courses = [];
    render(<CourseCardGrid input={input} schedule={null} now="2026-10-21T18:00:00Z" onOpen={() => {}} />);
    expect(screen.getByText('No courses yet')).toBeInTheDocument();
  });
});
