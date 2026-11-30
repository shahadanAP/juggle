// The calendar's rules, and the assistant's changes: they happen on the calendar, or it says why not.
import { describe, expect, it } from 'vitest';
import { deadlineOf, nearestFree, placementProblem, rescue, rescueTasks } from '../../../logic';
import type { PlannerInput, ScheduleResult } from '../../../types';
import type { AiAction } from '../../../lib/api';
import { testInput, testSchedule, BLOCK_THU } from '../../week/__tests__/weekFixture';
import { fromAi, keepAsking, overridesSleep } from '../aiActions';
import { toLocalDate } from '../../../lib/format';
import { EMPTY_MEMORY, currentPrompt, instant, reply, tap, type Context } from '../chatModel';
import { calendarEntries, editCalendar, freeOn } from '../calendarOps';
import { scheduleMoves } from '../../week/moves';
import { clipProtected } from '../../week/gridModel';
import { daysFrom, noStudyOn } from '../../week/weekModel';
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
    expect(words(ok)).toBe('Moved FNCE 341 midterm prep from Thu Oct 22, 2 to 3 pm to Wed Oct 21, 7 to 8 pm.');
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
    expect(over.done.join(' ')).toMatch(/^Added Gym, Thu Oct 22, 2 to 3 pm\. Moved FNCE 341 midterm prep from Thu Oct 22, 2 to 3 pm to /);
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

