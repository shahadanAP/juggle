// The AI side of the rescue chat. The model talks and proposes actions from a fixed list; this file
// decides what it may do. Every action is checked here against the student's own words and the plan
// as it stands: a new commitment must be in what they typed, ids must exist, a must-do never gives way.
// Adding things and freeing days still wait for the student's yes, exactly as in the rules chat.
import { formatHours } from '../../lib/format';
import { DESTINATIONS } from '../../lib/nav';
import { groundDrafts, slotsIn, type ClashChoice } from '../../logic';
import type { AiAction } from '../../lib/api';
import { currentPrompt, type Context, type Effect, type Memory, type Message, type Turn } from './chatModel';
import { at, clashText, offerText, range, taskName } from './rescueText';

const DONE_STEPS = [0, 0.25, 0.5, 0.75, 1];

/** Where the chat may change things. Everywhere else it only reads. */
export const WRITE_PAGE = '/rescue';
const WRITES: AiAction['type'][] = ['add', 'add_study', 'remove', 'free_day', 'allow_study', 'settle_clash', 'use_time', 'progress', 'put_in_calendar'];
export const canWriteOn = (path?: string) => !path || path === WRITE_PAGE;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** The plan as plain text with ids, for the model to read as data. */
export function chatState(memory: Memory, ctx: Context): string {
  const { result, tz, forms } = ctx;
  const { plan } = result;
  const name = new Map(plan.outcomes.map((o) => [o.task.id, taskName(o.task)]));
  const prompt = currentPrompt(memory, ctx);
  const section = (title: string, lines: string[]) => [title, ...(lines.length ? lines.map((l) => `- ${l}`) : ['- none'])];
  return [
    ...(ctx.page ? [`The student is on this screen of Juggle: ${ctx.page}.`] : []),
    canWriteOn(ctx.path)
      ? 'Permissions here: read everything, and propose changes (the student confirms each).'
      : 'Permissions here: read only. A change the student asks for takes them to the Rescue plan screen first, where it is proposed for their OK; say so ("I’ll take you to your Rescue plan to add that").',
    `Time zone: ${tz}. The study plan below covers the next ${ctx.planDays ?? 7} days only${plan.outcomes.length ? `, until ${at(plan.outcomes.at(-1)!.task.due, tz, 'cccc LLL d')}` : ''}. Questions about deadlines are answered from the full list of deadlines, which covers the whole term.`,
    `Work that doesn’t fit: ${formatHours(plan.shortH)}.`,
    ...section(
      'Deadlines (task id | name | due | hours still to do | hours short):',
      plan.outcomes.map((o) => `${o.task.id} | ${taskName(o.task)} | ${at(o.task.due, tz, 'ccc LLL d h:mm a')} | ${formatHours(o.task.needH)} | ${o.shortH ? formatHours(o.shortH) : '0'}`),
    ),
    ...section(
      `Every deadline left this term: exactly ${(ctx.deadlines ?? []).filter((d) => !d.past).length}, soonest first (key | course | what | kind | due | weight):`,
      (ctx.deadlines ?? []).filter((d) => !d.past).slice(0, 80).map((d) => `${d.key ?? '-'} | ${d.code} | ${d.title} | ${d.kind} | ${d.due ? at(d.due, tz, 'ccc LLL d h:mm a') : 'date not set yet'} | ${d.weightPct ? `${d.weightPct}%` : '-'}`),
    ),
    ...section(
      'Deadlines already passed in the last four weeks (key | course | what | was due):',
      (ctx.deadlines ?? []).filter((d) => d.past).map((d) => `${d.key ?? '-'} | ${d.code} | ${d.title} | ${at(d.due!, tz, 'ccc LLL d h:mm a')}`),
    ),
    ...section('Things the student added (id | name | when | firmness):', forms.map((f) => `${f.id} (key added:${f.id}) | ${f.title} | ${f.date} ${f.start}-${f.end} | ${f.level}`)),
    ...section(
      'Clashes waiting for an answer (clash id | suggestion | can the other one be kept instead):',
      result.clashes.filter((c) => !c.choice).map((c) => `${c.id} | ${clashText(c, tz).title}. ${clashText(c, tz).detail} | ${c.canSwap ? `yes: keep ${c.give.title}` : 'no'}`),
    ),
    ...section('Clashes already settled:', result.clashes.filter((c) => c.choice).map((c) => clashText(c, tz).title)),
    ...section(
      'Extra study time Juggle can offer (id | what | adds | state):',
      result.offers.map((o) => `${o.id} | ${offerText(o, tz).title} | ${formatHours(o.addsH)} | ${o.state === 'confirmed' ? 'in use' : o.state}`),
    ),
    ...section('Days kept free of study:', result.daysOff),
    ...section('Protected time and blocks the student placed, in the plan’s days (study goes around them):', result.background.map((b) => `${b.title} ${at(b.start, tz, 'ccc LLL d')} ${range(b.start, b.end, tz)}`).slice(0, 40)),
    ...section('Study sessions the student chose:', result.study.map(({ session, problem }) => `${name.get(session.taskId) ?? session.taskId} ${at(session.start, tz, 'ccc')} ${range(session.start, session.end, tz)}${problem ? ` (not placed: ${problem})` : ''}`)),
    ...section('Planned study, in order (first 15):', plan.sessions.slice(0, 15).map((s) => `${at(s.start, tz, 'ccc LLL d')} ${range(s.start, s.end, tz)} ${name.get(s.taskId)}`)),
    `Question Juggle is waiting on: ${prompt && prompt.kind !== 'idle' ? `${prompt.text} ${prompt.lines.join('; ')}` : 'none'}`,
    ...(ctx.facts ? ['', '== Everything else in Juggle ==', ctx.facts] : []),
  ].join('\n');
}

