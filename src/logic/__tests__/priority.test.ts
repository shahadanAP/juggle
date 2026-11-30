import priya from '../../../seed/priya.json';
import { describe, expect, it } from 'vitest';
import type { PlannerInput } from '../../types/index.js';
import { resolveClashes, type Item } from '../commitments.js';
import { daysIn, draftsToActivities, groundDrafts, readCommitments, type CommitmentDraft } from '../readCommitments.js';
import { NO_CHOICES, SLEEP_FLOOR_H, applyRescue, rescue, rescueTasks } from '../rescue.js';
import { buildSchedule } from '../full.js';
import { addDays, elapsedHours, instantAt, instantMs, localDateOf, localMinuteOf } from '../time.js';

const TODAY = '2026-11-29'; // a Sunday
const SAID = `also here lets say, my goal is to complete all the delioverable but also i need to work on monday , wednesday,  and thursday,

from 9 am to 8 pm, but it is mandatory to attend a meeting on monday 6pm to 8pm offline, so i know it is a conflcit but understanding the priorty , it should plan the scheudle`;

describe('reading what the student typed', () => {
  it('finds the shifts and the meeting in their own words', () => {
    const { items, unread } = readCommitments(SAID, TODAY);
    expect(unread).toEqual([]);
    expect(items).toMatchObject([
      { category: 'work', days: ['MON', 'WED', 'THU'], start: '09:00', end: '20:00', level: 'need' },
      { title: 'Meeting', days: ['MON'], start: '18:00', end: '20:00', level: 'must', inPerson: true },
    ]);
  });

  it('understands ranges, dates and optional plans, and asks about what is missing', () => {
    expect(daysIn('mon to wed', TODAY).days).toEqual(['MON', 'TUE', 'WED']);
    expect(daysIn('tomorrow and dec 3', TODAY).dates).toEqual(['2026-11-30', '2026-12-03']);
    const read = readCommitments('Gym Tuesday 6-7pm and a zoom meeting Friday 1 to 2. Shift on Saturday.', TODAY);
    expect(read.items).toMatchObject([
      { category: 'exercise', days: ['TUE'], start: '18:00', end: '19:00', level: 'optional' },
      { title: 'Meeting', days: ['FRI'], start: '13:00', end: '14:00', inPerson: false },
    ]);
    expect(read.unread).toEqual([{ quote: 'shift on saturday', question: 'What time does the work start and end?' }]);
  });

  it('corrects slips in the words a plan depends on, and nothing else', () => {
    expect(daysIn('mondary tuseday wensday thrusday tommorow', TODAY)).toEqual({ days: ['MON', 'TUE', 'WED', 'THU'], dates: ['2026-11-30'] });
    expect(daysIn('tuesday thursday saturday sunday', TODAY).days).toEqual(['TUE', 'THU', 'SAT', 'SUN']);
    expect(daysIn('money fridge meaning yesterday', TODAY)).toEqual({ days: [], dates: [] });
  });

  it('uses an AI line only when the words say it, and keeps what the AI left out', () => {
    const line = (patch: Partial<CommitmentDraft>): CommitmentDraft => ({ quote: 'it is mandatory to attend a meeting on monday 6pm to 8pm offline', title: 'Meeting', category: 'custom', days: ['MON'], dates: [], start: '18:00', end: '20:00', level: 'optional', inPerson: true, ...patch });
    const good = groundDrafts(SAID, [line({})], TODAY);
    // The student said "mandatory", whatever the AI thought.
    expect(good.items[0]).toMatchObject({ title: 'Meeting', level: 'must' });
    expect(good.items.map((i) => i.category)).toContain('work'); // added back by the rules
    // "mandatory" belongs to the meeting, even when the AI quotes the whole sentence for the shift.
    const whole = groundDrafts(SAID, [line({ quote: SAID.split(',  ')[0] + ',  and thursday,\n\nfrom 9 am to 8 pm, but it is mandatory to attend a meeting on monday 6pm to 8pm offline', title: 'Work', category: 'work', days: ['MON', 'WED', 'THU'], start: '09:00', end: '20:00', level: 'must' })], TODAY);
    expect(whole.items.find((i) => i.category === 'work')?.level).toBe('need');
    // The next Monday written as a date as well is the same thing.
    expect(groundDrafts(SAID, [line({ dates: ['2026-11-30'] })], TODAY).items[0]).toMatchObject({ title: 'Meeting', days: ['MON'], dates: [] });
    // A short quote keeps the "mandatory" said around it.
    expect(groundDrafts(SAID, [line({ quote: 'meeting on monday 6pm to 8pm', level: 'need' })], TODAY).items[0]).toMatchObject({ title: 'Meeting', level: 'must' });
    // "today" that the AI wrote as the weekday is still today.
    const today = groundDrafts('and i need to work on today around 5:00 p.m. to 9:00 p.m.', [line({ quote: 'i need to work on today around 5:00 p.m. to 9:00 p.m.', title: 'Work', category: 'work', days: ['SUN'], start: '17:00', end: '21:00' })], TODAY);
    expect(today.items[0]).toMatchObject({ title: 'Work', days: [], dates: [TODAY], start: '17:00', end: '21:00' });
    // "at 2 for an hour" is 2 to 3 pm.
    const dentist = groundDrafts('dentist friday at 2pm for an hour', [line({ quote: 'dentist friday at 2pm for an hour', title: 'Dentist', category: 'health', days: ['FRI'], start: '14:00', end: '15:00' })], TODAY);
    expect(dentist.items).toMatchObject([{ title: 'Dentist', start: '14:00', end: '15:00' }]);
    for (const invented of [line({ days: ['FRI'] }), line({ start: '07:00', end: '10:00' }), line({ quote: 'meeting on friday 6pm to 8pm' }), line({ dates: ['2026-12-07'] })]) {
      const checked = groundDrafts(SAID, [invented], TODAY);
      expect(checked.items).not.toContainEqual(expect.objectContaining({ days: invented.days, dates: invented.dates, start: invented.start, quote: invented.quote }));
      expect(checked.unread.length).toBeGreaterThan(0);
    }
  });
});

