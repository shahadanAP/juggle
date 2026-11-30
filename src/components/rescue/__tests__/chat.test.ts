import { DateTime } from 'luxon';
import priya from '../../../../seed/priya.json';
import { describe, expect, it } from 'vitest';
import { NO_CHOICES, itemsBetween, rescue, rescueTasks, resolveClashes, type Choices } from '../../../logic';
import type { ISODate, PlannerInput } from '../../../types';
import { localToUtcIso } from '../../../lib/format';
import { EMPTY_MEMORY, currentPrompt, reply, tap, type Change, type Context, type Effect, type Memory } from '../chatModel';
import { planImpact } from '../impact';
import { readCommitments } from '../../../logic';
import { clashText, toActivity, withDrafts, type ActivityForm } from '../rescueText';
import { PLAN_LIMIT, chatState, fromAi, planChanges, planParts, planText } from '../aiActions';
import { actionOf } from '../liveVoice';
import type { AiAction } from '../../../lib/api';

const input = structuredClone(priya) as unknown as PlannerInput;
const now = '2026-10-26T15:00:00Z'; // a Monday
const tz = input.profile.timezone;
const tasks = rescueTasks(input, now, 7);
const until = Date.parse(tasks.at(-1)!.due);

/** The page, as far as the chat sees it. */
function page({ fit = false } = {}) {
  let memory: Memory = EMPTY_MEMORY;
  let forms: ActivityForm[] = [];
  let choices: Choices = NO_CHOICES;
  let applied = false;
  const done: Effect[] = [];
  // Planning is the slow part, so the same state is only planned once.
  const planned = new Map<string, Context['result']>();
  const plan = (list: ActivityForm[], c: Choices) => {
    const mine = list.map((f) => toActivity(f, tz));
    const key = JSON.stringify([mine, c]);
    let result = planned.get(key);
    if (!result) planned.set(key, (result = rescue(input, null, tasks, mine, now, c)));
    return result;
  };
  const context = (): Context => ({
    today: '2026-10-26',
    tz,
    forms,
    applied,
    result: plan(forms, choices),
    preview: (drafts) => {
      const next = withDrafts(forms, drafts, now, 7, tz);
      const { clashes } = resolveClashes(itemsBetween(input, Date.parse(now), until, next.forms.map((f) => toActivity(f, tz))), choices.clashes);
      const fresh = new Set(next.added.map((f) => `added:${f.id}`));
      return { added: next.added, replaced: next.replaced, clashes: clashes.filter((c) => !c.choice && (fresh.has(c.keep.id) || fresh.has(c.give.id))) };
    },
    shortIfFree: (dates: ISODate[], ids) => plan(forms.filter((f) => !ids.includes(f.id)), { ...choices, daysOff: dates }).plan.shortH,
    checkStudy: (session) => {
      const trial = (force: boolean) => plan(forms, { ...choices, study: [...(choices.study ?? []), { ...session, force }] }).study.at(-1)!;
      const plain = trial(false);
      const forced = plain.problem && plain.canForce ? trial(true) : null;
      return { problem: plain.problem, canForce: plain.canForce, sleep: plain.sleep, usually: plain.usually, cuts: forced?.cuts.map((c) => clashText(c, tz).title) ?? [], cutIds: forced?.cuts.map((c) => c.id) ?? [] };
    },
    zoneTimes: (date, start, end) => ({ start: localToUtcIso(date, start, tz), end: localToUtcIso(date, end, tz) }),
    // Juggle's way to still fit the work, as the page works it out (slow, so only when a test needs it).
    ...(fit ? { impact: (change: Change) => planImpact({ input, schedule: null, tasks, forms, choices, now, days: 7, tz, current: plan(forms, choices) }, change) } : {}),
  });
  const run = (effects: Effect[]) => {
    for (const e of effects) {
      done.push(e);
      if (e.type === 'add') {
        forms = withDrafts(forms, e.drafts, now, 7, tz).forms;
        choices = { ...choices, clashes: { ...choices.clashes, ...e.choices } };
      }
      if (e.type === 'remove' || e.type === 'freeDays') forms = forms.filter((f) => !(e.type === 'remove' ? e.ids : e.removeIds).includes(f.id));
      if (e.type === 'freeDays') choices = e.times ? { ...choices, timeOff: e.dates.map((d) => ({ start: localToUtcIso(d, e.times!.start, tz), end: localToUtcIso(d, e.times!.end, tz) })) } : { ...choices, daysOff: e.dates };
      if (e.type === 'relieve') choices = { ...choices, overrides: [...choices.overrides, ...e.overrides], speedUp: { ...(choices.speedUp ?? {}), ...e.speedUp } };
      if (e.type === 'unfreeDays') choices = { ...choices, daysOff: [] };
      if (e.type === 'choose') choices = { ...choices, clashes: { ...choices.clashes, [e.id]: e.choice } };
      if (e.type === 'useSuggested') choices = { ...choices, overrides: context().result.offers.filter((o) => o.state !== 'other' && (!e.only || e.only.includes(o.kind))).map((o) => o.id) };
      if (e.type === 'apply') applied = true;
      if (e.type === 'study') choices = { ...choices, study: [...(choices.study ?? []), { taskId: e.taskId, start: e.start, end: e.end, force: e.force }] };
    }
  };
  const take = (t: ReturnType<typeof reply>) => {
    memory = t.memory;
    run(t.effects);
    return t;
  };
  const chat = {
    say: (text: string) => take(reply(text, memory, context())),
    /** A turn from the AI: its reply and actions, checked the way the page checks them. */
    ai: (text: string, actions: AiAction[], said: string) => take(fromAi(text, actions, said, memory, context())),
    press: (id: Parameters<typeof tap>[0]) => take(tap(id, memory, context())),
    prompt: () => currentPrompt(memory, context()),
    forms: () => forms.map((f) => `${f.title} ${f.date} ${f.start}-${f.end}`),
    context,
    done,
    /** Answers yes until nothing is being asked. */
    agree() {
      for (let i = 0; i < 8 && !['idle', 'applied', undefined].includes(chat.prompt()?.kind); i++) chat.press('yes');
    },
  };
  return chat;
}

