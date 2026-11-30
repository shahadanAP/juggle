// The AI side of the rescue chat. The model talks and proposes actions from a fixed list; this file
// decides what it may do. Every action is checked here against the student's own words and the plan
// as it stands: a new commitment must be in what they typed, ids must exist, a must-do never gives way.
// Adding things and freeing days still wait for the student's yes, exactly as in the rules chat.
import { DateTime } from 'luxon';
import { formatHours, toLocalDate } from '../../lib/format';
import { DESTINATIONS } from '../../lib/nav';
import { groundDrafts, isStudyFree, slotsIn, type ClashChoice } from '../../logic';
import type { AiAction } from '../../lib/api';
import { currentPrompt, describeDraft, editTurn, tap, type Context, type Effect, type Memory, type Message, type Turn } from './chatModel';
import type { CalendarEntry, CalendarOp } from './calendarOps';
import { WRITE_PAGE, canWriteOn } from './writePages';

export { WRITE_PAGE, canWriteOn };
import { at, clashText, offerText, range, taskName } from './rescueText';

const DONE_STEPS = [0, 0.25, 0.5, 0.75, 1];

const WRITES: AiAction['type'][] = ['add', 'fit_free', 'add_study', 'remove', 'move', 'free_day', 'allow_study', 'end_classes', 'settle_clash', 'use_time', 'progress', 'put_in_calendar', 'undo'];
/** Changes made straight on the calendar, wherever the student is. */
const ON_CALENDAR: AiAction['type'][] = ['remove', 'move', 'add_study', 'free_day', 'allow_study', 'end_classes', 'undo'];
/** The assistant saying it has done something: only ever true when the app did it. */
const CLAIMS = /\b(i(’|'| ha)ve (added|removed|moved|changed|scheduled|suggested|updated|cancell?ed|deleted|put)|i (added|removed|moved|changed|scheduled|updated|deleted)|i(’|'| wi)ll (make|add|move|remove|change|update|put|do)\b|^(done|added|removed|moved|updated|deleted)\b)/i;
/** Words naming study, so "work" in the same breath means working on it. */
const STUDY_WORDS = /\b(stud(y|ying|ies)|course ?work|course|assignment|exam|midterm|final|prep|revis\w*|homework|reading|project|lab|quiz|essay|paper|portfolio|[a-z]{3,4} ?\d{3})\b/i;
/** Words that ask Juggle to choose the time. */
const FIND_TIME = /\b((free|spare|open|empty) (time|hours?|slots?|spots?)|(in|on|to) my free|when(ever)? i(’|')?(m| am) free|available|find|whenever|fit (it|them|work|in)|somewhere)\b/i;
/** "from 8 am till 10 pm", "around 4 to 8": both ends said. */
const BOTH_ENDS = /\d[\d:. ]*(a\.?m\.?|p\.?m\.?)?\s*(to|till|til|until|-|–)\s*(around\s+|about\s+)?\d/i;

/**
 * What the student plainly asked for, whatever the model picked: exact hours are added at those
 * hours (never fitted elsewhere), and "work" with its hours is their job, not study.
 */
function plainly(a: AiAction, latest: string): AiAction {
  const timed = /^([01]\d|2[0-3]):[0-5]\d$/.test(a.start) && /^([01]\d|2[0-3]):[0-5]\d$/.test(a.end) && a.end > a.start;
  if (!timed) return a;
  if (a.type === 'fit_free' && BOTH_ENDS.test(latest) && !FIND_TIME.test(latest)) return { ...a, type: 'add' };
  if (a.type === 'add_study' && !a.taskId && /\bwork(ing)?\b|\bshift\b/i.test(latest) && !STUDY_WORDS.test(latest)) return { ...a, type: 'add', title: 'Work', category: 'work', quote: a.quote || latest, hours: 0 };
  return a;
}

/**
 * The days to keep free: what the student said wins over the dates the model worked out, which can
 * be a day out ("Saturday and Sunday" arriving as Sunday and Monday).
 */
function daysSaid(a: AiAction, latest: string, ctx: Context): string[] {
  const given = datesFor(a, ctx);
  const words = latest.toLowerCase();
  // Only when the words are plainly about this: a voice transcript can lag behind the request.
  if (!/\b(free|off|no (study|course ?work)|without)\b/.test(words)) return given;
  const named = WEEKDAY_NAMES.flatMap((name, day) => (new RegExp(`\\b${name}\\b`).test(words) || (/\bweekend\b/.test(words) && (day === 0 || day === 6)) ? [day] : []));
  if (!named.length) return given;
  const weekday = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();
  const soonest = (day: number) => {
    let d = DateTime.fromISO(ctx.today);
    while (weekday(d.toISODate()!) !== day) d = d.plus({ days: 1 });
    return d.toISODate()!;
  };
  // "From Monday to Wednesday" names the ends only: the model's days in between stay.
  if (/\b(to|through|till|until)\b\s+(mon|tues|wednes|thurs|fri|satur|sun)day/.test(words)) return given;
  return named.flatMap((day) => { const mine = given.filter((d) => weekday(d) === day); return mine.length ? mine : [soonest(day)]; }).sort();
}

/** Words that say sleep time may be used. */
const SLEEP_OK = /\b(overr?ide|ignore (that|it|my sleep|the sleep)|even (if|though)|(wake|waking|be|get|getting) (up )?(early|then|by then|before)|wake up early|i(’|')?(ll| will| am|m) (be )?(up|awake)|stay(ing)? up|(that(’|')?s|it(’|')?s) (ok|okay|fine|alright|all right)|don(’|')?t (mind|care)|anyway)\b/i;
const AGREES = /\b(yes|yeah|yep|sure|ok(ay)?|go ahead|do it|please do)\b/i;
/** Words that ask for the last change to be taken back. */
const UNDO = /\b(undo|revert|reverse|restore|go back|(take|put|change|switch|bring) (it|that|this|them|those) back|cancel (that|it|this|the change)|never ?mind|didn(’|')?t mean|not what i)\b/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const WEEKDAY_NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const SHORTEST_MIN = 30;
const hhmm = (iso: string, tz: string) => DateTime.fromISO(iso, { zone: tz }).toFormat('HH:mm');

/** The dates a fit_free asks for: its own, or the next date of each weekday, within the days planned. */
function datesFor(a: AiAction, ctx: Context): string[] {
  const span = ctx.planDays ?? 7;
  const all: string[] = [];
  for (let d = DateTime.fromISO(ctx.today); all.length < span; d = d.plus({ days: 1 })) all.push(d.toISODate()!);
  const byDay = a.days.flatMap((w) => all.filter((d) => ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'][new Date(`${d}T12:00:00Z`).getUTCDay()] === w).slice(0, 1));
  // A named date may be further off than the days being planned.
  return [...new Set([...a.dates.filter((d) => DATE.test(d) && d >= ctx.today), ...byDay])].sort();
}

/**
 * "Find me time to work Monday to Wednesday, after 6": on each day, the longest free stretch inside
 * the limits, up to the hours asked for. Every day must be one the student named (or "today",
 * "tomorrow"); a day without free time says so rather than taking study time.
 */
export function fitFree(a: AiAction, said: string, ctx: Context): { drafts: Memory['drafts']; notes: string[] } {
  const words = said.toLowerCase();
  const tz = ctx.tz;
  const named = (date: string) => {
    const w = new Date(`${date}T12:00:00Z`).getUTCDay();
    const name = WEEKDAY_NAMES[w];
    const tomorrow = DateTime.fromISO(ctx.today).plus({ days: 1 }).toISODate();
    return words.includes(name) || new RegExp(`\\b${name.slice(0, 3)}\\b`).test(words) || (date === ctx.today && words.includes('today')) || (date === tomorrow && words.includes('tomorrow')) || words.includes(date);
  };
  const drafts: Memory['drafts'] = [];
  const notes: string[] = [];
  const ok = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
  const maxMin = a.hours && a.hours > 0 ? Math.round(a.hours * 4) * 15 : Infinity;
  const lastPlanned = DateTime.fromISO(ctx.today).plus({ days: (ctx.planDays ?? 7) - 1 }).toISODate()!;
  for (const date of datesFor(a, ctx)) {
    const day = at(`${date}T12:00:00`, tz, 'cccc');
    if (!named(date)) {
      notes.push(`${day}: you didn’t mention that day`);
      continue;
    }
    // On the calendar itself (and past the days the plan covers) free means nothing is saved there:
    // study that is only being planned never blocks it.
    if (ctx.freeOn && ((ctx.direct && ctx.path !== WRITE_PAGE) || date > lastPlanned)) {
      const want = maxMin === Infinity ? 120 : maxMin;
      const found = ctx.freeOn(date, want, ok(a.start) ? a.start : undefined, ok(a.end) ? a.end : undefined);
      if (found) drafts.push({ quote: a.quote || said.slice(-200), title: a.title || 'Work', category: a.category, days: [], dates: [date], start: hhmm(found.start, tz), end: hhmm(found.end, tz), level: a.level || 'need', inPerson: a.inPerson });
      else notes.push(`${day}: no free ${formatHours(want / 60)} there`);
      continue;
    }
    const from = ok(a.start) ? DateTime.fromISO(`${date}T${a.start}`, { zone: tz }).toMillis() : -Infinity;
    const until = ok(a.end) ? DateTime.fromISO(`${date}T${a.end}`, { zone: tz }).toMillis() : Infinity;
    // Time nothing is planned in first; then the free time the calendar keeps for the student
    // ("Free time"), which is theirs to spend on work if they want.
    const own = (ctx.result.free ?? []).filter((p) => DateTime.fromISO(p.start, { zone: tz }).toISODate() === date);
    const social = ctx.result.offers.filter((o) => o.kind === 'free' && o.label === 'Free time' && o.date === date);
    // Whatever is already there is cut out first: what the student added (an earlier batch of shifts),
    // classes, work, and planned study. So a second request never lands on the first.
    const taken = [...ctx.result.items.flatMap((i) => i.held), ...ctx.result.plan.sessions].map((p) => ({ startMs: Date.parse(p.start), endMs: Date.parse(p.end) }));
    const cut = (p: { startMs: number; endMs: number }) =>
      taken
        .filter((t) => t.startMs < p.endMs && p.startMs < t.endMs)
        .sort((x, y) => x.startMs - y.startMs)
        .reduce<{ startMs: number; endMs: number }[]>((parts, t) => parts.flatMap((q) => (t.startMs < q.endMs && q.startMs < t.endMs ? [{ startMs: q.startMs, endMs: t.startMs }, { startMs: t.endMs, endMs: q.endMs }] : [q])), [p]);
    const stretches = [...own, ...social]
      .filter((p) => DateTime.fromISO(p.start, { zone: tz }).toISODate() === date)
      .flatMap((p) => cut({ startMs: Math.max(Date.parse(p.start), from), endMs: Math.min(Date.parse(p.end), until) }))
      .filter((p) => p.endMs - p.startMs >= SHORTEST_MIN * 60_000)
      .sort((x, y) => y.endMs - y.startMs - (x.endMs - x.startMs) || x.startMs - y.startMs);
    const limits = `${ok(a.start) ? ` after ${at(`${date}T${a.start}:00`, tz, 'h:mm a').replace(':00', '').toLowerCase()}` : ''}${ok(a.end) ? ` before ${at(`${date}T${a.end}:00`, tz, 'h:mm a').replace(':00', '').toLowerCase()}` : ''}`;
    if (!stretches.length) {
      notes.push(`${day}: no free time${limits}; study fills it`);
      continue;
    }
    // Longest stretches first, until the hours asked for are used (all of them when none were asked).
    let budget = maxMin;
    let took = 0;
    const picked: { startMs: number; minutes: number }[] = [];
    for (const p of stretches) {
      if (budget < SHORTEST_MIN) break;
      const minutes = Math.floor(Math.min(budget, (p.endMs - p.startMs) / 60_000) / 15) * 15;
      if (minutes < SHORTEST_MIN) continue;
      picked.push({ startMs: p.startMs, minutes });
      budget -= minutes;
      took += minutes;
    }
    for (const p of picked.sort((x, y) => x.startMs - y.startMs)) {
      const start = new Date(p.startMs).toISOString();
      const end = new Date(p.startMs + p.minutes * 60_000).toISOString();
      drafts.push({ quote: a.quote || said.slice(-200), title: a.title || 'Work', category: a.category, days: [], dates: [date], start: hhmm(start, tz), end: hhmm(end, tz), level: a.level || 'need', inPerson: a.inPerson });
    }
    if (a.hours && took < a.hours * 60) notes.push(`${day}: only ${formatHours(took / 60)} free${limits}, so that’s all I put in`);
  }
  return { drafts, notes };
}

/** The student's latest message: what they're asking for now. */
const lastSaid = (said: string) => said.split('\n').filter(Boolean).at(-1) ?? '';

/** Their latest words ask for free time: "free / remaining / available hours", or days with no times. */
export function wantsFreeTime(said: string): boolean {
  const last = lastSaid(said).toLowerCase();
  if (/\b(free|remaining|available|spare|open|empty|rest of the)\b.*\b(hours?|time|slots?)\b|\bwhen(ever)? i'?m free\b|\bfind (me )?(a )?time\b/.test(last)) return true;
  const named = /\b(mon|tue|wed|thu|fri|sat|sun)[a-z]*\b|\btoday\b|\btomorrow\b/.test(last);
  const clock = /\b\d{1,2}(:\d{2})?\s*(am|pm|a\.m\.|p\.m\.)|\b\d{1,2}:\d{2}\b|\bnoon\b|\b(from|at|after|until|till|to)\s+\d/.test(last);
  return named && !clock;
}

/** "3 hours each", "for 2.5 h": the hours asked for on each day; 0 for all the free time there is. */
export function hoursAsked(said: string): number {
  const last = lastSaid(said).toLowerCase();
  if (/\b(all|every|whole|remaining|rest of)\b/.test(last) && !/\b\d+(\.\d+)?\s*(h|hrs?|hours?)\b/.test(last)) return 0;
  const m = /\b(\d+(?:\.\d+)?)\s*(?:h|hrs?|hours?)\b/.exec(last) ?? /\b(one|two|three|four|five|six|seven|eight)\s+hours?\b/.exec(last);
  if (!m) return 0;
  const words: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8 };
  return words[m[1]] ?? Number(m[1]);
}

/** One part of the plan data the AI reads. `key` names the part and stays the same while its text changes. */
export interface PlanPart {
  key: string;
  text: string;
}

/** The most plan data sent at once (the server takes up to 40,000 characters, see api/ai/_lib/chat.ts). */
export const PLAN_LIMIT = 38_000;

/** "Weeks ahead: 12" and "Weeks ahead: 13" are the same part: only the numbers in a title change. */
const keyOf = (title: string) => title.replace(/\d+(\.\d+)?/g, '#');

/** Everything else Juggle knows (appFacts.ts) in its sections, cut at a line to fit `room` characters. */
function factParts(facts: string, room: number): PlanPart[] {
  const text = facts.length > room ? facts.slice(0, Math.max(0, facts.lastIndexOf('\n', room))) : facts;
  const seen = new Map<string, number>();
  return text
    .split('\n\n')
    .filter((chunk) => chunk.trim())
    .map((chunk) => {
      const title = keyOf(chunk.split('\n', 1)[0]);
      const n = (seen.get(title) ?? 0) + 1;
      seen.set(title, n);
      return { key: `facts:${title}${n > 1 ? `#${n}` : ''}`, text: chunk };
    });
}

/**
 * The plan as plain text with ids, for the model to read as data, in named parts. The parts that change
 * least come first (what Juggle knows about the term, then the deadlines, then the plan being worked
 * on, then where the student is right now). Gemini bills an opening it has seen in the last few
 * minutes at a tenth of the price, so a chat turn pays full price only from the first part that
 * changed. With the open screen first, as before, every page change made the whole turn full price.
 */
export function planParts(memory: Memory, ctx: Context, screen = ''): PlanPart[] {
  const { result, tz, forms } = ctx;
  const { plan } = result;
  const name = new Map(plan.outcomes.map((o) => [o.task.id, taskName(o.task)]));
  const prompt = currentPrompt(memory, ctx);
  const part = (key: string, title: string, lines?: string[]): PlanPart => ({ key, text: lines ? [title, ...(lines.length ? lines.map((l) => `- ${l}`) : ['- none'])].join('\n') : title });
  const ahead = (ctx.deadlines ?? []).filter((d) => !d.past);
  const rest: PlanPart[] = [
    part(
      'deadlines',
      `Every deadline left this term: exactly ${ahead.length}, soonest first (key | course | what | kind | due | weight):`,
      ahead.slice(0, 80).map((d) => `${d.key ?? '-'} | ${d.code} | ${d.title} | ${d.kind} | ${d.due ? at(d.due, tz, 'ccc LLL d h:mm a') : 'date not set yet'} | ${d.weightPct ? `${d.weightPct}%` : '-'}`),
    ),
    part(
      'past',
      'Deadlines already passed in the last four weeks (key | course | what | was due):',
      (ctx.deadlines ?? []).filter((d) => d.past).map((d) => `${d.key ?? '-'} | ${d.code} | ${d.title} | ${at(d.due!, tz, 'ccc LLL d h:mm a')}`),
    ),
    part('head:plan', '\n== The plan being worked on =='),
    part('coverage', `Time zone: ${tz}. The study plan below covers the next ${ctx.planDays ?? 7} days only${plan.outcomes.length ? `, until ${at(plan.outcomes.at(-1)!.task.due, tz, 'cccc LLL d')}` : ''}. Questions about deadlines are answered from the full list of deadlines, which covers the whole term.`),
    part('short', `Work that doesn’t fit: ${formatHours(plan.shortH)}.`),
    part(
      'outcomes',
      'Deadlines (task id | name | due | hours still to do | hours short):',
      plan.outcomes.map((o) => `${o.task.id} | ${taskName(o.task)} | ${at(o.task.due, tz, 'ccc LLL d h:mm a')} | ${formatHours(o.task.needH)} | ${o.shortH ? formatHours(o.shortH) : '0'}`),
    ),
    part('added', 'Things the student added (id | name | when | firmness):', forms.map((f) => `${f.id} (key added:${f.id}) | ${f.title} | ${f.date} ${f.start}-${f.end} | ${f.level}`)),
    part(
      'clashes',
      'Clashes waiting for an answer (clash id | suggestion | can the other one be kept instead):',
      result.clashes.filter((c) => !c.choice).map((c) => `${c.id} | ${clashText(c, tz).title}. ${clashText(c, tz).detail} | ${c.canSwap ? `yes: keep ${c.give.title}` : 'no'}`),
    ),
    part('settled', 'Clashes already settled:', result.clashes.filter((c) => c.choice).map((c) => clashText(c, tz).title)),
    part(
      'offers',
      'Extra study time Juggle can offer (id | what | adds | state):',
      result.offers.map((o) => `${o.id} | ${offerText(o, tz).title} | ${formatHours(o.addsH)} | ${o.state === 'confirmed' ? 'in use' : o.state}`),
    ),
    ...(ctx.calendar
      ? [
          part(
            'calendar',
            'On the calendar (ref | what | when). To remove or move one, copy its ref into ids exactly:',
            ctx.calendar
              .filter((e) => e.kind !== 'protected' && (!ctx.now || Date.parse(e.end) > Date.parse(ctx.now)))
              .slice(0, 70)
              .map((e) => `${e.ref} | ${e.kind}: ${e.title} | ${at(e.start, tz, 'ccc LLL d')} ${range(e.start, e.end, tz)}`),
          ),
        ]
      : []),
    part('free', 'Days kept free of study:', [...new Set([...result.daysOff, ...(ctx.board?.input.oneOffEvents ?? []).filter(isStudyFree).map((e) => toLocalDate(e.start, tz))])]),
    part('room', 'Free time left, 30 min or more (fit_free puts things here):', (result.free ?? []).filter((p) => Date.parse(p.end) - Date.parse(p.start) >= 30 * 60_000).map((p) => `${at(p.start, tz, 'ccc LLL d')} ${range(p.start, p.end, tz)}`).slice(0, 40)),
    part('background', 'Protected time and blocks the student placed, in the plan’s days (study goes around them):', result.background.map((b) => `${b.title} ${at(b.start, tz, 'ccc LLL d')} ${range(b.start, b.end, tz)}`).slice(0, 40)),
    part('chosen', 'Study sessions the student chose:', result.study.map(({ session, problem }) => `${name.get(session.taskId) ?? session.taskId} ${at(session.start, tz, 'ccc')} ${range(session.start, session.end, tz)}${problem ? ` (not placed: ${problem})` : ''}`)),
    part('planned', 'Planned study, in order (first 15):', plan.sessions.slice(0, 15).map((s) => `${at(s.start, tz, 'ccc LLL d')} ${range(s.start, s.end, tz)} ${name.get(s.taskId)}`)),
    part('head:now', '\n== Right now =='),
    ...(ctx.page ? [part('page', `The student is on this screen of Juggle: ${ctx.page}${ctx.path ? `, path ${ctx.path}` : ''}.`)] : []),
    part(
      'permissions',
      canWriteOn(ctx.path)
        ? 'Permissions here: read everything, and propose changes (the student confirms each).'
        : 'Permissions here: read only. A change the student asks for takes them to the Rescue plan screen first, where it is proposed for their OK; say so ("I’ll take you to your Rescue plan to add that").',
    ),
    part('question', `Question Juggle is waiting on: ${prompt && prompt.kind !== 'idle' ? `${prompt.text} ${prompt.lines.join('; ')}` : 'none'}`),
    ...(screen ? [part('screen', `What the open screen (${ctx.page ?? ''}) shows right now, as text:\n${screen}`)] : []),
  ];
  if (!ctx.facts) return rest;
  // Only the facts give way when the whole would be too long, as before.
  const used = rest.reduce((n, p) => n + p.text.length + 1, 0);
  return [part('head:facts', '== Everything in Juggle =='), ...factParts(ctx.facts, PLAN_LIMIT - used - 40), part('head:deadlines', '\n== Deadlines =='), ...rest];
}

/** The plan data as one text, as the chat sends it: never more than the server takes, however big the plan. */
export const planText = (parts: PlanPart[]) => parts.map((p) => p.text).join('\n').slice(0, PLAN_LIMIT + 1_500);

/** The plan as plain text with ids, for the model to read as data. */
export const chatState = (memory: Memory, ctx: Context, screen = '') => planText(planParts(memory, ctx, screen));

/**
 * What differs from `base`, the plan data a voice call started with: every changed part in full, so
 * the newest update alone brings the model up to date even when older ones have dropped out of its
 * memory. '' when nothing differs. Sending this instead of the whole plan data again keeps a call from
 * paying for the same ten thousand tokens on every turn that follows.
 */
export function planChanges(base: PlanPart[], now: PlanPart[]): string {
  const was = new Map(base.map((p) => [p.key, p.text]));
  const keys = new Set(now.map((p) => p.key));
  return [
    ...now.filter((p) => was.get(p.key) !== p.text).map((p) => p.text),
    ...base.filter((p) => !keys.has(p.key)).map((p) => `${p.text.split('\n', 1)[0]}\n- none now`),
  ].join('\n');
}

/** The calendar entry an action means: by its ref, or the only one matching the day, time and name. */
function entryFor(ref: string | undefined, a: AiAction, ctx: Context): CalendarEntry | null {
  const all = ctx.calendar ?? [];
  const exact = ref ? all.find((e) => e.ref === ref || e.ref === `block:${ref}` || e.ref === `event:${ref}`) : undefined;
  if (exact) return exact;
  // A move's times are where it goes, so only a removal is looked up by them.
  if (a.type !== 'remove') return null;
  const title = a.title.toLowerCase();
  const found = all.filter(
    (e) =>
      e.kind !== 'protected' &&
      (a.dates.length === 0 || a.dates.includes(DateTime.fromISO(e.start, { zone: ctx.tz }).toISODate()!)) &&
      (!a.start || hhmm(e.start, ctx.tz) === a.start) &&
      (!title || e.title.toLowerCase().includes(title)),
  );
  return (a.start || title) && found.length === 1 ? found[0] : null;
}

const clockOk = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);

/** The student's latest words name this draft's day and give a time, whatever way they put it. */
function saidSo(draft: { days: string[]; dates: string[]; start: string; end: string }, said: string, ctx: Context): boolean {
  const words = lastSaid(said).toLowerCase();
  if (!clockOk(draft.start) || !clockOk(draft.end) || draft.end <= draft.start) return false;
  if (!/\d|noon|midnight|morning|afternoon|evening|tonight|\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/.test(words)) return false;
  const tomorrow = DateTime.fromISO(ctx.today).plus({ days: 1 }).toISODate();
  const named = (w: number) => words.includes(WEEKDAY_NAMES[w]) || new RegExp(`\\b${WEEKDAY_NAMES[w].slice(0, 3)}\\b`).test(words);
  const days = [
    ...draft.days.map((d) => named(['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'].indexOf(d))),
    ...draft.dates.map((d) => named(new Date(`${d}T12:00:00Z`).getUTCDay()) || words.includes(d) || (d === ctx.today && /today|tonight/.test(words)) || (d === tomorrow && words.includes('tomorrow'))),
  ];
  return days.length > 0 && days.every(Boolean);
}

/** New things as calendar changes, a day each. */
function draftOps(drafts: Memory['drafts'], ctx: Context): CalendarOp[] {
  return drafts.flatMap((d) => {
    const weekdays = datesFor({ days: d.days, dates: [] } as unknown as AiAction, ctx);
    return [...new Set([...d.dates, ...weekdays])].map((date): CalendarOp => ({ op: 'add', title: d.title, category: d.category, ...ctx.zoneTimes(date, d.start, d.end) }));
  });
}

/**
 * Adds what the student just asked for to the Rescue plan without a question, when nothing there is
 * cut, moved or replaced; null when there is something to ask about.
 */
function addStraight(memory: Memory, ctx: Context): Turn | null {
  const { drafts } = memory;
  const { added, replaced, clashes } = ctx.preview(drafts);
  const impact = ctx.impact?.({ drafts });
  if (!added.length || replaced.length || clashes.length || !impact || impact.steps.length || impact.movedH > 0 || impact.shortAfter > impact.shortBefore + 0.01) return null;
  const yes = tap('yes', { ...memory, partials: [], freeing: [], studying: null }, ctx);
  return { ...yes, say: [{ text: `Added ${drafts.map(describeDraft).join(', ')}.` }] };
}

/**
 * A voice request can arrive as several calls. A question the first one raised still stands after the
 * next: the two are asked together, so nothing the student asked for is silently dropped.
 */
export function keepAsking(before: Memory, turn: Turn): Turn {
  const waiting = before.offer;
  if (!waiting) return turn;
  const more = turn.memory.offer;
  const offer = more && more !== waiting ? { ops: [...waiting.ops, ...more.ops], label: `${waiting.label.replace(/ [^.?]*\?$/, '')} ${more.label.replace(/ [^.?]*\?$/, '')} Go ahead with all of it?` } : waiting;
  return { ...turn, memory: { ...turn.memory, offer } };
}

/** "You can override that", said to the question about sleep time: a yes, with no new time in it. */
export const overridesSleep = (said: string, memory: Memory) => !!memory.offer?.ops.some((o) => 'sleep' in o && o.sleep) && SLEEP_OK.test(said) && !/\d/.test(said);

/**
 * Turns the model's answer into a chat turn: its reply, then only the actions that pass the checks.
 * `said` is everything the student has typed, which a new commitment must come from.
 */
export function fromAi(reply: string, actions: AiAction[], said: string, memory: Memory, ctx: Context): Turn {
  const { result, forms } = ctx;
  // A new request replaces a time offered for an earlier one.
  let next: Memory = { ...memory, wantApply: false, wantRoom: false, offer: null };
  const effects: Effect[] = [];
  const dropped: string[] = [];
  /** What fit_free found in the free time, said before the question about it. */
  const fitted: string[] = [];
  /** fit_free found no time at all: the model's reply can't promise any. */
  let nothingFree = false;
  /** Changes to the calendar itself, and what couldn't be made out. */
  const edits: CalendarOp[] = [];
  const missing: string[] = [];
  const removed: string[] = [];
  let undone = false;
  let link: Message['link'];

  // A change asked for on a read-only screen: go to the plan first, and propose it there.
  if (!canWriteOn(ctx.path) && actions.some((a) => WRITES.includes(a.type) && !(ctx.direct && ON_CALENDAR.includes(a.type)))) effects.push({ type: 'show', to: WRITE_PAGE, focus: [] });

  // Sleep is used only when they say so: in their words, or agreeing after being told.
  const latestWords = lastSaid(said).slice(-160);
  const toldSleep = !!memory.offer?.ops.some((o) => 'sleep' in o && o.sleep);
  const sleepAgreed = SLEEP_OK.test(latestWords) || (toldSleep && (AGREES.test(latestWords) || actions.some((a) => a.allowSleep)));
  for (const raw of actions) {
    const a = ctx.direct && ctx.path !== WRITE_PAGE ? plainly(raw, latestWords) : raw;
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
        // A new thing can't start in the past.
        if (ctx.now && draft.dates.length && !draft.days.length && clockOk(draft.end) && draft.dates.every((d) => Date.parse(ctx.zoneTimes(d, draft.start || '00:00', draft.end).end) <= Date.parse(ctx.now!))) {
          missing.push(`${draft.title} not added. That time has already passed.`);
          break;
        }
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
        // The rules couldn't read their phrasing, but their words do name the day and a time: the
        // times are shown back to them, with Undo.
        if (!ok.length && ctx.direct && saidSo(draft, said, ctx)) ok = [{ ...draft, level: draft.level || 'need' }];
        if (ok.length) next = { ...next, drafts: [...next.drafts, ...ok.filter((d) => !next.drafts.some((x) => JSON.stringify(x) === JSON.stringify(d)))] };
        else if (wantsFreeTime(said)) {
          // Days but no times ("add shifts Monday to Thursday, 3 hours each", "on all my free hours"):
          // Juggle fits it into free time itself, whatever the model tried.
          const found = fitFree({ ...a, type: 'fit_free', title: draft.title, category: draft.category, days: draft.days as AiAction['days'], dates: draft.dates, start: '', end: '', hours: hoursAsked(said) }, said, ctx);
          if (found.drafts.length) next = { ...next, drafts: [...next.drafts, ...found.drafts] };
          else nothingFree = true;
          fitted.push(...found.drafts.map((d) => `${at(`${d.dates[0]}T12:00:00`, ctx.tz, 'ccc')} ${range(ctx.zoneTimes(d.dates[0], d.start, d.end).start, ctx.zoneTimes(d.dates[0], d.start, d.end).end, ctx.tz)}`), ...found.notes);
        } else {
          const heardAs = [...draft.days.map((d) => d[0] + d.slice(1).toLowerCase()), ...draft.dates].join(', ');
          dropped.push(`${draft.title}${heardAs || draft.start ? ` (${[heardAs, draft.start && draft.end ? `${draft.start}–${draft.end}` : ''].filter(Boolean).join(' ')})` : ''}: I couldn’t match the day and times to your words`);
        }
        break;
      }
      case 'fit_free': {
        // Juggle picks the times itself, from the free time it worked out: the model only passes on
        // the days and limits the student gave ("after 6", "4 hours"), and the days must be in their words.
        const found = fitFree(a, said, ctx);
        if (found.drafts.length) next = { ...next, drafts: [...next.drafts, ...found.drafts] };
        else nothingFree = true;
        fitted.push(...found.drafts.map((d) => `${at(`${d.dates[0]}T12:00:00`, ctx.tz, 'ccc')} ${range(ctx.zoneTimes(d.dates[0], d.start, d.end).start, ctx.zoneTimes(d.dates[0], d.start, d.end).end, ctx.tz)}`), ...found.notes);
        break;
      }
      case 'add_study': {
        const date = (ctx.direct ? datesFor(a, ctx)[0] : undefined) ?? a.dates.find((d) => DATE.test(d) && d >= ctx.today);
        const ok = clockOk;
        // No day said ("put that study somewhere else"): the next time that works.
        if (ctx.direct && !date && ctx.checkEdit && ctx.path !== WRITE_PAGE) {
          const task = a.taskId.startsWith('prep:') || a.taskId.startsWith('app:') ? a.taskId : a.taskId.startsWith('deadline:') ? `prep:${a.taskId.slice(9)}` : undefined;
          edits.push({ op: 'fit', taskId: task, minutes: Math.round((a.hours && a.hours > 0 ? a.hours : 1) * 60) });
          break;
        }
        if (ctx.direct && date) {
          // "Add a study session Thursday": Juggle finds the time; a start without an end is an hour.
          const minutes = Math.round((a.hours && a.hours > 0 ? a.hours : 1) * 60);
          let when = ok(a.start) ? ctx.zoneTimes(date, a.start, ok(a.end) && a.end > a.start ? a.end : a.start) : (ctx.freeOn?.(date, minutes) ?? null);
          if (when && when.start === when.end) when = { start: when.start, end: new Date(Date.parse(when.start) + minutes * 60_000).toISOString() };
          if (when && ok(a.start) && !(ok(a.end) && a.end > a.start)) when = { start: when.start, end: new Date(Date.parse(when.start) + minutes * 60_000).toISOString() };
          if (!when) {
            missing.push(`No free ${formatHours(minutes / 60)} on ${at(`${date}T12:00:00`, ctx.tz, 'cccc')}.`);
            break;
          }
          const real = result.plan.outcomes.some((o) => o.task.id === a.taskId) || (ctx.deadlines ?? []).some((d) => d.key === `deadline:${a.taskId.replace(/^prep:/, '')}`);
          if (ctx.checkEdit && ctx.path !== WRITE_PAGE) {
            edits.push({ op: 'study', taskId: real ? a.taskId : undefined, ...when, ...(sleepAgreed ? { sleep: true } : {}) });
            break;
          }
          // On the Rescue plan the session joins the plan; with no work named, the next one due.
          const taskId = real ? a.taskId : result.plan.outcomes.find((o) => o.task.needH > 0 && Date.parse(o.task.due) >= Date.parse(when!.end))?.task.id;
          next = { ...next, studying: { ...when, taskId } };
          break;
        }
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
        if (ids.length) {
          effects.push({ type: 'remove', ids });
          if (ctx.direct) removed.push(...forms.filter((f) => ids.includes(f.id)).map((f) => `${f.title}, ${at(`${f.date}T12:00:00`, ctx.tz, 'ccc LLL d')}`));
        }
        if (!ctx.calendar) break;
        const refs = a.ids.filter((id) => !forms.some((f) => f.id === id));
        for (const ref of refs.length ? refs : ids.length ? [] : [undefined]) {
          const entry = entryFor(ref, a, ctx);
          if (entry) edits.push({ op: 'remove', ref: entry.ref });
          else missing.push('I couldn’t find that on your calendar. Which day and time?');
        }
        break;
      }
      case 'move': {
        const entry = entryFor(a.ids[0], a, ctx);
        if (!entry) {
          missing.push('I couldn’t tell which one to move. Which day and time is it now?');
          break;
        }
        const was = DateTime.fromISO(entry.start, { zone: ctx.tz });
        const named = a.dates.find((d) => DATE.test(d)) ?? datesFor(a, ctx)[0];
        // Study with no new hour: Juggle finds the time, on the day named or any other one.
        if (entry.kind === 'study' && (!clockOk(a.start) || (a.start === was.toFormat('HH:mm') && (!named || named === was.toISODate())))) {
          edits.push({ op: 'relocate', ref: entry.ref, date: named && named !== was.toISODate() ? named : undefined });
          break;
        }
        const date = named ?? was.toISODate()!;
        const start = ctx.zoneTimes(date, clockOk(a.start) ? a.start : was.toFormat('HH:mm'), '23:59').start;
        const length = Date.parse(entry.end) - Date.parse(entry.start);
        const end = clockOk(a.end) && clockOk(a.start) && a.end > a.start ? ctx.zoneTimes(date, a.start, a.end).end : new Date(Date.parse(start) + length).toISOString();
        edits.push({ op: 'move', ref: entry.ref, start, end, ...(sleepAgreed ? { sleep: true } : {}) });
        break;
      }
      case 'undo': {
        // Only when asked: a misheard sentence must never take a change back.
        const asked = lastSaid(said).slice(-160).trim();
        if (asked && !UNDO.test(asked)) {
          missing.push('I didn’t undo anything. Say “undo” to take back the last change.');
          break;
        }
        if (ctx.canUndoEdit || ctx.applied) {
          effects.push({ type: ctx.canUndoEdit ? 'undoEdit' : 'undo' });
          undone = true;
        } else missing.push('There’s nothing to undo.');
        break;
      }
      case 'free_day': {
        // Only some hours ("Tuesday 2 to 6") when both times are given; otherwise the whole day.
        const ok = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
        const times = ok(a.start) && ok(a.end) && a.end > a.start ? { start: a.start, end: a.end } : undefined;
        // On the calendar it happens at once, moving only what is on those days.
        if (ctx.direct && ctx.checkEdit && ctx.path !== WRITE_PAGE) {
          const days = daysSaid(a, latestWords, ctx);
          if (days.length) edits.push({ op: 'free', dates: days, ...times });
          else missing.push('Which day should be free of study?');
          break;
        }
        const dates = a.dates.filter((d) => DATE.test(d) && d >= ctx.today && (times || !result.daysOff.includes(d)));
        if (dates.length) next = { ...next, freeing: [...new Set([...next.freeing, ...dates])].sort(), freeTimes: times };
        break;
      }
      case 'end_classes': {
        const after = a.dates.find((d) => DATE.test(d));
        // Only when they are talking about their classes ending.
        if (after && ctx.checkEdit && /\b(class(es)?|lecture|lectures|course|courses|term|semester)\b/i.test(said.slice(-400))) edits.push({ op: 'endClasses', after });
        else missing.push('Which day is your last class?');
        break;
      }
      case 'allow_study': {
        if (ctx.direct && ctx.checkEdit && ctx.path !== WRITE_PAGE) {
          edits.push({ op: 'allow', dates: daysSaid(a, latestWords, ctx) });
          break;
        }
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
        const requested = a.page || ctx.path || '';
        const page = DESTINATIONS.find((d) => d.to === requested.split('?')[0]);
        const to = requested === '/study?view=routine' ? requested : page?.to;
        let focus = (a.focus ?? []).map((f) => String(f).slice(0, 80)).filter(Boolean).slice(0, 4);
        if (page?.to === '/deadlines') {
          const compact = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, '');
          const keyed = focus.map((f) => f.startsWith('deadline:') ? f : `deadline:${f}`);
          let match = (ctx.deadlines ?? []).find((d) => d.key && keyed.includes(d.key));
          if (!match) {
            const words = focus.map(compact).filter((f) => f.length >= 3);
            match = (ctx.deadlines ?? []).find((d) => words.some((f) => {
              const title = compact(d.title);
              const code = compact(d.code);
              return f === title || f === code || f.includes(title) || (title.includes(f) && f.length >= 5);
            }));
          }
          // The deadlines page should point at exactly one real deadline, never its headings or dates.
          focus = match?.key ? [match.key] : [];
        }
        if (page && to && !effects.some((e) => e.type === 'show') && !(actions.some((x) => WRITES.includes(x.type)) && !canWriteOn(ctx.path))) effects.push({ type: 'show', to, focus });
        break;
      }
    }
  }
  // "Highlight the change": played again on the calendar, whatever else the model did.
  if (/\b(highlight|show)\b[^.?!]*\b(change|changes|moved?|moves)\b/i.test(lastSaid(said).slice(-160)) && !actions.some((x) => WRITES.includes(x.type)) && !effects.some((e) => e.type === 'show')) effects.push({ type: 'show', to: '/week', focus: ['last:change'] });
  let acted = false;
  const changed: Message[] = [];
  if (undone) changed.push({ text: 'Undone.' });
  if (removed.length) changed.push({ text: `Removed ${removed.join('; ')}.` });
  // New things on the calendar are checked along with everything else asked for in the same breath:
  // each sees what the others change.
  const fresh = next.drafts.filter((d) => !memory.drafts.includes(d));
  const straightNow = !!ctx.direct && !!ctx.checkEdit && ctx.path !== WRITE_PAGE && fresh.length > 0 && fresh.length === next.drafts.length && !next.partials.length;
  if (straightNow) {
    edits.push(...draftOps(fresh, ctx));
    next = { ...next, drafts: [] };
    fitted.length = 0;
  }
  if (edits.length || missing.length) {
    // Days are cleared of study first, so nothing is moved onto a day about to be freed.
    edits.sort((x, y) => Number(y.op === 'free') - Number(x.op === 'free'));
    const made = editTurn(edits, next, ctx, missing);
    next = made.memory;
    effects.push(...made.effects);
    changed.push(...made.say);
    acted = true;
  }
  if (ctx.direct) {
    // New things that cut, move and clash with nothing go straight in.
    const fresh = next.drafts.filter((d) => !memory.drafts.includes(d));
    if (fresh.length && fresh.length === next.drafts.length && !next.partials.length) {
      const straight = addStraight(next, ctx);
      if (straight) {
        next = straight.memory;
        effects.push(...straight.effects);
        changed.push(...straight.say);
        acted = true;
        fitted.length = 0;
      }
    }
    // A session on the Rescue plan that cuts nothing needs no second yes.
    const ask = next.studying;
    if (ask?.taskId && ask !== memory.studying) {
      const check = ctx.checkStudy({ taskId: ask.taskId, start: ask.start, end: ask.end });
      if (!check.problem || (check.canForce && !check.cuts.length && (!check.sleep || sleepAgreed))) {
        const yes = tap('yes', { ...next, drafts: [], partials: [], freeing: [] }, ctx);
        next = { ...next, studying: null };
        effects.push(...yes.effects);
        changed.push({ text: `Added study, ${at(ask.start, ctx.tz, 'ccc')} ${range(ask.start, ask.end, ctx.tz)}.` });
      } else changed.push(...(check.problem && !check.canForce ? [{ text: check.problem }] : []));
      acted = acted || !next.studying;
    }
  }
  // What the app did is said by the app, in its own words: the model can't know how it went. A claim
  // with nothing behind it is never passed on.
  const nothing = !effects.length && next.drafts.length === memory.drafts.length && !next.studying && !next.freeing.length && !next.wantApply;
  const honest = ctx.direct && nothing && !changed.length && CLAIMS.test(reply.trim()) ? 'I haven’t changed anything. Say what, and the day and time.' : reply;
  // With a change under way, the app's words (or its one question) are the whole answer.
  const writing = !!ctx.direct && !nothing && actions.some((x) => WRITES.includes(x.type));
  const text = acted || changed.length || (writing && !nothingFree) ? '' : nothingFree && !next.drafts.length ? 'There’s no free time then: your study fills it. Tell me the hours to work and I’ll move the study around it, or name other days.' : honest;
  const say: Message[] = text ? [{ text, ...(link ? { link } : {}) }] : link ? [{ text: '', link }] : [];
  say.push(...changed);
  if (fitted.length) say.push({ text: next.drafts.length ? 'From your free time:' : 'What I checked:', lines: fitted });
  if (dropped.length) say.push({ text: 'I left this out:', lines: dropped });
  return { memory: next, say, effects };
}