const item = (id: string, level: Item['level'], from: string, to: string, extra: Partial<Item> = {}): Item => ({ id, kind: 'added', title: id, start: `2026-11-30T${from}:00Z`, end: `2026-11-30T${to}:00Z`, level, travelMin: 0, trimmable: false, ...extra });
const shift = item('added:work', 'need', '09:00', '20:00', { kind: 'work', trimmable: true });
const meeting = item('added:meeting', 'must', '18:00', '20:00', { travelMin: 30 });

describe('settling clashes', () => {
  it('cuts the shift short for the mandatory meeting, leaving time to get there', () => {
    const { clashes, items } = resolveClashes([shift, meeting]);
    expect(clashes).toMatchObject([{ action: 'leave_early', lostH: 2.5, canSwap: false, left: [{ end: '2026-11-30T17:30:00Z' }], choice: null }]);
    // Nothing is given up until the student confirms it.
    expect(items[0].held).toEqual([{ start: shift.start, end: shift.end }]);
    const confirmed = resolveClashes([shift, meeting], { [clashes[0].id]: 'accept' });
    expect(confirmed.items[0].held).toEqual([{ start: shift.start, end: '2026-11-30T17:30:00Z' }]);
  });

  it('never gives up a must-do for something less firm, even when asked', () => {
    const { clashes } = resolveClashes([shift, meeting]);
    const swapped = resolveClashes([shift, meeting], { [clashes[0].id]: 'swap' });
    expect(swapped.clashes[0].give.id).toBe('added:work');
  });

  it('misses a class for work unless the student chooses the class, then cuts the shift around it', () => {
    const lecture = item('class:x', 'class', '15:30', '16:45', { kind: 'class', travelMin: 30 });
    const first = resolveClashes([shift, lecture]);
    expect(first.clashes).toMatchObject([{ action: 'miss', canSwap: true, give: { id: 'class:x' } }]);
    const kept = resolveClashes([shift, lecture], { [first.clashes[0].id]: 'swap' });
    expect(kept.clashes).toMatchObject([{ action: 'step_out', give: { id: 'added:work' } }]);
    expect(kept.items[0].held).toEqual([
      { start: shift.start, end: '2026-11-30T15:00:00Z' },
      { start: '2026-11-30T17:15:00Z', end: shift.end },
    ]);
  });
});