describe('the rescue chat', { timeout: 30_000 }, () => {
  it('builds one thing up over several messages, typos included', () => {
    const chat = page();
    chat.say('i need to work on mondary and wednesday');
    expect(chat.prompt()).toMatchObject({ kind: 'question', text: 'What time is the work, from start to finish?' });
    chat.say('9 am to 8 pm is what i am pklaning');
    expect(chat.prompt()!.text).toContain('Work on Monday and Wednesday, 9 am to 8 pm');
  });

  it('asks only for the part that is missing', () => {
    const chat = page();
    chat.say('but i need to attedn a inperson meeting on wednesday 6 pm to');
    expect(chat.prompt()!.text).toBe('Got 6 pm. What time does the meeting end?');
    chat.say('8');
    expect(chat.prompt()!.text).toContain('Meeting on Wednesday, 6 pm to 8 pm (a must)');
  });

  it('shows what would be cut before adding anything, then adds and cuts in one yes', () => {
    const chat = page();
    chat.say('work tuesday 8am to 10pm');
    chat.agree();
    chat.say('i have a meeting tuesday 6pm to 8pm');
    const prompt = chat.prompt()!;
    expect(prompt.kind).toBe('drafts');
    expect(prompt.lines.join()).toMatch(/Tuesday: Work gets cut to 8 am – 5:30 pm and 8:30 – 10 pm, so you can make Meeting/);
    expect(chat.forms()).toHaveLength(1);
    chat.press('yes');
    expect(chat.forms()).toHaveLength(2);
    expect(chat.context().result.clashes.filter((c) => !c.choice && c.give.title === 'Work' && c.keep.title === 'Meeting')).toEqual([]);
  });

  it('knows what is already added and copies it to another day', () => {
    const chat = page();
    chat.say('work wednesday 9 am to 8 pm');
    chat.agree();
    expect(chat.say('did you add it in tuesday as wellf for the work').say[0].text).toBe('Not yet, Tuesday isn’t in.');
    expect(chat.prompt()!.text).toContain('Work on Tuesday, 9 am to 8 pm');
    chat.press('yes');
    expect(chat.say('is wednesday added?').say[0].text).toBe('Yes, it’s in:');
    chat.say('thursday too');
    expect(chat.prompt()!.text).toContain('Thursday, 9 am to 8 pm');
  });

  it('changes a time that is already in, replacing it', () => {
    const chat = page();
    chat.say('work wednesday 9am to 8pm');
    chat.agree();
    chat.say('actually wednesday work ends at 5pm');
    expect(chat.prompt()!.lines[0]).toMatch(/^This replaces Work/);
    chat.agree();
    expect(chat.forms()).toEqual(['Work 2026-10-28 09:00-17:00']);
  });

  it('makes a day free after saying what it costs', () => {
    const chat = page();
    chat.say('work wednesday 9am to 5pm');
    chat.agree();
    chat.say('can you make my wednesday entierelly a free day');
    const prompt = chat.prompt()!;
    expect(prompt).toMatchObject({ kind: 'free', text: 'Keep Wed Oct 28 free of study?' });
    expect(prompt.lines).toEqual(expect.arrayContaining(['Take off Work, 9 am to 5 pm']));
    chat.press('yes');
    expect(chat.forms()).toEqual([]);
    expect(chat.context().result.plan.sessions.every((s) => !s.start.startsWith('2026-10-28T1') && !s.start.startsWith('2026-10-28T2'))).toBe(true);
    chat.say('use wednesday again');
    expect(chat.context().result.daysOff).toEqual([]);
  });

  it('does not push the next step, and does it when asked', () => {
    const chat = page();
    chat.say('work wednesday 9am to 5pm');
    chat.agree();
    expect(chat.prompt()!.kind).toBe('idle');
    chat.say('add it to my calendar');
    expect(chat.prompt()!.kind).toBe('apply');
    chat.press('no');
    expect(chat.prompt()!.kind).toBe('idle');
    chat.say('add it to my calendar');
    chat.say('yes');
    expect(chat.prompt()!.kind).toBe('applied');
  });

  it('asks which work a study session is for, then says what it covers and leaves', () => {
    const chat = page();
    chat.say('add a study session on wednesday from 8:00 a.m. to 10:00 a.m.');
    const ask = chat.prompt()!;
    expect(ask).toMatchObject({ kind: 'study', text: 'Which work is the Wednesday 8 – 10 am session for?' });
    const task = chat.context().result.plan.outcomes.find((o) => o.task.needH > 2 && o.task.due > '2026-10-28T18:00:00Z')!.task;
    chat.press(`task:${task.id}`);
    const confirm = chat.prompt()!;
    expect(confirm.text).toContain(`Study ${task.code}`);
    expect(confirm.lines[0]).toMatch(/^Covers 2 h of the/);
    chat.press('yes');
    expect(chat.done.at(-1)).toMatchObject({ type: 'study', taskId: task.id });
    const mine = chat.context().result.plan.sessions.filter((s) => s.chosen);
    expect(mine).toHaveLength(1);
    expect(chat.context().result.study[0].problem).toBeNull();
  });

  it('picks the work from the words when it is named', () => {
    const chat = page();
    const task = chat.context().result.plan.outcomes.filter((o) => o.task.kind === 'study').at(-1)!.task;
    chat.say(`study ${task.code} wednesday 8am to 10am`);
    expect(chat.prompt()!.text).toBe(`Study ${task.code} ${task.title} on Wednesday 8 – 10 am?`);
  });

  it('answers questions, marks progress, removes and admits when lost', () => {
    const chat = page();
    chat.say('work wednesday and thursday 9am to 5pm');
    chat.agree();
    expect(chat.say('what should I do first?').say[0].text).toMatch(/^Start with /);
    expect(chat.say('what doesn’t fit?').say[0].text).toMatch(/fit/);
    const task = chat.context().result.plan.outcomes[0].task;
    chat.say(`i finished the ${task.code} ${task.title}`);
    expect(chat.done.at(-1)).toMatchObject({ type: 'progress', done: 1 });
    chat.say('remove wednesday work');
    expect(chat.forms()).toEqual(['Work 2026-10-29 09:00-17:00']);
    expect(chat.say('remove the dentist').say[0].text).toMatch(/couldn’t find/);
    expect(chat.say('blah blah').say[0].text).toMatch(/didn’t follow/);
  });
});