describe('study is moved, never quietly lost', { timeout: 30_000 }, () => {
  const ref = `block:${BLOCK_THU.id}`;
  const thursday = span('2026-10-22', '14:00', '15:00');
  const sameTime = (a: { start: string; end: string }, b: { start: string; end: string }) => Date.parse(a.start) === Date.parse(b.start) && Date.parse(a.end) === Date.parse(b.end);
  /** Two hours of study on Wednesday evening, in the way of what gets added. */
  const busy = () => {
    const s = schedule();
    s.blocks = [{ ...BLOCK_THU, ...span('2026-10-21', '17:00', '18:00') }];
    return s;
  };

  it('adds study where other study is, moving that one and saying from where to where', () => {
    const out = editCalendar(input(), busy(), [{ op: 'study', ...span('2026-10-21', '16:00', '19:00') }], NOW);
    expect(out.refused).toEqual([]);
    expect(out.done.join(' ')).toMatch(/^Added .* Moved FNCE 341 midterm prep from Wed Oct 21, 5 to 6 pm to /);
    expect(out.moves).toHaveLength(1);
    const moved = out.schedule.blocks.find((b) => b.id === BLOCK_THU.id)!;
    expect(placementProblem(out.input, out.schedule, { blockId: moved.id, taskId: moved.taskId, start: moved.start, end: moved.end }, NOW)).toBeNull();
  });

  it('moves a session without being given a time, on another day, never "to" where it was', () => {
    const turn = fromAi('OK.', [act('move_item', { id: ref })], 'just find a day', EMPTY_MEMORY, context());
    expect(turn.effects).toMatchObject([{ type: 'edit', ops: [{ op: 'relocate', ref }] }]);
    const out = editCalendar(input(), schedule(), [{ op: 'relocate', ref }], NOW);
    expect(out.moves[0].to.length).toBeGreaterThan(0);
    expect(out.moves[0].to.every((p) => !sameTime(p, thursday) && toLocalDate(p.start, TZ) !== '2026-10-22')).toBe(true);
    expect(out.done[0]).toMatch(/^Moved FNCE 341 midterm prep from Thu Oct 22, 2 to 3 pm to /);
  });

  it('moves to a day named without an hour', () => {
    const out = editCalendar(input(), schedule(), [{ op: 'relocate', ref, date: '2026-10-21' }], NOW);
    expect(out.done[0]).toMatch(/ to Wed Oct 21, /);
  });

  it('never offers the time it already has in place of the one refused', () => {
    const out = editCalendar(input(), schedule(), [{ op: 'move', ref, ...span('2026-10-21', '14:30', '15:30') }], NOW);
    expect(out.refused[0]).toMatch(/class is then/);
    const offered = out.instead!.ops[0] as { start: string; end: string };
    expect(sameTime(offered, thursday)).toBe(false);
  });

  it('asks before study would be left with no time before it is due, then says it came off', () => {
    // The midterm is an hour and a half away: no other time for the session being covered.
    const soon = input();
    soon.courses[0].deliverables[0].due = '2026-10-20T19:00:00Z';
    const s = schedule();
    s.blocks = [{ ...BLOCK_THU, ...span('2026-10-20', '11:00', '12:30') }];
    const add = { op: 'add' as const, title: 'Shift', category: 'work' as const, ...span('2026-10-20', '10:00', '13:00') };
    const asked = editCalendar(soon, s, [add], NOW);
    expect(asked.applied).toEqual([]);
    expect(asked.schedule.blocks).toEqual(s.blocks);
    expect(asked.input).toBe(soon);
    expect(asked.instead?.label).toMatch(/^That leaves 1 h 30 min of FNCE 341 midterm prep with no free time before it’s due\. Add Shift anyway\?$/);
    const agreed = editCalendar(soon, s, asked.instead!.ops, NOW);
    expect(agreed.done.join(' ')).toMatch(/is off the calendar now/);
    expect(agreed.schedule.unplaced).toContainEqual(expect.objectContaining({ taskId: BLOCK_THU.taskId, hours: 1.5 }));
  });

  it('adds study with no day said at the next time that works', () => {
    const turn = fromAi('OK.', [act('add_study', { taskId: 'prep:fnce' })], 'put that study somewhere else', EMPTY_MEMORY, context());
    expect(turn.effects).toMatchObject([{ type: 'edit', ops: [{ op: 'fit', taskId: 'prep:fnce', minutes: 60 }] }]);
    expect(words(turn)).toMatch(/^Added FNCE 341 midterm prep, /);
  });

  it('only undoes when asked to, and never passes on a promise with nothing behind it', () => {
    const ctx = context({ canUndoEdit: true });
    const garbled = fromAi('Done.', [act('undo_last_change', {})], 'many can do that', EMPTY_MEMORY, ctx);
    expect(garbled.effects).toEqual([]);
    expect(words(garbled)).toMatch(/I didn’t undo anything/);
    expect(fromAi('OK.', [act('undo_last_change', {})], 'undo that', EMPTY_MEMORY, ctx).effects).toEqual([{ type: 'undoEdit' }]);
    expect(words(fromAi('Okay, I’ll make the change.', [], 'yes please', EMPTY_MEMORY, ctx))).toMatch(/^I haven’t changed anything/);
  });

  it('lists what a replan moved, from the old time to the new', () => {
    const after = [{ ...BLOCK_THU, id: 'x', ...span('2026-10-21', '19:00', '20:00') }];
    expect(scheduleMoves([{ ...BLOCK_THU, ...thursday }], after, NOW)).toEqual([{ title: BLOCK_THU.title, from: [thursday], to: [span('2026-10-21', '19:00', '20:00')] }]);
    // Study only added is not a move.
    expect(scheduleMoves([], after, NOW)).toEqual([]);
  });
});