/**
 * Turns the model's answer into a chat turn: its reply, then only the actions that pass the checks.
 * `said` is everything the student has typed, which a new commitment must come from.
 */
export function fromAi(reply: string, actions: AiAction[], said: string, memory: Memory, ctx: Context): Turn {
  const { result, forms } = ctx;
  let next: Memory = { ...memory, wantApply: false, wantRoom: false };
  const effects: Effect[] = [];
  const dropped: string[] = [];
  let link: Message['link'];

  // A change asked for on a read-only screen: go to the plan first, and propose it there.
  if (!canWriteOn(ctx.path) && actions.some((a) => WRITES.includes(a.type))) effects.push({ type: 'show', to: WRITE_PAGE, focus: [] });

  for (const a of actions) {
    switch (a.type) {
      case 'add': {
        // A voice model may leave parts out; the student's own words fill them in.
        const words = slotsIn(a.quote, ctx.today);
        const draft = {
          quote: a.quote,
          title: a.title || words.title || 'Busy',
          category: a.category !== 'custom' ? a.category : (words.category ?? 'custom'),
          days: a.days.length ? a.days : words.days,
          dates: (a.dates.length ? a.dates : words.dates).filter((d) => DATE.test(d)),
          start: a.start || words.start || '',
          end: a.end || words.end || '',
          level: a.level || words.level || 'need',
          inPerson: a.inPerson,
        };
        const checked = groundDrafts(said, [draft], ctx.today);
        // Only the line the model gave, if it matched; anything the rules found on their own is left out here.
        const same = (d: typeof draft) => d.start === draft.start && d.end === draft.end && d.days.join() === draft.days.join() && d.dates.every((x) => draft.dates.includes(x));
        let ok = checked.items.filter(same);
        // A quote like "that" points nowhere; what the student really said earlier still counts when
        // exactly one thing in their words fits what was asked for.
        if (!ok.length) {
          // "Sunday" and "today" (when today is Sunday) are the same day.
          const weekdays = (d: { days: string[]; dates: string[] }) => new Set([...d.days, ...d.dates.map((x) => ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'][new Date(`${x}T12:00:00Z`).getUTCDay()])]);
          const sameDays = (d: typeof draft) => {
            const [mine, theirs] = [weekdays(draft), weekdays(d)];
            return mine.size === 0 || [...mine].every((x) => theirs.has(x));
          };
          const fits = (d: typeof draft) => (d.category === draft.category || d.title.toLowerCase() === draft.title.toLowerCase()) && sameDays(d) && (!draft.start || d.start === draft.start) && (!draft.end || d.end === draft.end);
          const options = checked.items.filter(fits).filter((d) => !forms.some((f) => f.title === d.title && f.start === d.start && f.end === d.end));
          if (options.length === 1) ok = options;
        }
        if (ok.length) next = { ...next, drafts: [...next.drafts, ...ok.filter((d) => !next.drafts.some((x) => JSON.stringify(x) === JSON.stringify(d)))] };
        else {
          const heardAs = [...draft.days.map((d) => d[0] + d.slice(1).toLowerCase()), ...draft.dates].join(', ');
          dropped.push(`${draft.title}${heardAs || draft.start ? ` (${[heardAs, draft.start && draft.end ? `${draft.start}–${draft.end}` : ''].filter(Boolean).join(' ')})` : ''}: I couldn’t match the day and times to your words`);
        }
        break;
      }
      case 'add_study': {
        const date = a.dates.find((d) => DATE.test(d) && d >= ctx.today);
        const ok = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
        if (!date || !ok(a.start) || !ok(a.end) || a.end <= a.start) {
          dropped.push('the study session: I need the day and both times');
          break;
        }
        // An id that isn't real is dropped, and the app asks which work instead.
        const taskId = result.plan.outcomes.some((o) => o.task.id === a.taskId) ? a.taskId : undefined;
        next = { ...next, studying: { ...ctx.zoneTimes(date, a.start, a.end), taskId } };
        break;
      }
      case 'remove': {
        const ids = a.ids.filter((id) => forms.some((f) => f.id === id));
        if (ids.length) effects.push({ type: 'remove', ids });
        break;
      }
      case 'free_day': {
        // Only some hours ("Tuesday 2 to 6") when both times are given; otherwise the whole day.
        const ok = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
        const times = ok(a.start) && ok(a.end) && a.end > a.start ? { start: a.start, end: a.end } : undefined;
        const dates = a.dates.filter((d) => DATE.test(d) && d >= ctx.today && (times || !result.daysOff.includes(d)));
        if (dates.length) next = { ...next, freeing: [...new Set([...next.freeing, ...dates])].sort(), freeTimes: times };
        break;
      }
      case 'allow_study': {
        const dates = a.dates.filter((d) => result.daysOff.includes(d));
        if (dates.length) effects.push({ type: 'unfreeDays', dates });
        break;
      }
      case 'settle_clash': {
        const clash = result.clashes.find((c) => c.id === a.clashId && !c.choice);
        if (!clash) break;
        const choice: ClashChoice = a.keep === 'other' && clash.canSwap ? 'swap' : 'accept';
        if (a.keep === 'other' && !clash.canSwap) dropped.push(`${clash.keep.title} is a must, so it stays`);
        effects.push({ type: 'choose', id: clash.id, choice });
        break;
      }
      case 'use_time':
        for (const id of a.ids) if (result.offers.some((o) => o.id === id && o.state !== 'confirmed')) effects.push({ type: 'toggleTime', id });
        break;
      case 'progress':
        if (result.plan.outcomes.some((o) => o.task.id === a.taskId) && DONE_STEPS.includes(a.done)) effects.push({ type: 'progress', taskId: a.taskId, done: a.done });
        break;
      case 'put_in_calendar':
        next = { ...next, wantApply: true };
        break;
      case 'open_page': {
        // Only real screens. Juggle goes there and lights up what it is talking about.
        const page = DESTINATIONS.find((d) => d.to === (a.page || ctx.path || '').split('?')[0]);
        const focus = (a.focus ?? []).map((f) => String(f).slice(0, 80)).filter(Boolean).slice(0, 4);
        if (page && !effects.some((e) => e.type === 'show') && !(actions.some((x) => WRITES.includes(x.type)) && !canWriteOn(ctx.path))) effects.push({ type: 'show', to: page.to, focus });
        break;
      }
    }
  }
  const say: Message[] = reply ? [{ text: reply, ...(link ? { link } : {}) }] : link ? [{ text: '', link }] : [];
  if (dropped.length) say.push({ text: 'I left this out:', lines: dropped });
  return { memory: next, say, effects };
}