describe('what the AI may do', { timeout: 30_000 }, () => {
  const blank = { quote: '', title: '', category: 'custom', days: [], dates: [], start: '', end: '', level: 'need', inPerson: true, ids: [], clashId: '', keep: 'suggested', taskId: '', done: 0 } as const;
  const act = (patch: Partial<AiAction>): AiAction => ({ ...blank, days: [], dates: [], ids: [], ...patch }) as AiAction;
  const said = 'i need to work wednesday 9am to 8pm';

  it('adds only what the student’s words say, and asks before adding it', () => {
    const chat = page();
    const good = fromAi('I can add that.', [act({ type: 'add', quote: said, title: 'Work', category: 'work', days: ['WED'], start: '09:00', end: '20:00' })], said, EMPTY_MEMORY, chat.context());
    expect(good.memory.drafts).toMatchObject([{ title: 'Work', days: ['WED'], start: '09:00', end: '20:00' }]);
    expect(good.effects).toEqual([]);
    const made = fromAi('Added.', [act({ type: 'add', quote: said, title: 'Work', category: 'work', days: ['FRI'], start: '07:00', end: '20:00' })], said, EMPTY_MEMORY, chat.context());
    expect(made.memory.drafts).toEqual([]);
    expect(made.say[1].text).toBe('I left this out:');
  });

  it('finds what “that” meant in the student’s earlier words', () => {
    const chat = page();
    const words = 'i work wednesday 9am to 8pm and i must attend a meeting wednesday 6pm to 8pm\nyes do that';
    const out = fromAi('', [act({ type: 'add', quote: 'that', title: 'Meeting', category: 'custom' })], words, EMPTY_MEMORY, chat.context());
    expect(out.memory.drafts).toMatchObject([{ title: 'Meeting', start: '18:00', level: 'must' }]);
    expect(fromAi('', [act({ type: 'add', quote: 'that', title: 'Gym', category: 'exercise' })], words, EMPTY_MEMORY, chat.context()).memory.drafts).toEqual([]);
  });

  it('ignores ids it made up and never lets a must give way', () => {
    const chat = page();
    chat.say('work tuesday 8am to 10pm');
    chat.agree();
    chat.say('i must attend a meeting tuesday 6pm to 8pm');
    chat.press('no');
    const ctx = chat.context();
    const out = fromAi('Done.', [act({ type: 'remove', ids: ['nope'] }), act({ type: 'use_time', ids: ['made-up'] }), act({ type: 'progress', taskId: 'prep:none', done: 1 }), act({ type: 'settle_clash', clashId: 'x|y' })], 'x', EMPTY_MEMORY, ctx);
    expect(out.effects).toEqual([]);
    const task = ctx.result.plan.outcomes[0].task;
    expect(fromAi('OK.', [act({ type: 'progress', taskId: task.id, done: 0.5 }), act({ type: 'progress', taskId: task.id, done: 0.3 })], 'x', EMPTY_MEMORY, ctx).effects).toEqual([{ type: 'progress', taskId: task.id, done: 0.5 }]);
  });

  it('fits work into free time on the days the student named, with times Juggle picks', () => {
    const chat = page();
    const ctx = chat.context();
    const words = 'i can work monday tuesday and wednesday, find me a time after 6';
    const out = fromAi('Here’s what I found.', [act({ type: 'fit_free', quote: words, title: 'Work', category: 'work', days: ['MON', 'TUE', 'WED', 'FRI'], start: '18:00', hours: 2 })], words, EMPTY_MEMORY, ctx);
    const free = [...(ctx.result.free ?? []), ...ctx.result.offers.filter((o) => o.kind === 'free' && o.label === 'Free time')].map((p) => [Date.parse(p.start), Date.parse(p.end)]);
    expect(out.memory.drafts.length).toBeGreaterThan(0);
    for (const d of out.memory.drafts) {
      const { start, end } = ctx.zoneTimes(d.dates[0], d.start, d.end);
      // Inside one free stretch (open, or the calendar's own free time), after 6 pm, at most 2 hours, on a day the student named.
      expect(free.some(([a, b]) => a <= Date.parse(start) && Date.parse(end) <= b)).toBe(true);
      expect(d.start >= '18:00').toBe(true);
      expect(Date.parse(end) - Date.parse(start)).toBeLessThanOrEqual(2 * 3_600_000);
      expect(['1', '2', '3']).toContain(String(new Date(`${d.dates[0]}T12:00:00Z`).getUTCDay()));
    }
    // Friday wasn't in their words, so it isn't used.
    expect(out.say.flatMap((m) => m.lines ?? []).join(' ')).toMatch(/Friday: you didn’t mention that day/);
    // Then the usual question, before anything is added.
    expect(currentPrompt(out.memory, ctx)?.kind).toBe('drafts');
  });

  it('keeps each change when the next one is made, and “all my free hours” means all of them', () => {
    const chat = page();
    const first = 'add shifts on monday tuesday wednesday and thursday, 1 hour each';
    // The model tried a plain add with times it made up: Juggle fits it into free time instead.
    chat.ai('Sure.', [act({ type: 'add', quote: first, title: 'Shift', category: 'work', days: ['MON', 'TUE', 'WED', 'THU'], start: '09:00', end: '10:00' })], first);
    chat.agree();
    const batch1 = chat.forms();
    expect(batch1.length).toBeGreaterThan(0);
    for (const f of chat.context().forms) expect(Number(f.end.slice(0, 2)) * 60 + Number(f.end.slice(3)) - (Number(f.start.slice(0, 2)) * 60 + Number(f.start.slice(3)))).toBeLessThanOrEqual(60);
    const second = `${first}\ncan you also add shifts on all the remaining free hours on those days`;
    chat.ai('Sure.', [act({ type: 'fit_free', quote: 'all the remaining free hours', title: 'Shift', category: 'work', days: ['MON', 'TUE', 'WED', 'THU'] })], second);
    chat.agree();
    // The first batch is still there, with the second added beside it.
    for (const f of batch1) expect(chat.forms()).toContain(f);
    expect(chat.forms().length).toBeGreaterThan(batch1.length);
    // And no free stretch of half an hour or more is left on those days.
    const ctx = chat.context();
    const left = (ctx.result.free ?? []).filter((p) => Date.parse(p.end) - Date.parse(p.start) >= 30 * 60_000 && ['1', '2', '3', '4'].includes(String(new Date(`${p.start.slice(0, 10)}T12:00:00Z`).getUTCDay())) && p.start.slice(0, 10) <= '2026-10-29');
    expect(left.filter((p) => ['2026-10-26', '2026-10-27', '2026-10-28', '2026-10-29'].includes(DateTime.fromISO(p.start, { zone: tz }).toISODate()!))).toEqual([]);
  });

  it('turns a free day into the same yes-or-no question', () => {
    const chat = page();
    const out = fromAi('Sure.', [act({ type: 'free_day', dates: ['2026-10-28', '2020-01-01'] })], 'make wednesday free', EMPTY_MEMORY, chat.context());
    expect(out.memory.freeing).toEqual(['2026-10-28']);
    expect(currentPrompt(out.memory, chat.context())?.kind).toBe('free');
  });

  it('gives the model the plan with ids to refer to', () => {
    const chat = page();
    const state = chatState(EMPTY_MEMORY, chat.context());
    expect(state).toContain('prep:');
    expect(state).toMatch(/Work that doesn’t fit: /);
  });
});