describe('sleep time is the student’s to give up', { timeout: 30_000 }, () => {
  const night = span('2026-10-22', '05:00', '06:00'); // they wake at 7
  const ref = `block:${BLOCK_THU.id}`;
  const add = (said: string, args: Record<string, unknown>, memory = EMPTY_MEMORY, ctx = context()) => fromAi('OK.', [act('add_study', args)], said, memory, ctx);
  const at5 = { date: '2026-10-22', start: '05:00', end: '06:00' };

  it('asks once, then adds it on a yes', () => {
    const ctx = context();
    const asked = add('study thursday 5 to 6 am', at5, EMPTY_MEMORY, ctx);
    expect(asked.effects).toEqual([]);
    expect(currentPrompt(asked.memory, ctx)?.text).toBe('That’s in your sleep time. Add it anyway?');
    const yes = tap('yes', asked.memory, ctx);
    expect(yes.effects).toMatchObject([{ type: 'edit', ops: [{ op: 'study', sleep: true }] }]);
    expect(words(yes)).toMatch(/^Added .*Thu Oct 22, 5 to 6 am/);
  });

  it('adds it straight away when they say to override, or that they will be up', () => {
    for (const said of ['you can override that', 'put it thursday 5 to 6 am, I’m gonna wake up early', 'add it even if I’m asleep']) {
      expect(add(said, at5).effects, said).toMatchObject([{ type: 'edit', ops: [{ op: 'study', sleep: true }] }]);
    }
    // The model can't decide it for them.
    expect(add('study thursday 5 to 6 am', { ...at5, allowSleep: true }).effects).toEqual([]);
    const ctx = context();
    const told = add('study thursday 5 to 6 am', at5, EMPTY_MEMORY, ctx);
    expect(add('do it', { ...at5, allowSleep: true }, told.memory, ctx).effects).toHaveLength(1);
  });

  it('takes “you can override that” as the yes', () => {
    const asked = add('study thursday 5 to 6 am', at5);
    expect(overridesSleep('you can override that', asked.memory)).toBe(true);
    // A new time is a new request, and without the question there is nothing to agree to.
    expect(overridesSleep('override that and make it 6', asked.memory)).toBe(false);
    expect(overridesSleep('you can override that', EMPTY_MEMORY)).toBe(false);
  });

  it('moves into sleep the same way, and nothing else can be overruled', () => {
    const out = editCalendar(input(), schedule(), [{ op: 'move', ref, ...night }], NOW);
    expect(out.instead?.label).toBe('That’s in your sleep time. Move it there anyway?');
    expect(editCalendar(input(), schedule(), out.instead!.ops, NOW).done.join(' ')).toMatch(/^Moved .* to Thu Oct 22, 5 to 6 am/);
    // A class stays in the way, and the past stays past.
    expect(editCalendar(input(), schedule(), [{ op: 'study', ...span('2026-10-21', '14:30', '15:00'), sleep: true }], NOW).applied).toEqual([]);
    expect(editCalendar(input(), schedule(), [{ op: 'study', ...span('2026-10-20', '05:00', '06:00'), sleep: true }], NOW).applied).toEqual([]);
  });

  it('offers sleep time when no waking time is left before the deadline', () => {
    const soon = input();
    // Due at 9 am tomorrow, and it is nearly 11 pm: only the night is left.
    soon.courses[0].deliverables[0].due = '2026-10-21T15:00:00Z';
    const late = at('2026-10-20', '22:55');
    const out = editCalendar(soon, schedule(), [{ op: 'fit', taskId: 'prep:fnce', minutes: 60 }], late);
    expect(out.applied).toEqual([]);
    expect(out.instead?.label).toMatch(/^The only time left before it’s due is in your sleep: .*Use it\?$/);
    expect(editCalendar(soon, schedule(), out.instead!.ops, late).applied).toHaveLength(1);
  });
});

