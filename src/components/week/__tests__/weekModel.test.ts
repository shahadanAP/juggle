import { describe, expect, it } from 'vitest';
import { buildChange, rosterPrefill, validate, valuesFromChange } from '../changeForms';
import { defaultWeek, itemsByDay, itemsForWeek, semesterWeeks, shiftsForWeek, weekNumberOf } from '../weekModel';
import { diffLines, unchangedLine } from '../weekText';
import { TZ, movedResult, testInput, testSchedule } from './weekFixture';

describe('weekModel', () => {
  const input = testInput();

  it('lists semester weeks and numbers them', () => {
    const weeks = semesterWeeks(input);
    expect(weeks[0]).toBe('2026-09-07');
    expect(weeks.at(-1)).toBe('2026-12-14');
    expect(weekNumberOf(input, '2026-10-19')).toBe(7);
  });

  it('opens on this week, clamped to the semester', () => {
    expect(defaultWeek(input, '2026-10-21')).toBe('2026-10-19');
    expect(defaultWeek(input, '2026-08-01')).toBe('2026-09-07');
    expect(defaultWeek(input, '2027-01-10')).toBe('2026-12-14');
  });

  it('has no classes in break weeks, but keeps shifts and protected time', () => {
    const items = itemsForWeek(input, null, '2026-11-09');
    expect(items.some((i) => i.kind === 'class')).toBe(false);
    expect(items.some((i) => i.kind === 'shift')).toBe(true);
    expect(items.some((i) => i.kind === 'protected')).toBe(true);
  });

  it('runs biweekly classes only in odd weeks', () => {
    const classes = (ws: string) => itemsForWeek(input, null, ws).filter((i) => i.kind === 'class');
    expect(classes('2026-10-19')).toHaveLength(2); // week 7: Monday lecture + Wednesday lab
    expect(classes('2026-10-26')).toHaveLength(1); // week 8: lecture only
  });

  it('shows a block-week class only on its own dates, never in the weeks after', () => {
    const course = input.courses[0];
    const slots = (['MON', 'TUE', 'WED', 'THU', 'FRI'] as const).map((day) => ({ day, start: '09:00', end: '17:00', from: '2026-09-07', until: '2026-09-11' }));
    const withBlock = { ...input, courses: [{ ...course, id: 'course:block', code: 'GERM 357', classMeetings: slots }] };
    const classes = (ws: string) => itemsForWeek(withBlock, null, ws).filter((i) => i.kind === 'class');
    expect(classes('2026-09-07')).toHaveLength(5);
    for (const ws of semesterWeeks(withBlock).slice(1)) expect(classes(ws)).toHaveLength(0);
  });

  it('uses confirmed shifts when the week has any, else the usual week as estimates (DST-safe)', () => {
    expect(shiftsForWeek(input, '2026-10-26')).toEqual([
      { jobLabel: 'Cafe', offCampus: true, start: '2026-10-27T23:00:00Z', end: '2026-10-28T03:00:00Z', confirmed: true },
    ]);
    // Week of Nov 2: after DST ends, 5 pm local is 00:00Z.
    const est = shiftsForWeek(input, '2026-11-02');
    expect(est.every((s) => !s.confirmed)).toBe(true);
    expect(est[0].start).toBe('2026-11-04T00:00:00Z');
  });

  it('groups items into 7 days in the local zone', () => {
    const days = itemsByDay(itemsForWeek(input, testSchedule(), '2026-10-19'), '2026-10-19', TZ);
    expect(days.map((d) => d.date)).toEqual(['2026-10-19', '2026-10-20', '2026-10-21', '2026-10-22', '2026-10-23', '2026-10-24', '2026-10-25']);
    expect(days[3].items.map((i) => i.title)).toEqual(['FNCE 341 midterm prep', 'Dentist']);
  });
});

describe('changeForms', () => {
  const input = testInput();

  it('round-trips each change through form values', () => {
    const roster = buildChange({ kind: 'confirm_week_shifts', values: rosterPrefill(input, '2026-10-19') }, input);
    const changes = [
      buildChange({ kind: 'add_event', values: { title: 'Interview', date: '2026-10-22', start: '14:00', end: '15:00' } }, input),
      buildChange({ kind: 'remove_event', values: { eventId: 'e1' } }, input),
      buildChange({ kind: 'add_shift', values: { jobLabel: 'Cafe', newJob: '', date: '2026-10-23', start: '17:00', end: '21:00', offCampus: true } }, input),
      roster,
    ];
    for (const c of changes) {
      const form = valuesFromChange(c, input)!;
      expect(validate(form, input)).toEqual({});
      expect(buildChange(form, input)).toEqual(c);
    }
    expect(roster.type === 'confirm_week_shifts' && roster.shifts.map((s) => s.id)).toEqual(['roster-2026-10-20-1700', 'roster-2026-10-24-1000']);
  });

  it('rejects an empty roster, a day outside the week and a removed event', () => {
    expect(validate({ kind: 'confirm_week_shifts', values: { weekStart: '2026-10-19', rows: [] } }, input).rows).toBeTruthy();
    const errs = validate(
      { kind: 'confirm_week_shifts', values: { weekStart: '2026-10-19', rows: [{ key: 'k', date: '2026-10-30', start: '09:00', end: '10:00', jobLabel: 'Cafe', offCampus: true }] } },
      input,
    );
    expect(errs['rows.0.date']).toBe('Pick a day in this week.');
    expect(validate({ kind: 'remove_event', values: { eventId: 'gone' } }, input).eventId).toBeTruthy();
  });
});

describe('diff and drafts', () => {
  it('writes diff lines and the unchanged protected line', () => {
    const input = testInput();
    expect(diffLines(movedResult(), input)).toEqual([
      {
        tag: 'MOVED',
        key: 'm:prep:fnce#1',
        text: 'FNCE 341 midterm prep · Thu 2 pm → Sat 9 am',
        title: 'FNCE 341 midterm prep',
        from: 'Thu 2 pm',
        to: 'Sat 9 am',
      },
    ]);
    expect(unchangedLine(input)).toBe('Sunday family time');
    expect(unchangedLine({ ...input, protectedBlocks: [] })).toBe('Your sleep hours');
  });
});

describe('calm times', () => {
  it('rewrites planner times in the app style', async () => {
    const { calmTimes } = await import('../weekText');
    expect(calmTimes('No free study time before Oct 29, 7:00 PM')).toBe('No free study time before Oct 29, 7 pm');
    expect(calmTimes('Before 9:30 AM or 12 PM')).toBe('Before 9:30 am or 12 pm');
  });
});