describe('plan data for the AI', { timeout: 30_000 }, () => {
  const facts = ['Term: 2026-08-31 to 2026-12-18.', 'Screens in Juggle (path | name | what it shows):', '- /week | Calendar | Your week', '', 'Weeks ahead (key | load):', '- week:2026-10-26 | 127%'].join('\n');
  const plan = page();
  const on = (path: string, name: string, extra: Partial<Context> = {}): Context => ({ ...plan.context(), facts, path, page: name, ...extra });

  it('puts what changes least first and where the student is last, so most of a turn is billed as cached', () => {
    const text = chatState(EMPTY_MEMORY, on('/week', 'Calendar'), 'Monday 9 am Study');
    const at = (s: string) => text.indexOf(s);
    expect(at('Term: 2026-08-31')).toBeLessThan(at('Every deadline left this term'));
    expect(at('Every deadline left this term')).toBeLessThan(at('Work that doesn’t fit'));
    expect(at('Work that doesn’t fit')).toBeLessThan(at('The student is on this screen of Juggle: Calendar, path /week.'));
    expect(at('Question Juggle is waiting on')).toBeLessThan(at('What the open screen (Calendar) shows right now'));
    expect(text.endsWith('Monday 9 am Study')).toBe(true);
    // Everything before the student's place reads the same on another screen.
    const other = chatState(EMPTY_MEMORY, on('/rescue', 'Rescue plan'), 'Other screen');
    const head = text.slice(0, at('== Right now =='));
    expect(other.startsWith(head)).toBe(true);
  });

  it('sends a voice call only the parts that changed, in full, and nothing when nothing did', () => {
    const base = planParts(EMPTY_MEMORY, on('/rescue', 'Rescue plan'), 'Rescue screen');
    expect(planChanges(base, planParts(EMPTY_MEMORY, on('/rescue', 'Rescue plan'), 'Rescue screen'))).toBe('');
    const moved = planChanges(base, planParts(EMPTY_MEMORY, on('/week', 'Calendar'), 'Week screen'));
    expect(moved).toContain('The student is on this screen of Juggle: Calendar, path /week.');
    expect(moved).toContain('Week screen');
    expect(moved).not.toContain('Every deadline left this term');
    expect(moved.length).toBeLessThan(planText(base).length / 4);
    // A part that is gone is said to be gone.
    expect(planChanges(base, planParts(EMPTY_MEMORY, on('/rescue', 'Rescue plan')))).toMatch(/shows right now, as text:\n- none now$/);
  });

  it('keeps under the limit by cutting only the facts', () => {
    const big = `${facts}\n\nMarks entered:\n${'- a mark line\n'.repeat(5000)}- last`;
    const text = chatState(EMPTY_MEMORY, on('/week', 'Calendar', { facts: big }), 'screen');
    expect(text.length).toBeLessThanOrEqual(PLAN_LIMIT);
    expect(text).toContain('Question Juggle is waiting on');
    expect(text.endsWith('screen')).toBe(true);
  });
});

