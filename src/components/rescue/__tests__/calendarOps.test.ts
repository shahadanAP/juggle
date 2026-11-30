// The calendar's rules, and the assistant's changes: they happen on the calendar, or it says why not.
import { describe, expect, it } from 'vitest';
import { deadlineOf, nearestFree, placementProblem, rescue, rescueTasks } from '../../../logic';
import type { PlannerInput, ScheduleResult } from '../../../types';
import type { AiAction } from '../../../lib/api';
import { testInput, testSchedule, BLOCK_THU } from '../../week/__tests__/weekFixture';
import { fromAi } from '../aiActions';
import { EMPTY_MEMORY, currentPrompt, instant, reply, tap, type Context } from '../chatModel';
import { calendarEntries, editCalendar, freeOn } from '../calendarOps';
import { actionOf } from '../liveVoice';

const NOW = '2026-10-20T16:00:00Z'; // Tue Oct 20, 10 am in Denver
const TZ = 'America/Denver';
/** Midterm on Fri Oct 23 at noon: study for it ends by 11:30. */
function input(): PlannerInput {
  const i = testInput();
  i.courses[0].deliverables = [{ id: 'fnce', courseId: 'c1', title: 'Midterm', type: 'midterm', due: '2026-10-23T18:00:00Z', weightPct: 30, status: 'scheduled' }];
  return i;
}
const schedule = (): ScheduleResult => testSchedule();
const at = (day: string, hhmm: string) => new Date(`${day}T${hhmm}:00-06:00`).toISOString();
const span = (day: string, start: string, end: string) => ({ start: at(day, start), end: at(day, end) });

describe('calendar rules', () => {
  const why = (day: string, start: string, end: string) => placementProblem(input(), schedule(), { blockId: BLOCK_THU.id, taskId: 'prep:fnce', ...span(day, start, end) }, NOW);

  it('never puts study in the past', () => {
    expect(why('2026-10-19', '20:00', '21:00')).toBe('That time has already passed.');
    expect(why('2026-10-20', '09:00', '10:30')).toBe('That time has already passed.');
  });

  it('never puts study after (or too close to) its deadline, and says when it is due', () => {
    expect(why('2026-10-23', '14:00', '15:00')).toMatch(/Midterm is due Fri Oct 23, 12 pm, so study for it has to end by Fri Oct 23, 11:30 am/);
    expect(why('2026-10-23', '11:00', '11:45')).toMatch(/has to end by/);
    expect(deadlineOf(input(), 'carry:prep:fnce#2')?.due).toBe('2026-10-23T18:00:00Z');
  });

  it('names what is in the way', () => {
    expect(why('2026-10-21', '14:30', '15:00')).toMatch(/FNCE 341 class is then/);
    expect(why('2026-10-22', '15:00', '16:00')).toMatch(/Dentist is then/);
    expect(why('2026-10-20', '23:15', '23:45')).toBe('That’s in your sleep time.');
  });

  it('lets a running block be made longer, and offers a free time instead of a refused one', () => {
    const running = { ...BLOCK_THU, start: at('2026-10-20', '09:30'), end: at('2026-10-20', '10:30') };
    expect(placementProblem(input(), { ...schedule(), blocks: [running] }, { blockId: running.id, start: running.start, end: at('2026-10-20', '11:00'), was: running }, NOW)).toBeNull();
    const free = nearestFree(input(), schedule(), { taskId: 'prep:fnce', ...span('2026-10-23', '14:00', '15:00') }, NOW)!;
    expect(Date.parse(free.end)).toBeLessThanOrEqual(deadlineOf(input(), 'prep:fnce')!.byMs);
    expect(placementProblem(input(), schedule(), { taskId: 'prep:fnce', ...free }, NOW)).toBeNull();
  });

  it('does not count a class the student agreed to miss', () => {
    const skipped = { ...input(), skippedClasses: ['class:c1@2026-10-21@14:00'] } as PlannerInput;
    expect(placementProblem(skipped, schedule(), span('2026-10-21', '14:30', '15:00'), NOW)).toBeNull();
  });
});