const input = structuredClone(priya) as unknown as PlannerInput;
const now = '2026-10-26T15:00:00Z';
const tz = input.profile.timezone;
const tasks = rescueTasks(input, now, 7);
const schedule = buildSchedule(input, { from: now });
const wanted = tasks.reduce((sum, t) => sum + t.needH, 0);

describe('planning around it all', () => {
  const busy = draftsToActivities(readCommitments('I need to work Tuesday, Wednesday and Thursday 9am to 8pm. A mandatory meeting Wednesday 6pm to 8pm.', '2026-10-26').items, now, 7, tz);
  const first = rescue(input, schedule, tasks, busy, now);
  const confirmed = { clashes: Object.fromEntries(first.clashes.map((c) => [c.id, 'accept' as const])), overrides: [] };
  const base = rescue(input, schedule, tasks, busy, now, confirmed);
  const all = rescue(input, schedule, tasks, busy, now, { ...confirmed, overrides: base.offers.filter((o) => o.state === 'suggested').map((o) => o.id) });

  it('touches nothing the student has not agreed to give up', () => {
    expect(base.plan.shortH).toBeGreaterThan(0);
    for (const s of base.plan.sessions) {
      expect(s.over).toEqual([]);
      const task = tasks.find((t) => t.id === s.taskId)!;
      expect(instantMs(s.end)).toBeLessThanOrEqual(instantMs(task.due));
      for (const held of base.items.flatMap((i) => i.held)) expect(instantMs(s.start) < instantMs(held.end) && instantMs(held.start) < instantMs(s.end)).toBe(false);
    }
  });

  it('gives every item some time before spending the rest on marks', () => {
    for (const o of base.plan.outcomes.filter((x) => x.task.needH > 0)) expect(o.plannedH).toBeGreaterThan(0);
  });

  it('offers more time without ever offering work, and what it suggests really helps', () => {
    expect(base.offers.some((o) => o.state === 'suggested')).toBe(true);
    expect(base.offers.some((o) => /work/i.test(o.label))).toBe(false);
    expect(base.shortIfSuggestedH).toBeLessThan(base.plan.shortH);
    expect(all.plan.shortH).toBeLessThan(base.plan.shortH);
    expect(all.plan.shortH).toBeLessThanOrEqual(base.shortIfSuggestedH + 1.5);
    expect(all.plan.sessions.reduce((sum, s) => sum + elapsedHours(instantMs(s.start), instantMs(s.end)), 0)).toBeLessThanOrEqual(wanted + 0.01);
  });

  it('never suggests more than two short nights in a row', () => {
    const nights = base.offers.filter((o) => o.kind === 'sleep' && o.state === 'suggested').map((o) => o.date);
    for (const d of nights) expect([addDays(d, 1), addDays(d, 2)].every((next) => nights.includes(next))).toBe(false);
  });

  it(`never plans a night shorter than ${SLEEP_FLOOR_H} h`, () => {
    const every = rescue(input, schedule, tasks, busy, now, { ...confirmed, overrides: base.offers.map((o) => o.id) });
    for (const s of every.plan.sessions) {
      const day = localDateOf(s.start, tz);
      const today = instantAt(day, input.profile.sleepEnd, tz);
      const wake = instantMs(s.start) < today ? today : instantAt(addDays(day, 1), input.profile.sleepEnd, tz);
      expect(elapsedHours(instantMs(s.end), wake)).toBeGreaterThanOrEqual(SLEEP_FLOOR_H);
    }
  });

  it('puts the confirmed plan on the calendar: the cut shift, the meeting and the study', () => {
    const applied = applyRescue(input, schedule, all, busy, now);
    const wed = applied.input.shifts.filter((s) => s.id.startsWith('activity:') && localDateOf(s.start, tz) === '2026-10-28');
    expect(wed).toHaveLength(1);
    expect(localMinuteOf(instantMs(wed[0].end), tz)).toBe(17 * 60 + 30);
    expect(applied.input.oneOffEvents.some((e) => e.title === 'Meeting')).toBe(true);
    const ids = new Set(tasks.map((t) => t.id));
    const mine = applied.schedule.blocks.filter((b) => ids.has(b.taskId) && instantMs(b.start) >= instantMs(now));
    // Every session of the plan, pinned where it was planned.
    const pinned = mine.filter((b) => b.pinned);
    expect(pinned.map((b) => b.start).sort()).toEqual(all.plan.sessions.map((s) => s.start).sort());
    // Anything more is the calendar fitting work the rescue plan was short of: never more than that, never late.
    for (const o of all.plan.outcomes) {
      const extra = mine.filter((b) => !b.pinned && b.taskId === o.task.id);
      expect(extra.reduce((sum, b) => sum + elapsedHours(instantMs(b.start), instantMs(b.end)), 0)).toBeLessThanOrEqual(o.shortH + 0.01);
      for (const b of extra) expect(instantMs(b.end)).toBeLessThanOrEqual(instantMs(o.task.due));
    }
    const unplaced = applied.schedule.unplaced.filter((u) => ids.has(u.taskId)).reduce((sum, u) => sum + u.hours, 0);
    expect(unplaced).toBeCloseTo(applied.shortH, 2);
  });

  it('puts a session the student chose where they asked, and plans only the rest of that work', () => {
    const task = tasks.at(-1)!;
    const at = (h: number) => new Date(Date.UTC(2026, 9, 28, h + 6)).toISOString(); // Wednesday, Calgary time
    const asked = { taskId: task.id, start: at(8), end: at(10) };
    const free = rescue(input, schedule, tasks, [], now, { ...NO_CHOICES, study: [asked] });
    expect(free.study).toMatchObject([{ session: asked, problem: null }]);
    expect(free.plan.sessions).toContainEqual(expect.objectContaining({ taskId: task.id, start: asked.start, end: asked.end, chosen: true }));
    const planned = free.plan.sessions.filter((s) => s.taskId === task.id).reduce((sum, s) => sum + elapsedHours(instantMs(s.start), instantMs(s.end)), 0);
    expect(planned).toBeLessThanOrEqual(task.needH + 0.01);
    const night = rescue(input, schedule, tasks, [], now, { ...NO_CHOICES, study: [{ taskId: task.id, start: at(2), end: at(4) }] });
    // Sleep is only used when they say so.
    expect(night.study[0]).toMatchObject({ problem: expect.stringMatching(/sleep/), canForce: true, sleep: true });
    const forced = rescue(input, schedule, tasks, [], now, { ...NO_CHOICES, study: [{ taskId: task.id, start: at(2), end: at(4), force: true }] });
    expect(forced.study[0].problem).toBeNull();
    expect(rescue(input, schedule, tasks, [], now, { ...NO_CHOICES, study: [{ ...asked, taskId: 'prep:nothing' }] }).study[0].problem).toMatch(/isn’t due/);
    // Three full plans: slow when the whole suite runs at once.
  }, 15_000);

  it('is the same every time', () => {
    expect(rescue(input, schedule, tasks, busy, now, NO_CHOICES)).toEqual(first);
  });
});