describe('voice calls', () => {
  it('reads loosely filled calls safely', () => {
    expect(actionOf('answer_question', { answer: 'No' })).toEqual({ type: 'answer', answer: 'no' });
    expect(actionOf('answer_question', { answer: ' Yes ' })).toEqual({ type: 'answer', answer: 'yes' });
    expect(actionOf('add_commitment', { quote: 'work monday 9am to 5pm', day: 'Monday' })).toMatchObject({ type: 'add', days: ['MON'], level: '' });
    expect(actionOf('book_flight', {})).toBeNull();
  });
});

describe('AI study sessions', { timeout: 30_000 }, () => {
  it('asks which work when the AI leaves it out, and ignores a made-up one', () => {
    const chat = page();
    const ask = (taskId: string) => fromAi('', [{ ...actionOf('add_study', { date: '2026-10-28', start: '08:00', end: '10:00', taskId })!, type: 'add_study' } as AiAction], '', EMPTY_MEMORY, chat.context());
    expect(currentPrompt(ask('').memory, chat.context())?.text).toMatch(/^Which work is the Wednesday 8 – 10 am session for\?/);
    expect(currentPrompt(ask('prep:made-up').memory, chat.context())?.text).toMatch(/^Which work/);
    const task = chat.context().result.plan.outcomes.filter((o) => o.task.kind === 'study').at(-1)!.task;
    expect(currentPrompt(ask(task.id).memory, chat.context())?.text).toMatch(/^Study /);
    expect(fromAi('', [actionOf('add_study', { start: '09:00', end: '11:00' }) as AiAction], '', EMPTY_MEMORY, chat.context()).say[0].text).toBe('I left this out:');
  });
});