describe('one thing at a time', { timeout: 30_000 }, () => {
  const SAT = '2026-10-24';
  const SUN = '2026-10-25';
  const weekend = () => {
    const s = schedule();
    s.blocks = [{ ...BLOCK_THU, ...span(SAT, '18:00', '19:00') }, { ...BLOCK_THU, id: 'sun', ...span(SUN, '09:00', '10:00') }];
    // Nothing here is due before the weekend is over.
    return s;
  };
  const due = () => {
    const i = input();
    i.courses[0].deliverables[0].due = '2026-10-30T18:00:00Z';
    return i;
  };
  const ctxOf = (i = due(), s = weekend()) => context({ board: { input: i, schedule: s }, calendar: calendarEntries(i, s, NOW), checkEdit: (ops) => editCalendar(i, s, ops, NOW) });
  /** Everything booked on a day, as drawn: no two of them at the same time. */
  const doubled = (i: PlannerInput, s: ScheduleResult, date: string) => {
    const drawn = clipProtected(daysFrom(i, s, date, TZ)[0].items).filter((x) => x.kind !== 'protected');
    return drawn.flatMap((a, n) => drawn.slice(n + 1).filter((b) => Date.parse(a.start) < Date.parse(b.end) && Date.parse(b.start) < Date.parse(a.end)).map((b) => `${a.title} / ${b.title}`));
  };

  it('keeps both days free of study and puts the shifts at the hours said, in one go', () => {
    const said = 'keep saturday and sunday entirely free without any course work, I just want to work on these two days from 8 a.m. till 10 p.m.';
    const i = due();
    const s = weekend();
    const turn = fromAi('OK.', [act('free_day', { dates: [SAT, SUN] }), act('fit_free', { title: 'Work', dates: [SAT, SUN], start: '08:00', end: '22:00' })], said, EMPTY_MEMORY, ctxOf(i, s));
    const [edit] = turn.effects as Extract<(typeof turn.effects)[number], { type: 'edit' }>[];
    expect(edit.ops.map((o) => o.op)).toEqual(['free', 'add']);
    // Sunday has family time in it: that one is asked about, and nothing else is dropped.
    expect(turn.memory.offer?.label).toMatch(/^Sunday family time is then, .* Add Work anyway\?$/);
    const first = editCalendar(i, s, edit.ops, NOW);
    const all = editCalendar(first.input, first.schedule, turn.memory.offer!.ops, NOW);
    for (const date of [SAT, SUN]) {
      const items = daysFrom(all.input, all.schedule, date, TZ)[0].items;
      expect(items.filter((x) => x.kind === 'shift').map((x) => [x.start, x.end].map((t) => Date.parse(t)))).toEqual([[Date.parse(at(date, '08:00')), Date.parse(at(date, '22:00'))]]);
      expect(items.filter((x) => x.kind === 'block' || x.kind === 'event')).toEqual([]);
      expect(noStudyOn(all.input, date)).toBe('No study');
      expect(doubled(all.input, all.schedule, date)).toEqual([]);
    }
    // The study moved off the weekend, and all of it still has a time.
    expect(all.schedule.blocks).toHaveLength(2);
    expect(all.schedule.blocks.every((b) => ![SAT, SUN].includes(toLocalDate(b.start, TZ)))).toBe(true);
  });

  it('keeps the first question when the rest of the same request arrives as another call', () => {
    const ctx = ctxOf();
    const said = 'work both days 8 to 10 and keep the weekend free';
    const first = fromAi('', [act('add_commitment', { quote: 'work sunday 8 a.m. to 10 p.m.', title: 'Work', category: 'work', days: ['SUN'], start: '08:00', end: '22:00' })], 'work sunday 8 a.m. to 10 p.m.', EMPTY_MEMORY, ctx);
    expect(first.memory.offer).toBeTruthy();
    const second = keepAsking(first.memory, fromAi('', [act('free_day', { dates: [SAT] })], said, first.memory, ctx));
    expect(second.memory.offer?.ops).toEqual(first.memory.offer?.ops);
    expect(tap('yes', second.memory, ctx).effects).toMatchObject([{ type: 'edit', ops: [{ op: 'add' }] }]);
  });

  it('keeps free the days the student named, even when the model is a day out', () => {
    const free = (said: string, dates: string[]) => (fromAi('OK.', [act('free_day', { dates })], said, EMPTY_MEMORY, ctxOf()).effects[0] as { ops: { dates: string[] }[] }).ops[0].dates;
    expect(free('keep saturday and sunday free of course work', ['2026-10-25', '2026-10-26'])).toEqual([SAT, SUN]);
    expect(free('make the weekend free', [SUN])).toEqual([SAT, SUN]);
    expect(free('keep friday to sunday free', ['2026-10-23', SAT, SUN])).toEqual(['2026-10-23', SAT, SUN]);
  });

  it('makes hours that run into a shift one longer shift, never two at once', () => {
    const out = editCalendar(due(), weekend(), [{ op: 'add', title: 'Work', category: 'work', ...span(SAT, '15:00', '20:00') }], NOW);
    expect(out.done[0]).toBe('Your Cafe shift is now Sat Oct 24, 10 am to 8 pm (it was 10 am to 5 pm).');
    expect(daysFrom(out.input, out.schedule, SAT, TZ)[0].items.filter((x) => x.kind === 'shift')).toHaveLength(1);
    expect(doubled(out.input, out.schedule, SAT)).toEqual([]);
    // The week's other shift is still there.
    expect(daysFrom(out.input, out.schedule, '2026-10-20', TZ)[0].items.some((x) => x.kind === 'shift')).toBe(true);
    const again = editCalendar(out.input, out.schedule, [{ op: 'add', title: 'Work', category: 'work', ...span(SAT, '11:00', '12:00') }], NOW);
    expect(again.applied).toEqual([]);
    expect(again.refused[0]).toMatch(/already working then/);
  });

  it('lets work go on a day kept free of study, but asks before study does', () => {
    const free = editCalendar(due(), weekend(), [{ op: 'free', dates: [SUN] }], NOW);
    expect(free.done.join(' ')).toMatch(/^Sun Oct 25 is free of study\. Moved /);
    expect(editCalendar(free.input, free.schedule, [{ op: 'add', title: 'Work', category: 'work', ...span(SUN, '08:00', '12:00') }], NOW).applied).toHaveLength(1);
    const study = editCalendar(free.input, free.schedule, [{ op: 'study', ...span(SUN, '10:00', '11:00') }], NOW);
    expect(study.applied).toEqual([]);
    expect(study.instead?.label).toBe('You kept that time free of study. Add it anyway?');
    expect(editCalendar(free.input, free.schedule, study.instead!.ops, NOW).applied).toHaveLength(1);
    const back = editCalendar(free.input, free.schedule, [{ op: 'allow', dates: [SUN] }], NOW);
    expect(noStudyOn(back.input, SUN)).toBeNull();
  });

  it('takes “work” with its hours as the job, not study', () => {
    const turn = fromAi('OK.', [act('add_study', { date: SUN, start: '08:00', end: '12:00' })], 'I will work on Sunday morning from 8 a.m. till 12', EMPTY_MEMORY, ctxOf());
    expect(turn.effects).toMatchObject([{ type: 'edit', ops: [{ op: 'add', category: 'work' }] }]);
    const study = fromAi('OK.', [act('add_study', { date: SUN, start: '08:00', end: '12:00' })], 'work on my midterm prep sunday 8 to 12', EMPTY_MEMORY, ctxOf());
    expect(study.effects).toMatchObject([{ type: 'edit', ops: [{ op: 'study' }] }]);
  });

  it('draws no class on a day the university has none', () => {
    const i = { ...due(), noClassDays: [{ date: '2026-10-26', label: 'No classes before final exams' }] };
    expect(daysFrom(i, weekend(), '2026-10-26', TZ)[0].items.filter((x) => x.kind === 'class')).toEqual([]);
    expect(daysFrom(due(), weekend(), '2026-10-26', TZ)[0].items.some((x) => x.kind === 'class')).toBe(true);
  });

  it('removes every class after the last day of classes', () => {
    const i = due();
    const turn = fromAi('OK.', [act('end_classes', { lastDay: '2026-10-23' })], 'my classes end on friday, there are no lectures after that', EMPTY_MEMORY, ctxOf(i));
    expect(words(turn)).toMatch(/^Removed \d+ classes after Fri Oct 23\.$/);
    const out = editCalendar(i, weekend(), [{ op: 'endClasses', after: '2026-10-23' }], NOW);
    expect(daysFrom(out.input, out.schedule, '2026-10-26', TZ).flatMap((d) => d.items).filter((x) => x.kind === 'class')).toEqual([]);
    expect(daysFrom(out.input, out.schedule, '2026-10-20', TZ).flatMap((d) => d.items).some((x) => x.kind === 'class')).toBe(true);
  });
});
