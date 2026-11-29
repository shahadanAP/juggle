import { describe, expect, it } from 'vitest';
import priya from '../../../../seed/priya.json';
import { buildPlanSchedule } from '../../../lib/engine';
import type { PlannerInput } from '../../../types';
import { applyEdit, LOCKED, scopeOf, validateEdit, valuesOf } from '../editItemModel';
import { itemsForWeek } from '../weekModel';

const input = ((priya as { input?: PlannerInput }).input ?? priya) as PlannerInput;
const tz = 'America/Edmonton';
const now = '2026-11-27T20:00:00Z';
const schedule = buildPlanSchedule(input, { from: now });
const items = itemsForWeek(input, schedule, '2026-11-23');

describe('editing calendar items', () => {
  it('locks only classes', () => {
    expect([...LOCKED]).toEqual(['class']);
  });

  it('moves one class meeting for every week, and says so', () => {
    const cls = items.find((i) => i.kind === 'class')!;
    expect(scopeOf(cls, tz)).toMatch(/every \w+day for the rest of the term/);
    const v = { ...valuesOf(cls, tz), start: '07:00', end: '08:00' };
    const { input: next } = applyEdit(input, schedule, cls, v, tz, now);
    const [, courseId, index] = cls.id.split(':');
    const meeting = next.courses.find((c) => c.id === courseId)!.classMeetings[Number(index)];
    expect(meeting).toMatchObject({ start: '07:00', end: '08:00' });
  });

  it('checks times', () => {
    const cls = items.find((i) => i.kind === 'class')!;
    expect(validateEdit(cls, { ...valuesOf(cls, tz), end: '06:00', start: '07:00' }).end).toBeTruthy();
  });
});
