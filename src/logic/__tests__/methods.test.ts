import { describe, expect, it } from 'vitest';
import type { PlanBlock, ScheduleResult } from '../../types/index.js';
import { buildSchedule } from '../full.js';
import { crowdsGroup, STUDY_RULES, type StudyMethodId } from '../methods.js';
import { instantMs, localDateOf } from '../time.js';
import { course, deliverable, student, ZONE } from './fixtures.js';

const FROM = '2026-10-12T06:00:00Z'; // Mon Oct 12, 00:00
const two = student({
  courses: [
    course({ id: 'c1', code: 'FNCE 341', credits: 0, deliverables: [deliverable()] }),
    course({ id: 'c2', code: 'ACCT 323', credits: 0, deliverables: [deliverable({ id: 'd2', courseId: 'c2' })] }),
  ],
});
const plan = (method: StudyMethodId): ScheduleResult => buildSchedule(two, { from: FROM, method: STUDY_RULES[method] });
const hours = (r: ScheduleResult) => r.blocks.reduce((sum, b) => sum + (instantMs(b.end) - instantMs(b.start)) / 3_600_000, 0);
const mostPerDay = (blocks: PlanBlock[]) => {
  const n = new Map<string, number>();
  for (const b of blocks) {
    const key = `${b.taskId}|${localDateOf(b.start, ZONE)}`;
    n.set(key, (n.get(key) ?? 0) + 1);
  }
  return Math.max(...n.values());
};

describe('study methods', () => {
  it('balanced is a realistic day with catch-up, and nothing else', () => {
    expect(plan('balanced')).toEqual(buildSchedule(two, { from: FROM, catchUp: true, realistic: true }));
  });

  it('never plans fewer hours than the balanced plan, whatever the method', () => {
    for (const id of Object.keys(STUDY_RULES) as StudyMethodId[]) {
      expect(hours(plan(id)), id).toBeCloseTo(hours(plan('balanced')), 5);
      expect(plan(id).unplaced, id).toEqual([]);
    }
  });

  it('spaced practice gives each task at most one session a day', () => {
    expect(mostPerDay(plan('spaced').blocks)).toBe(1);
  });

  it('interleaving keeps sessions of one course apart', () => {
    const { blocks } = plan('interleaved');
    for (const b of blocks) {
      const span = { startMs: instantMs(b.start), endMs: instantMs(b.end) };
      expect(crowdsGroup(two, blocks.filter((o) => o.id !== b.id), b.taskId, span), b.id).toBe(false);
    }
  });

  it('retrieval practice starts exam prep with self-quizzes and ends with practice tests', () => {
    const titles = plan('retrieval').blocks.filter((b) => b.taskId === 'prep:d1').map((b) => b.title);
    expect(titles[0]).toMatch(/self-quiz$/);
    expect(titles.at(-1)).toMatch(/practice test$/);
  });

  it('pomodoro uses hour sessions named by their 25-minute rounds', () => {
    const { blocks } = plan('pomodoro');
    expect(Math.max(...blocks.map((b) => instantMs(b.end) - instantMs(b.start)))).toBe(60 * 60_000);
    expect(blocks[0].title).toMatch(/× 25 min$/);
  });

  it('keeps the names of sessions that were already planned', () => {
    const first = plan('balanced');
    const kept = buildSchedule(two, { from: FROM, method: STUDY_RULES.retrieval, locked: [first.blocks[0]] });
    expect(kept.blocks.find((b) => b.id === first.blocks[0].id)?.title).toBe(first.blocks[0].title);
  });
});
