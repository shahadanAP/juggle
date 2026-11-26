import { describe, expect, it } from 'vitest';
import type { Course } from '../../types';
import { courseColor, courseIdForTask } from '../courseColor';

const course = (id: string, deliverables: string[] = []) =>
  ({ id, deliverables: deliverables.map((d) => ({ id: d })) }) as unknown as Course;

describe('course colours', () => {
  it('follow course order and wrap around', () => {
    const cs = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => course(id));
    expect(courseColor('a', cs)).toBe('sky');
    expect(courseColor('b', cs)).toBe('coral');
    expect(courseColor('f', cs)).toBe('sky');
    expect(courseColor('zz', cs)).toBe('sky');
  });

  it('find the course behind a task id', () => {
    const cs = [course('c1', ['mid']), course('c2', ['fin'])];
    expect(courseIdForTask('prep:fin#2', cs)).toBe('c2');
    expect(courseIdForTask('carry:prep:mid#1', cs)).toBe('c1');
    expect(courseIdForTask('carry:carry:prep:mid#1#2', cs)).toBe('c1');
    expect(courseIdForTask('upkeep:c1:2026-10-19#1', cs)).toBe('c1');
    expect(courseIdForTask('app:rbc#1', cs)).toBeNull();
  });
});
