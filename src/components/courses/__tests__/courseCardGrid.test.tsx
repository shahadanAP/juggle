import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { testInput } from '../../week/__tests__/weekFixture';
import { CourseCardGrid } from '../CourseCardGrid';

afterEach(cleanup);

describe('CourseCardGrid', () => {
  it('shows one plain card per course', () => {
    const input = testInput();
    render(<CourseCardGrid input={input} schedule={null} onOpen={() => {}} />);
    expect(screen.getByText(input.courses[0].code)).toBeInTheDocument();
  });

  it('calls onOpen with the course id when a card is clicked', () => {
    const input = testInput();
    const onOpen = vi.fn();
    render(<CourseCardGrid input={input} schedule={null} onOpen={onOpen} />);
    fireEvent.click(screen.getByText(input.courses[0].code));
    expect(onOpen).toHaveBeenCalledWith(input.courses[0].id);
  });

  it('shows an empty state with no courses', () => {
    const input = testInput();
    input.courses = [];
    render(<CourseCardGrid input={input} schedule={null} onOpen={() => {}} />);
    expect(screen.getByText('No courses yet')).toBeInTheDocument();
  });

  it('shows a done-so-far percentage once there is planned and done study time', () => {
    const input = testInput();
    const course = input.courses[0];
    course.deliverables = [{ id: 'mid', courseId: course.id, title: 'Midterm', type: 'midterm', due: '2026-10-22T18:00:00Z', weightPct: 30, status: 'scheduled' }];
    const schedule = {
      blocks: [
        { id: 'b1', taskId: 'prep:mid', title: 'Midterm prep', kind: 'study' as const, start: '2026-10-19T14:00:00Z', end: '2026-10-19T16:00:00Z', pinned: false, done: true },
      ],
      unplaced: [],
      options: [],
    };
    render(<CourseCardGrid input={input} schedule={schedule} onOpen={() => {}} />);
    expect(screen.getByText(/%/)).toBeInTheDocument();
  });
});
