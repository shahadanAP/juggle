import { describe, expect, it } from 'vitest';
import { DEFAULT_CUTOFFS } from '../../../logic/gradePlan';
import type { Course, Deliverable, GradeEntry } from '../../../types';
import { finalNeed, finalNeedLine, finalNeedTile, leftLabel, upcomingExamNeed } from '../finalNeed';

const item = (id: string, weightPct: number, extra: Partial<Deliverable> = {}): Deliverable => ({
  id,
  courseId: 'c1',
  title: id,
  type: 'assignment',
  due: null,
  weightPct,
  status: 'scheduled',
  ...extra,
});
const course = (deliverables: Deliverable[], targetBand: Course['targetBand'] = 'A'): Course => ({
  id: 'c1',
  code: 'FNCE 341',
  name: 'Finance',
  credits: 3,
  difficulty: 'normal',
  targetBand,
  classMeetings: [],
  deliverables,
});
const final = item('final', 40, { title: 'Final exam', type: 'final', due: '2026-12-10T17:00:00Z' });
const base = () => course([item('a1', 30), item('mid', 30, { type: 'midterm', title: 'Midterm' }), final]);
const marks = (...pairs: [string, number][]): GradeEntry[] => pairs.map(([deliverableId, scorePct]) => ({ deliverableId, scorePct }));

describe('finalNeed', () => {
  it('works out what the target needs on the final, for every band', () => {
    // 60 weight graded at 80 → 48 points; A (85) needs (85 - 48) / 40 = 92.5%.
    const need = finalNeed(base(), marks(['a1', 80], ['mid', 80]), DEFAULT_CUTOFFS);
    expect(need.kind).toBe('needed');
    if (need.kind !== 'needed') return;
    expect(need.pct).toBeCloseTo(92.5);
    expect(need.remainingWeight).toBe(40);
    expect(need.items.map((d) => d.id)).toEqual(['final']);
    expect(need.bands.map((b) => [b.band, b.kind, Math.round(b.pct * 10) / 10])).toEqual([
      ['A', 'needed', 92.5],
      ['B', 'needed', 67.5],
      ['C', 'needed', 42.5],
    ]);
    expect(finalNeedLine(base(), need)).toBe('To get an A in FNCE 341 you need 92.5% on the final (40% of your grade).');
  });

  it('says a band is secured when the marks already reach it', () => {
    // 90 of 100 is in at full marks, so even 0 on the final keeps a C (65).
    const c = course([item('a1', 45), item('mid', 45), { ...final, weightPct: 10 }], 'C');
    const need = finalNeed(c, marks(['a1', 100], ['mid', 100]), DEFAULT_CUTOFFS);
    expect(need.kind).toBe('secured');
    expect(finalNeedLine(c, need)).toBe('Your C in FNCE 341 is already secured, whatever happens on the final.');
  });

  it('says when the target is out of reach and offers the best band that is not', () => {
    const need = finalNeed(base(), marks(['a1', 50], ['mid', 60]), DEFAULT_CUTOFFS);
    expect(need.kind).toBe('out_of_reach');
    if (need.kind !== 'out_of_reach') return;
    // 33 points; A needs 130%, B needs 105%, C needs 80%.
    expect(need.fallback?.band).toBe('C');
    expect(need.bestPct).toBeCloseTo(73);
    expect(finalNeedLine(base(), need)).toBe("An A in FNCE 341 isn't reachable now, even with 100% on the final. A C is: it needs 80%.");
  });

  it('has no fallback when nothing is reachable', () => {
    const need = finalNeed(base(), marks(['a1', 0], ['mid', 0]), DEFAULT_CUTOFFS);
    expect(need.kind === 'out_of_reach' && need.fallback).toBeNull();
    expect(finalNeedLine(base(), need)).toContain('100% on the final would bring you to 40%');
  });

  it('asks for marks when none are in yet', () => {
    const need = finalNeed(base(), [], DEFAULT_CUTOFFS);
    expect(need.kind).toBe('no_marks');
    expect(finalNeedLine(base(), need)).toBe("Enter your marks so far to see what FNCE 341 needs on what's left. With none in yet, an A needs 85% on average.");
  });

  it('handles a course with no weighted items, or one fully graded', () => {
    expect(finalNeed(course([item('x', 0)]), [], DEFAULT_CUTOFFS).kind).toBe('empty');
    const done = finalNeed(base(), marks(['a1', 80], ['mid', 80], ['final', 90]), DEFAULT_CUTOFFS);
    expect(done).toEqual({ kind: 'complete', finalPct: 84 });
  });

  it('measures against the weight listed when weights do not add up to 100', () => {
    // 50 + 25 = 75 total; 50 graded at 80 → 40 of 75; A needs (0.85·75 − 40) / 25 = 95%.
    const c = course([item('a1', 50), item('final', 25, { type: 'final', title: 'Final' })]);
    const need = finalNeed(c, marks(['a1', 80]), DEFAULT_CUTOFFS);
    expect(need.kind === 'needed' && need.pct).toBeCloseTo(95);
    expect(need.kind === 'needed' && need.remainingWeight).toBeCloseTo(33.3);
  });

  it("counts a group item at its full weight, whatever the student's share of the work", () => {
    const c = course([item('proj', 60, { userSharePct: 25 }), final]);
    const need = finalNeed(c, marks(['proj', 90]), DEFAULT_CUTOFFS);
    // (85·100 − 60·90) / 40 = 77.5
    expect(need.kind === 'needed' && need.pct).toBeCloseTo(77.5);
  });

  it('lets a bonus item push a band to secured', () => {
    // 60 + 10 bonus + 40 final = 110 listed; full marks on 70 of it reach C (65% of 110 = 71.5)? Not quite:
    // 70 points of 110 is 63.6%, so C needs (71.5 − 70) / 40 = 3.75%, and B/A stay "needed".
    const c = course([item('a1', 60), item('bonus', 10), final]);
    const need = finalNeed(c, marks(['a1', 100], ['bonus', 100]), DEFAULT_CUTOFFS);
    expect(need.kind === 'needed' && need.bands.find((b) => b.band === 'C')?.pct).toBeCloseTo(3.75);
    const more = finalNeed(c, marks(['a1', 100], ['bonus', 100]), { A: 85, B: 75, C: 60 });
    expect(more.kind === 'needed' && more.bands.find((b) => b.band === 'C')?.kind).toBe('secured');
  });

  it("uses the student's own cut-offs", () => {
    const need = finalNeed(base(), marks(['a1', 80], ['mid', 80]), { A: 90, B: 80, C: 70 });
    expect(need.kind).toBe('out_of_reach');
    expect(need.kind === 'out_of_reach' && need.pct).toBeCloseTo(105);
  });

  it('names several open items as what is left, on average', () => {
    const need = finalNeed(base(), marks(['a1', 80]), DEFAULT_CUTOFFS);
    expect(need.kind === 'needed' && leftLabel(need.items)).toBe("what's left");
    expect(finalNeedLine(base(), need)).toContain("on what's left (70% of your grade)");
  });

  it('keeps a long title as it is', () => {
    expect(leftLabel([item('p', 10, { title: 'Project 2' })])).toBe('Project 2');
    expect(leftLabel([item('f', 10, { type: 'final', title: 'Final exam' })])).toBe('the final');
    expect(leftLabel([item('f', 10, { type: 'final', title: 'Cumulative final written exam' })])).toBe('Cumulative final written exam');
  });
});

