import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { testInput } from '../../week/__tests__/weekFixture';
import { CourseDetail } from '../CourseDetail';

afterEach(cleanup);

describe('CourseDetail', () => {
  it('lists every deliverable for the course, with prep hours from the schedule', () => {
    const input = testInput();
    const course = input.courses[0];
    course.deliverables = [
      { id: 'a1', courseId: course.id, title: 'Assignment 1', type: 'assignment', due: '2026-10-01T18:00:00Z', weightPct: 20, status: 'done' },
      { id: 'mid', courseId: course.id, title: 'Midterm', type: 'midterm', due: '2026-10-22T18:00:00Z', weightPct: 30, status: 'scheduled' },
    ];
    const schedule = {
      blocks: [{ id: 'b1', taskId: 'prep:mid', title: 'Midterm prep', kind: 'study' as const, start: '2026-10-19T14:00:00Z', end: '2026-10-19T16:00:00Z', pinned: false, done: false }],
      unplaced: [],
      options: [],
    };
    render(<CourseDetail input={input} schedule={schedule} course={course} onClose={() => {}} />);
    const list = within(screen.getByRole('list'));
    expect(list.getByText('Assignment 1')).toBeInTheDocument();
    expect(list.getByText('Midterm')).toBeInTheDocument();
    expect(list.getByText('2 h planned')).toBeInTheDocument();
  });

  it('calls onClose from the back control', () => {
    const input = testInput();
    const onClose = vi.fn();
    render(<CourseDetail input={input} schedule={null} course={input.courses[0]} onClose={onClose} />);
    fireEvent.click(screen.getByText('All courses'));
    expect(onClose).toHaveBeenCalled();
  });

  it('says there is nothing yet when a course has no deliverables', () => {
    const input = testInput();
    input.courses[0].deliverables = [];
    render(<CourseDetail input={input} schedule={null} course={input.courses[0]} onClose={() => {}} />);
    expect(screen.getByText(/No graded items yet/)).toBeInTheDocument();
  });
});
