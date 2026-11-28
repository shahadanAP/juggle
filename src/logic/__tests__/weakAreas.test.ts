import { describe, expect, it } from 'vitest';
import { planMoreTime, weakAreas } from '../weakAreas';
import { course, deliverable, student } from './fixtures';

const d = (id: string, courseId: string, type: 'quiz' | 'midterm', w: number) => deliverable({ id, courseId, type, weightPct: w, title: id });

describe('weakAreas', () => {
  const input = student({
    courses: [
      course({ id: 'a', code: 'AAAA 100', targetBand: 'A', deliverables: [d('a1', 'a', 'quiz', 10), d('a2', 'a', 'midterm', 30), d('a3', 'a', 'quiz', 60)] }),
      course({ id: 'b', code: 'BBBB 200', targetBand: 'B', deliverables: [d('b1', 'b', 'quiz', 50)] }),
      course({ id: 'c', code: 'CCCC 300', targetBand: 'B', deliverables: [d('c1', 'c', 'quiz', 50)] }),
    ],
    grades: [
      { deliverableId: 'a1', scorePct: 95 },
      { deliverableId: 'a2', scorePct: 60 },
      { deliverableId: 'b1', scorePct: 74 }, // 1 under, inside the margin
    ] as never,
  });

  it('lists only courses clearly under target, with the weakest kind of work', () => {
    const weak = weakAreas(input);
    expect(weak.map((w) => w.course.code)).toEqual(['AAAA 100']);
    expect(weak[0].weakest).toMatchObject({ type: 'midterm', avgPct: 60 });
    expect(weak[0].gap).toBeGreaterThan(2);
    expect(weak[0].canRaise).toBe(true);
  });
  it('plans one step more time, and no further than hard', () => {
    const more = planMoreTime(input, 'a');
    expect(more.courses[0].difficulty).toBe('hard');
    expect(more.courses[1]).toBe(input.courses[1]);
    expect(planMoreTime(more, 'a').courses[0].difficulty).toBe('hard');
    expect(input.courses[0].difficulty).toBe('normal');
  });
  it('says nothing before any mark', () => {
    expect(weakAreas({ ...input, grades: [] })).toEqual([]);
  });
});