describe('upcomingExamNeed (Home tile)', () => {
  const tz = 'America/Edmonton';
  const g = marks(['a1', 80], ['mid', 80]);

  it('shows the final when it is within 21 days', () => {
    const found = upcomingExamNeed([base()], g, () => DEFAULT_CUTOFFS, '2026-11-25', tz);
    expect(found?.line).toBe('FNCE 341 final: you need 92.5% for an A');
  });

  it('stays quiet when the exam is further out, already marked, or the course has no marks', () => {
    expect(upcomingExamNeed([base()], g, () => DEFAULT_CUTOFFS, '2026-11-01', tz)).toBeNull();
    expect(upcomingExamNeed([base()], [...g, { deliverableId: 'final', scorePct: 70 }], () => DEFAULT_CUTOFFS, '2026-11-25', tz)).toBeNull();
    expect(upcomingExamNeed([base()], [], () => DEFAULT_CUTOFFS, '2026-11-25', tz)).toBeNull();
  });

  it('words a secured or out-of-reach target calmly', () => {
    const safe = course([item('a1', 45), item('mid', 45), { ...final, weightPct: 10 }]);
    expect(finalNeedTile(safe, final, finalNeed(safe, marks(['a1', 100], ['mid', 100]), DEFAULT_CUTOFFS))).toBe('FNCE 341 final: your A is already secured');
    const c = base();
    expect(finalNeedTile(c, final, finalNeed(c, marks(['a1', 50], ['mid', 60]), DEFAULT_CUTOFFS))).toBe('FNCE 341 final: an A is out of reach, a C needs 80%');
  });
});