/** The chat as the calendar page gives it: direct, with the calendar to read and change. */
function context(over: Partial<Context> = {}): Context {
  const i = input();
  const s = schedule();
  const result = rescue(i, s, rescueTasks(i, NOW, 7), [], NOW);
  return {
    today: '2026-10-20', tz: TZ, result, forms: [], applied: false, planDays: 7, path: '/week', now: NOW, direct: true,
    preview: () => ({ added: [], replaced: [], clashes: [] }),
    shortIfFree: () => 0,
    checkStudy: () => ({ problem: null, canForce: false, usually: [], cuts: [], cutIds: [] }),
    zoneTimes: (date, start, end) => span(date, start, end),
    calendar: calendarEntries(i, s, NOW),
    checkEdit: (ops) => editCalendar(i, s, ops, NOW),
    freeOn: (date, minutes, after, before) => freeOn(i, s, date, minutes, NOW, after, before),
    ...over,
  };
}
const act = (name: string, args: Record<string, unknown>) => actionOf(name, args) as AiAction;
const words = (turn: ReturnType<typeof fromAi>) => turn.say.map((m) => [m.text, ...(m.lines ?? [])].join(' ')).join(' ');

describe('the assistant on the calendar', { timeout: 30_000 }, () => {
  it('removes a study session at once, and says only that', () => {
    const turn = fromAi('I have suggested removing that session for you, let me know what you think.', [act('remove_items', { ids: [`block:${BLOCK_THU.id}`] })], 'remove my thursday study', EMPTY_MEMORY, context());
    expect(turn.effects).toEqual([{ type: 'edit', ops: [{ op: 'remove', ref: `block:${BLOCK_THU.id}` }] }]);
    expect(words(turn)).toBe('Removed FNCE 341 midterm prep, Thu Oct 22, 2 to 3 pm.');
  });

  it('finds the thing by day and time when no ref comes with it, and never claims what it did not do', () => {
    const found = fromAi('OK.', [act('remove_items', { ids: [], dates: ['2026-10-22'], start: '14:00' })], 'remove thursday 2pm', EMPTY_MEMORY, context());
    expect(found.effects).toMatchObject([{ type: 'edit' }]);
    const lost = fromAi('I have removed it.', [act('remove_items', { ids: ['block:nope'] })], 'remove it', EMPTY_MEMORY, context());
    expect(lost.effects).toEqual([]);
    expect(words(lost)).toBe('I couldn’t find that on your calendar. Which day and time?');
    expect(words(fromAi('I have suggested that.', [], 'remove it', EMPTY_MEMORY, context()))).toBe('I haven’t changed anything. Say what, and the day and time.');
  });

  it('moves a session, and refuses past its deadline with a time that works, one yes away', () => {
    const ok = fromAi('OK.', [act('move_item', { id: `block:${BLOCK_THU.id}`, date: '2026-10-21', start: '19:00' })], 'move it to wednesday 7pm', EMPTY_MEMORY, context());
    expect(words(ok)).toBe('Moved FNCE 341 midterm prep to Wed Oct 21, 7 to 8 pm.');
    const ctx = context();
    const late = fromAi('OK.', [act('move_item', { id: `block:${BLOCK_THU.id}`, date: '2026-10-23', start: '15:00' })], 'move it to friday 3pm', EMPTY_MEMORY, ctx);
    expect(late.effects).toEqual([]);
    expect(words(late)).toMatch(/Not moved\. FNCE 341 Midterm is due/);
    expect(currentPrompt(late.memory, ctx)?.kind).toBe('offer');
    expect(tap('yes', late.memory, ctx).effects).toMatchObject([{ type: 'edit', ops: [{ op: 'move' }] }]);
    const past = fromAi('OK.', [act('move_item', { id: `block:${BLOCK_THU.id}`, date: '2026-10-20', start: '08:00' })], 'move it to 8 this morning', EMPTY_MEMORY, ctx);
    expect(words(past)).toMatch(/already passed/);
  });

  it('adds study on a day without asking for a time or which work', () => {
    const turn = fromAi('OK.', [act('add_study', { date: '2026-10-21' })], 'add a work session on wednesday', EMPTY_MEMORY, context());
    expect(turn.effects).toMatchObject([{ type: 'edit', ops: [{ op: 'study', taskId: undefined }] }]);
    expect(words(turn)).toMatch(/^Added FNCE 341 midterm prep, Wed Oct 21, .*It’s due next\.$/i);
  });

  it('adds free time asked for at once, even where only meals or planned study would be', () => {
    const turn = fromAi('OK.', [act('add_study', { date: '2026-10-21', start: '12:00', end: '13:00' })], 'study wednesday 12 to 1', EMPTY_MEMORY, context());
    expect(words(turn)).toMatch(/^Added .*Wed Oct 21, 12 to 1 pm/);
    const gym = fromAi('Shall I add it?', [act('add_commitment', { quote: 'gym wednesday 6 to 7pm', title: 'Gym', category: 'exercise', days: ['WED'], start: '18:00', end: '19:00' })], 'gym wednesday 6 to 7pm', EMPTY_MEMORY, context());
    expect(gym.effects).toMatchObject([{ type: 'edit', ops: [{ op: 'add', title: 'Gym' }] }]);
    expect(words(gym)).toBe('Added Gym, Wed Oct 21, 6 to 7 pm.');
  });

  it('works from the rules chat too, and undoes in one word', () => {
    const turn = reply('remove thursday study', EMPTY_MEMORY, context());
    expect(turn.effects).toMatchObject([{ type: 'edit', ops: [{ op: 'remove' }] }]);
    expect(reply('undo', EMPTY_MEMORY, context({ canUndoEdit: true })).effects).toEqual([{ type: 'undoEdit' }]);
  });

  it('adds over study by moving only that session, and never over something fixed', () => {
    const i = input();
    const s = schedule();
    const over = editCalendar(i, s, [{ op: 'add', title: 'Gym', category: 'exercise', ...span('2026-10-22', '14:00', '15:00') }], NOW);
    expect(over.done[0]).toMatch(/^Added Gym, Thu Oct 22, 2 to 3 pm\. Moved FNCE 341 midterm prep to /);
    const moved = over.schedule.blocks.find((b) => b.id === BLOCK_THU.id)!;
    expect(placementProblem(over.input, over.schedule, { blockId: moved.id, taskId: moved.taskId, start: moved.start, end: moved.end }, NOW)).toBeNull();
    expect(over.schedule.blocks.filter((b) => b.id !== BLOCK_THU.id)).toEqual(s.blocks.filter((b) => b.id !== BLOCK_THU.id));
    const fixed = editCalendar(i, s, [{ op: 'add', title: 'Gym', category: 'exercise', ...span('2026-10-22', '15:00', '16:00') }], NOW);
    expect(fixed.applied).toEqual([]);
    expect(fixed.refused[0]).toMatch(/^Gym not added\. Dentist is then/);
    expect(fixed.instead?.label).toMatch(/is free\. Use that\?$/);
  });

  it('does plain commands at once, and leaves unclear ones to the AI', () => {
    const add = instant('Add a work session on Wednesday', EMPTY_MEMORY, context())!;
    expect(add.effects).toMatchObject([{ type: 'edit', ops: [{ op: 'study' }] }]);
    expect(words(add)).toMatch(/^Added .*Wed Oct 21/);
    expect(instant('add a study session wednesday 7 to 8 pm', EMPTY_MEMORY, context())?.say[0].text).toMatch(/Wed Oct 21, 7 to 8 pm/);
    expect(instant('add a study session wednesday evening', EMPTY_MEMORY, context())).toBeNull();
    expect(instant('add study time monday and wednesday', EMPTY_MEMORY, context())).toBeNull();
    expect(instant('add a study session wednesday', EMPTY_MEMORY, context({ path: '/rescue' }))).toBeNull();
  });

  it('changes the saved calendar exactly as reported', () => {
    const i = input();
    const s = schedule();
    const shift = calendarEntries(i, s, NOW).find((e) => e.kind === 'shift' && Date.parse(e.start) === Date.parse(at('2026-10-24', '10:00')));
    const cls = calendarEntries(i, s, NOW).find((e) => e.kind === 'class');
    const out = editCalendar(i, s, [{ op: 'remove', ref: `block:${BLOCK_THU.id}` }, { op: 'remove', ref: cls!.ref }], NOW);
    expect(out.schedule.blocks.some((b) => b.id === BLOCK_THU.id)).toBe(false);
    expect(calendarEntries(out.input, out.schedule, NOW).some((e) => e.ref === cls!.ref)).toBe(false);
    expect(out.done).toHaveLength(2);
    // One shift removed: the rest of that week's shifts stay.
    const less = editCalendar(i, s, [{ op: 'remove', ref: shift!.ref }], NOW);
    const left = calendarEntries(less.input, less.schedule, NOW).filter((e) => e.kind === 'shift');
    expect(left.some((e) => e.ref === shift!.ref)).toBe(false);
    expect(left.some((e) => Date.parse(e.start) === Date.parse(at('2026-10-20', '17:00')))).toBe(true);
    const gone = editCalendar(i, s, [{ op: 'remove', ref: calendarEntries(i, s, NOW).find((e) => e.kind === 'event')!.ref }], NOW);
    expect(gone.input.oneOffEvents).toEqual([]);
  });
});