describe('voice yes after the AI asked first', { timeout: 30_000 }, () => {
  it('finds “today” in the student’s words when the AI says the weekday', () => {
    const chat = page();
    const words = 'So I need to work today around 5:00 p.m. to 9:00 p.m.\nyes';
    const call = actionOf('add_commitment', { quote: 'yes', title: 'Work', category: 'work', days: ['MON'], start: '17:00', end: '21:00' }) as AiAction;
    // The page's "today" is Monday Oct 26 in this test.
    expect(fromAi('', [call], words, EMPTY_MEMORY, chat.context()).memory.drafts).toMatchObject([{ title: 'Work', dates: ['2026-10-26'], start: '17:00', end: '21:00' }]);
  });
});

describe('using a busy time anyway', { timeout: 30_000 }, () => {
  it('asks, shows what it cuts, and on yes puts the session in and cuts the shift', () => {
    const chat = page();
    chat.say('i need to work wednesday 9am to 8pm');
    chat.agree();
    const task = chat.context().result.plan.outcomes.filter((o) => o.task.kind === 'study' && o.task.due > '2026-10-29T00:00:00Z').at(-1)!.task;
    chat.say(`study ${task.code} wednesday 5pm to 8pm`);
    const ask = chat.prompt()!;
    expect(ask.text).toMatch(/^Wednesday 5 – 8 pm isn’t free \(work \(need to\)\)\. Use it for .* anyway\?$/);
    expect(ask.lines.join()).toMatch(/leave Work at 5 pm/);
    chat.press('yes');
    const result = chat.context().result;
    expect(result.study[0]).toMatchObject({ problem: null, session: { force: true } });
    expect(result.plan.sessions).toContainEqual(expect.objectContaining({ taskId: task.id, chosen: true }));
    expect(result.clashes.filter((c) => !c.choice)).toEqual([]);
    const work = result.items.find((i) => i.kind === 'work')!;
    expect(work.held.at(-1)!.end < '2026-10-29T00:00:00Z').toBe(true); // cut before 5 pm Calgary (23:00 UTC)
  });

  it('asks before using the core of the night', () => {
    const chat = page();
    const task = chat.context().result.plan.outcomes.filter((o) => o.task.kind === 'study').at(-1)!.task;
    const night = chat.context().checkStudy({ taskId: task.id, start: '2026-10-28T09:00:00Z', end: '2026-10-28T11:00:00Z' }); // 3 to 5 am
    expect(night).toMatchObject({ canForce: true, sleep: true, problem: expect.stringMatching(/sleep/) });
  });

  it('before adding work over other things, says what moves and how the work still gets done, and does it in one yes', () => {
    const chat = page({ fit: true });
    chat.say('i need to work tuesday wednesday and thursday 9am to 8pm, it cannot be adjusted');
    const asked = chat.prompt()!;
    expect(asked.kind).toBe('drafts');
    expect(asked.lines.join(' ')).toMatch(/of planned study has to move/);
    expect(asked.lines).toEqual(expect.arrayContaining([expect.stringMatching(/^To (still get it all done in time|fit as much as I can), I’d also:$/)]));
    expect(asked.replies.map((r) => r.id)).toEqual(expect.arrayContaining(['yes', 'plain', 'no']));
    // Where the moved study goes, work by work ("ENTI 333 …: Tue 9 – 10:30 am → Mon 1 – 2:30 pm").
    expect(asked.lines.some((l) => / → /.test(l))).toBe(true);
    // The calendar can draw the same change before the yes.
    expect(asked.change?.drafts?.length).toBeGreaterThan(0);
    const preview = chat.context().impact!(asked.change!);
    expect(preview.plan).toBeDefined();
    for (const m of preview.moves) for (const p of m.to) expect(preview.plan!.plan.sessions.some((s) => s.taskId === m.taskId && s.start === p.start)).toBe(true);
    const promised = chat.context().impact!({ drafts: chat.context().result && [] }).shortBefore;
    const said = planImpact({ input, schedule: null, tasks, forms: [], choices: NO_CHOICES, now, days: 7, tz, current: chat.context().result }, { drafts: readCommitments('i need to work tuesday wednesday and thursday 9am to 8pm, it cannot be adjusted', '2026-10-26').items });
    chat.press('yes');
    expect(chat.done.some((e) => e.type === 'relieve')).toBe(true);
    // What the confirmation said is what happens: the plan ends up no worse than it promised.
    expect(chat.context().result.plan.shortH).toBeLessThanOrEqual(said.shortLeft + 1);
    expect(said.shortBefore).toBe(promised);
  });

  it('keeps some hours free without dropping the work that was there', () => {
    const chat = page({ fit: true });
    const study = chat.context().result.plan;
    const hours = (p: typeof study) => p.outcomes.reduce((sum, o) => sum + o.plannedH, 0) + p.shortH;
    chat.say('keep tuesday and wednesday free from 2pm to 6pm');
    const asked = chat.prompt()!;
    expect(asked).toMatchObject({ kind: 'free', text: expect.stringContaining('Tue Oct 27 and Wed Oct 28, 2 pm to 6 pm, free of study?') });
    chat.press('yes');
    const after = chat.context().result.plan;
    for (const s of after.sessions) {
      const local = s.start.slice(0, 10);
      if (local === '2026-10-27' || local === '2026-10-28') expect(Date.parse(s.end) <= Date.parse(localToUtcIso(local, '14:00', tz)) || Date.parse(s.start) >= Date.parse(localToUtcIso(local, '18:00', tz))).toBe(true);
    }
    // Moved, not dropped: the same hours are planned or reported short, less only what the student
    // agreed to do faster.
    const relief = chat.done.find((e) => e.type === 'relieve');
    const faster = relief?.type === 'relieve' ? Object.values(relief.speedUp).reduce((a, b) => a + b, 0) : 0;
    expect(hours(after) + faster).toBeCloseTo(hours(study), 1);
    for (const cut of Object.entries(relief?.type === 'relieve' ? relief.speedUp : {})) {
      const task = tasks.find((t) => t.id === cut[0])!;
      expect(cut[1]).toBeLessThanOrEqual(task.needH * 0.2 + 0.01);
    }
  });
});
