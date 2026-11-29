import { describe, expect, it } from 'vitest';
import { buildSchedule, weeklyCapacity } from '../index.js';
import { busyTimes, overlaps } from '../busy.js';
import { EXAM_SITTING_MIN, examSittings } from '../exams.js';
import { instantMs } from '../time.js';
import { course, deliverable, student } from './fixtures.js';

const EXAM = '2026-10-29T21:00:00Z'; // Thu Oct 29, 3 pm local: a free afternoon for the default student
const sitting = { startMs: instantMs(EXAM), endMs: instantMs(EXAM) + EXAM_SITTING_MIN * 60_000 };

function withExam(type: 'midterm' | 'final' | 'quiz' | 'assignment') {
  return student({ courses: [course({ deliverables: [deliverable({ id: 'exam', type, due: EXAM })] })] });
}

describe('exam sittings', () => {
  it('treats midterms and finals as two hours in the exam room, not quizzes or assignments', () => {
    for (const type of ['midterm', 'final'] as const) {
      expect(examSittings(withExam(type))).toEqual([sitting]);
      expect(busyTimes(withExam(type), '2026-10-29', '2026-10-29').some((b) => overlaps(b, sitting))).toBe(true);
    }
    for (const type of ['quiz', 'assignment'] as const) expect(examSittings(withExam(type))).toEqual([]);
    expect(examSittings(student({ courses: [course({ deliverables: [deliverable({ due: EXAM, status: 'done' })] })] }))).toEqual([]);
  });

  it("takes the sitting out of the week's free time", () => {
    expect(weeklyCapacity(withExam('midterm'), '2026-10-26')).toBeCloseTo(weeklyCapacity(withExam('quiz'), '2026-10-26') - 2 * 0.9, 6);
  });

  it("never places study inside a sitting, and the exam's own prep ends before it starts", () => {
    // Study only 3 – 5 pm, so the exam afternoon is the most tempting slot for the Friday case report.
    const base = student();
    const input = student({
      profile: { ...base.profile, preferredStudyStart: '15:00', preferredStudyEnd: '17:00' },
      courses: [
        course({
          deliverables: [
            deliverable({ id: 'exam', due: EXAM }),
            deliverable({ id: 'case', courseId: 'c1', type: 'case_report', title: 'Case', due: '2026-10-30T23:00:00Z' }),
          ],
        }),
      ],
    });
    const { blocks } = buildSchedule(input, { from: '2026-10-19T06:00:00Z' });
    expect(blocks.length).toBeGreaterThan(0);
    for (const b of blocks) expect(overlaps({ startMs: instantMs(b.start), endMs: instantMs(b.end) }, sitting)).toBe(false);
    const prep = blocks.filter((b) => b.taskId.includes('exam'));
    expect(prep.length).toBeGreaterThan(0);
    for (const b of prep) expect(instantMs(b.end)).toBeLessThanOrEqual(sitting.startMs);
  });
});
