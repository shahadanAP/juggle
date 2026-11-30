// What the rescue chat says and does. Fixed rules, no AI. It keeps hold of what the student is
// talking about: it fills in the missing day or time from later messages, understands corrections and
// "Monday too", shows what a new thing would clash with before adding it, and never pushes the next
// step. The plan itself comes from the planner; the chat only asks, answers and passes choices on.
import { DateTime } from 'luxon';
import { formatHours, toLocalDate } from '../../lib/format';
import { defaultLevel, endFrom, readCommitments, slotsIn, type Clash, type ClashChoice, type CommitmentDraft, type OverrideKind, type Rescue, type Slots } from '../../logic';
import type { ISODate, ISODateTime, PlannerInput, ScheduleResult, Weekday } from '../../types';
import { at, clashText, moveLines, range, suggestedPieces, taskName, type ActivityForm } from './rescueText';
import type { CalendarEntry, CalendarOp, EditResult } from './calendarOps';

export interface Memory {
  /** Complete, waiting for the student's yes. */
  drafts: CommitmentDraft[];
  /** Still missing a day or a time, oldest first. */
  partials: Partial_[];
  /** Dates the student asked to have free, waiting for their yes. */
  freeing: ISODate[];
  /** Only these hours of those dates ("Tuesday 2 to 6"); the whole day when absent. */
  freeTimes?: { start: string; end: string };
  /** A study session being set up: the time, and the work once the student says which. */
  studying: StudyAsk | null;
  wantRoom: boolean;
  wantApply: boolean;
  /** The student wants to settle waiting clashes one at a time. */
  oneByOne?: boolean;
  /** A time that would work for a calendar change that was refused, waiting for one yes. */
  offer?: { ops: CalendarOp[]; label: string } | null;
}

/** A commitment being put together over several messages. */
export type Partial_ = Slots & { quote: string };

/** Whether a chosen session fits, and what using the time anyway would mean. */
export interface StudyCheck {
  problem: string | null;
  canForce: boolean;
  /** It would use the core of a night's sleep: always asked about first. */
  sleep?: boolean;
  usually: string[];
  /** What using it anyway cuts, in words, and the clashes to settle with the student's yes. */
  cuts: string[];
  cutIds: string[];
}

export interface StudyAsk {
  start: ISODateTime;
  end: ISODateTime;
  taskId?: string;
}

export const EMPTY_MEMORY: Memory = { drafts: [], partials: [], freeing: [], studying: null, wantRoom: false, wantApply: false };

/** What adding some drafts would do to the plan. */
export interface Preview {
  added: ActivityForm[];
  replaced: ActivityForm[];
  clashes: Clash[];
}

export interface Upcoming {
  /** What to name to light it up (spotKeys.ts). */
  key?: string;
  code: string;
  title: string;
  kind: string;
  /** Null when the date isn't known yet. */
  due: ISODateTime | null;
  weightPct: number;
  /** Already passed (in the last four weeks). */
  past?: boolean;
}

export interface Context {
  today: ISODate;
  tz: string;
  result: Rescue;
  forms: ActivityForm[];
  applied: boolean;
  /** What didn't fit in the plan just saved (said after saving). */
  savedShortH?: number;
  /** What the saved change did, a line each (moves included). */
  savedWhat?: string[];
  /** The screen the student is looking at, in words ("the calendar (This week)"). */
  page?: string;
  /** Its path, like "/week". */
  path?: string;
  /** False on other screens, where the plan itself isn't shown. */
  onRescuePage?: boolean;
  /** How many days ahead the plan looks (the study plan only covers these). */
  planDays?: number;
  /** Every deadline left this term, beyond the plan's days too, soonest first. */
  deadlines?: Upcoming[];
  /** Everything else Juggle knows (courses, marks, weeks, keeping up, applications…), as text. */
  facts?: string;
  preview: (drafts: CommitmentDraft[]) => Preview;
  /** Hours that wouldn't fit with these days free and these added things taken off. */
  shortIfFree: (dates: ISODate[], removeIds: string[]) => number;
  /** Why a chosen session can't go in, or null when it can. */
  checkStudy: (session: { taskId: string; start: ISODateTime; end: ISODateTime }) => StudyCheck;
  zoneTimes: (date: ISODate, start: string, end: string) => { start: ISODateTime; end: ISODateTime };
  /** What a change would do to the plan, and Juggle's way to still finish everything (planner, not AI). */
  impact?: (change: Change) => Impact;
  now?: ISODateTime;
  /** The calendar as it stands, which `calendar`, `checkEdit` and `freeOn` are worked out from. */
  board?: { input: PlannerInput; schedule: ScheduleResult };
  /** The next two weeks of the calendar, for naming and changing things on it. */
  calendar?: CalendarEntry[];
  /** Tries calendar changes against the rules, without saving them. */
  checkEdit?: (ops: CalendarOp[]) => EditResult;
  /** The first free time of this length on a date, or null. */
  freeOn?: (date: ISODate, minutes: number, after?: string, before?: string) => { start: ISODateTime; end: ISODateTime } | null;
  /** The last calendar change can still be undone. */
  canUndoEdit?: boolean;
  /** Changes that cut and move nothing go straight in, with Undo, instead of being asked about. */
  direct?: boolean;
}

/** A change the student asked for, before they agree to it. */
export interface Change {
  drafts?: CommitmentDraft[];
  dates?: ISODate[];
  times?: { start: string; end: string };
  removeIds?: string[];
}

/** How a change lands, worked out by the planner. */
export interface Impact {
  /** Planned study hours that sit in the time the change takes. */
  movedH: number;
  shortBefore: number;
  shortAfter: number;
  /** The ways to still finish, in the fixed order, in plain words. */
  steps: string[];
  overrides: string[];
  speedUp: Record<string, number>;
  /** What still won't fit with every step taken, and whose work it is. */
  shortLeft: number;
  lost: string[];
  /** Where each piece of work's study goes: the sessions it loses and the ones it gets instead. */
  moves: Move[];
  /** The plan as it would be, drawn on the Rescue calendar while the student decides. */
  plan?: Rescue;
}

/** One piece of work's study, moved by a change. */
export interface Move {
  taskId: string;
  title: string;
  from: { start: ISODateTime; end: ISODateTime }[];
  to: { start: ISODateTime; end: ISODateTime }[];
  /** Hours it has less before its deadline. */
  lessH: number;
}

export type Effect =
  | { type: 'add'; drafts: CommitmentDraft[]; choices: Record<string, ClashChoice> }
  | { type: 'remove'; ids: string[] }
  | { type: 'freeDays'; dates: ISODate[]; removeIds: string[]; times?: { start: string; end: string } }
  /** Use the time and the speed-up Juggle worked out, so the work still gets done. */
  | { type: 'relieve'; overrides: string[]; speedUp: Record<string, number> }
  | { type: 'unfreeDays'; dates: ISODate[] }
  | { type: 'progress'; taskId: string; done: number }
  | { type: 'toggleTime'; id: string }
  | { type: 'study'; taskId: string; start: ISODateTime; end: ISODateTime; force?: boolean }
  | { type: 'choose'; id: string; choice: ClashChoice }
  | { type: 'useSuggested'; only?: OverrideKind[] }
  | { type: 'apply' }
  | { type: 'undo' }
  | { type: 'showRoom' }
  | { type: 'openCalendar' }
  /** Go to a screen (if not there already) and light up these phrases on it. */
  | { type: 'show'; to: string; focus: string[] }
  /** Show the Rescue page, where the plan is drawn. */
  | { type: 'openRescue' }
  /** Move on from "it's on your calendar" to something new. */
  | { type: 'resume' }
  /** Remove, move or add things on the calendar (already checked against its rules). */
  | { type: 'edit'; ops: CalendarOp[]; apply?: (input: PlannerInput, schedule: ScheduleResult, now: ISODateTime) => EditResult }
  | { type: 'undoEdit' };

export interface Message {
  text: string;
  lines?: string[];
  /** A button to open another screen, offered rather than opened. */
  link?: { to: string; label: string };
}

export interface Reply {
  id: 'yes' | 'no' | 'swap' | 'free' | 'pick' | 'find' | 'calendar' | 'open' | 'undo' | 'rescue' | 'plain' | 'undo_edit' | `task:${string}`;
  label: string;
}

/** Where the conversation stands: the question being asked, or what could be done next. */
export interface Prompt extends Message {
  /** 'edited': nothing is asked; the last calendar change can be undone. */
  kind: 'question' | 'drafts' | 'free' | 'study' | 'clash' | 'room' | 'apply' | 'applied' | 'offer' | 'edited' | 'idle';
  lines: string[];
  replies: Reply[];
  /** The change being asked about, so the calendar can show it before the student says yes. */
  change?: Change;
}

export interface Turn {
  memory: Memory;
  say: Message[];
  effects: Effect[];
}

export const GREETING: Message = { text: 'Hi, I’m Jot! I help you organize your week. Tell me what’s taking your time, like “I work Monday 9 to 5”, or ask what’s due. I’ll fit your study around it, and you can always undo.' };

const HELP: Message = {
  text: 'You can say things like:',
  lines: ['“I must attend a meeting Monday 6 to 8pm”', '“Wednesday too” or “Monday work ends at 7pm”', '“Make Wednesday a free day” or “Remove Wednesday work”', '“I’m half done with CPSC 482” or “Skip Friday’s class”', '“What should I do first?” or “What doesn’t fit?”'],
};

const WEEK: Weekday[] = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const weekdayOf = (date: ISODate): Weekday => WEEK[DateTime.fromISO(date).weekday - 1];
const dateName = (date: ISODate) => DateTime.fromISO(date).toFormat('ccc LLL d', { locale: 'en-US' });
const list = (words: string[]) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);
const time = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return `${h % 12 || 12}${m ? `:${t.slice(3)}` : ''} ${h < 12 ? 'am' : 'pm'}`;
};
const named = (d: { days: Weekday[]; dates: ISODate[] }) => list([...d.days.map((x) => DAY_NAMES[WEEK.indexOf(x)]), ...d.dates.map(dateName)]);

export const describeDraft = (d: CommitmentDraft) => `${d.title} on ${named(d)}, ${time(d.start)} to ${time(d.end)}${d.level === 'must' ? ' (a must)' : ''}${d.inPerson ? '' : ', online'}`;

const nameOf = (p: Slots) => (p.title ? `the ${p.title.toLowerCase()}` : 'it');
function missing(p: Slots): string {
  if (p.days.length + p.dates.length === 0) return `Which day is ${nameOf(p)}?`;
  if (!p.start) return p.end ? `What time does ${nameOf(p)} start?` : `What time is ${nameOf(p)}, from start to finish?`;
  return `Got ${time(p.start)}. What time does ${nameOf(p)} end?`;
}

function completed(p: Partial_): CommitmentDraft | null {
  if (p.days.length + p.dates.length === 0 || !p.start || !p.end || p.end <= p.start) return null;
  const category = p.category ?? 'custom';
  return { quote: p.quote, title: p.title ?? 'Busy', category, days: p.days, dates: p.dates, start: p.start, end: p.end, level: p.level ?? defaultLevel(category), inPerson: !p.online };
}

/** A later message fills in, or corrects, what is being put together. */
function fill(p: Partial_, s: Slots, text: string): Partial_ {
  let { start, end } = s;
  // "8pm" in answer to "what time does it end?" is the end, not a new start.
  if (p.start && !p.end) {
    if (start && !end) [start, end] = [undefined, endFrom(p.start, text) ?? undefined];
    else if (!start && !end && /^\W*(at |until |till )?\d{1,2}(:\d\d)?\W*$/.test(text)) end = endFrom(p.start, text) ?? undefined;
  }
  const newDay = s.days.length + s.dates.length > 0;
  return {
    quote: p.quote,
    days: newDay ? s.days : p.days,
    dates: newDay ? s.dates : p.dates,
    start: start ?? p.start,
    end: end ?? p.end,
    category: p.category ?? s.category,
    title: p.title ?? s.title,
    level: s.level ?? p.level,
    online: p.online || s.online,
  };
}

/** New drafts replace unconfirmed ones for the same thing on the same days. */
function withNew(drafts: CommitmentDraft[], fresh: CommitmentDraft[]): CommitmentDraft[] {
  const overlap = (a: CommitmentDraft, b: CommitmentDraft) => a.title === b.title && (a.days.some((d) => b.days.includes(d)) || a.dates.some((d) => b.dates.includes(d)));
  return [...drafts.filter((d) => !fresh.some((f) => overlap(d, f))), ...fresh];
}

/** What a set of clashes would do, one line for each thing that gives way. */
function consequences(clashes: Clash[], tz: string): string[] {
  const gives = [...new Set(clashes.map((c) => c.give.id))];
  return gives.map((id) => {
    const mine = clashes.filter((c) => c.give.id === id);
    const { give } = mine[0];
    const left = suggestedPieces(give, mine);
    const keeps = list([...new Set(mine.map((c) => c.keep.title))]);
    const day = at(give.start, tz, 'cccc');
    // Work against work: say which times, since both are called "Work".
    const name = (c: Clash['keep']) => (c.kind === 'work' && give.kind === 'work' ? `the ${range(c.start, c.end, tz)} work` : c.title);
    const was = give.kind === 'work' && mine.some((c) => c.keep.kind === 'work') ? `${give.title} (${range(give.start, give.end, tz)})` : give.title;
    const kept = list([...new Set(mine.map((c) => name(c.keep)))]);
    return left.length
      ? `${day}: ${was} gets cut to ${list(left.map((p) => range(p.start, p.end, tz)))}, ${mine.every((c) => c.keep.kind === 'work') ? `since it overlaps ${kept}` : `so you can make ${keeps}`}`
      : `${day}: you’d miss ${give.title} (${range(give.start, give.end, tz)}) for ${kept}`;
  });
}

/** The plan side of a change, in a few plain lines: what moves, how it still fits, what doesn't. */
function impactLines(imp: Impact | null, tz: string): string[] {
  if (!imp) return [];
  const moved = imp.movedH > 0 ? [`${formatHours(imp.movedH)} of planned study has to move:`, ...moveLines(imp.moves, tz)] : [];
  const worse = Math.max(0, imp.shortLeft - imp.shortBefore);
  const still = worse >= 0.25 ? [`Even then ${formatHours(worse)} more won’t fit${imp.lost.length ? `: ${list(imp.lost)}` : ''}`] : [];
  if (!imp.steps.length) {
    const extra = Math.max(0, imp.shortAfter - imp.shortBefore);
    if (extra < 0.25) return moved.length ? [...moved, 'It all goes into free time'] : [];
    return [...moved, `${formatHours(extra)} more won’t fit, and there’s no other time to use${imp.lost.length ? `: ${list(imp.lost)}` : ''}`];
  }
  return [...moved, worse >= 0.25 ? 'To fit as much as I can, I’d also:' : 'To still get it all done in time, I’d also:', ...imp.steps, ...still];
}

const helps = (imp: Impact | null) => !!imp && imp.steps.length > 0;

function confirmDrafts(memory: Memory, ctx: Context): Prompt {
  const { added, replaced, clashes } = ctx.preview(memory.drafts);
  const said = `${list(memory.drafts.map(describeDraft))}.`;
  const imp = added.length ? (ctx.impact?.({ drafts: memory.drafts }) ?? null) : null;
  const lines = [...replaced.map((f) => `This replaces ${f.title}, ${dateName(f.date)} ${time(f.start)} to ${time(f.end)}`), ...consequences(clashes, ctx.tz), ...impactLines(imp, ctx.tz)];
  const one = clashes.length === 1 && clashes[0].canSwap ? clashes[0] : null;
  return {
    kind: 'drafts',
    text: added.length === 0 ? `${said} That is outside the days I’m planning. Add it anyway?` : clashes.length ? `${said} That overlaps other things. Here’s what I’d do. OK?` : helps(imp) ? `${said} Here’s how the rest still fits. OK?` : `${said} Shall I add it?`,
    lines,
    change: added.length ? { drafts: memory.drafts } : undefined,
    replies: [
      { id: 'yes', label: helps(imp) ? 'Yes, do all that' : clashes.length ? 'Yes, do that' : 'Yes' },
      ...(helps(imp) ? [{ id: 'plain' as const, label: 'Just add it' }] : []),
      ...(one ? [{ id: 'swap' as const, label: `Keep ${one.give.title} instead` }] : []),
      { id: 'no', label: 'No' },
    ],
  };
}

/** "study on Sunday and Friday, stay up 2 nights and skip 1 class" */
function offerWords(result: Rescue, tz: string): string {
  const suggested = result.offers.filter((o) => o.state === 'suggested');
  const of = (kind: OverrideKind) => suggested.filter((o) => o.kind === kind);
  const many = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;
  return list([
    ...(of('optional').length ? [`skip ${list([...new Set(of('optional').map((o) => o.label))])}`] : []),
    ...(of('free').length ? [`study on ${list([...new Set(of('free').map((o) => at(o.start, tz, 'cccc')))])}`] : []),
    ...(of('life').length ? [`use time set aside for ${list([...new Set(of('life').map((o) => o.label.toLowerCase()))])}`] : []),
    ...(of('class').length ? [`skip ${many(of('class').length, 'class', 'classes')}`] : []),
    ...(of('sleep').length ? [`have ${many(of('sleep').length, 'short night', 'short nights')} (6 h sleep)`] : []),
  ]);
}

function confirmFree(memory: Memory, ctx: Context): Prompt {
  const dates = memory.freeing;
  const times = memory.freeTimes;
  const within = (f: ActivityForm) => dates.includes(f.date) && (!times || (f.start < times.end && times.start < f.end));
  const mine = ctx.forms.filter(within);
  const days = list(dates.map(dateName));
  const when = times ? `${days}, ${time(times.start)} to ${time(times.end)},` : days;
  const classes = [...new Set(ctx.result.items.filter((i) => i.kind === 'class' && i.held.length && dates.includes(toLocalDate(i.start, ctx.tz))).map((i) => i.title))];
  const imp = ctx.impact?.({ dates, times, removeIds: mine.map((f) => f.id) }) ?? null;
  const fallback = ctx.shortIfFree(dates, mine.map((f) => f.id));
  return {
    kind: 'free',
    text: `Keep ${when} free of study?${helps(imp) ? ' Your work still has to get done, so here’s how.' : ''}`,
    lines: [
      ...mine.map((f) => `Take off ${f.title}, ${time(f.start)} to ${time(f.end)}`),
      ...(classes.length && !times ? [`${list(classes)} stays on your calendar`] : []),
      ...(imp ? (impactLines(imp, ctx.tz).length ? impactLines(imp, ctx.tz) : ['Nothing is planned then, so nothing has to move']) : [fallback ? `${formatHours(fallback)} of work won’t fit` : 'Everything still fits']),
    ],
    change: { dates, times, removeIds: mine.map((f) => f.id) },
    replies: [
      { id: 'yes', label: helps(imp) ? 'Yes, do all that' : 'Yes, keep it free' },
      ...(helps(imp) ? [{ id: 'plain' as const, label: 'Just keep it free' }] : []),
      ...(mine.length ? [{ id: 'swap' as const, label: 'Only stop study' }] : []),
      { id: 'no', label: 'No' },
    ],
  };
}

/** Asks which work a session is for, then what it covers and leaves, before adding it. */
function confirmStudy(ask: StudyAsk, ctx: Context): Prompt {
  const when = `${at(ask.start, ctx.tz, 'cccc')} ${range(ask.start, ask.end, ctx.tz)}`;
  const open = ctx.result.plan.outcomes.filter((o) => o.task.needH > 0 && Date.parse(o.task.due) >= Date.parse(ask.end));
  const outcome = ask.taskId ? ctx.result.plan.outcomes.find((o) => o.task.id === ask.taskId) : undefined;
  if (!outcome) {
    return {
      kind: 'study',
      text: open.length ? `Which work is the ${when} session for?` : `Nothing that’s due after ${when} still needs work.`,
      lines: [],
      replies: [...open.map((o) => ({ id: `task:${o.task.id}` as const, label: `${o.task.code} ${o.task.title.length > 28 ? `${o.task.title.slice(0, 26)}…` : o.task.title}` })), { id: 'no', label: open.length ? 'Never mind' : 'OK' }],
    };
  }
  const check = ctx.checkStudy({ taskId: outcome.task.id, start: ask.start, end: ask.end });
  const hours = (Date.parse(ask.end) - Date.parse(ask.start)) / 3_600_000;
  const left = Math.max(0, outcome.task.needH - hours);
  const covers = `Covers ${formatHours(Math.min(hours, outcome.task.needH))} of the ${formatHours(outcome.task.needH)} left${left ? `; I’ll plan the other ${formatHours(left)}` : ''}`;
  if (check.problem && check.canForce) {
    return {
      kind: 'study',
      text: `${when} isn’t free (${list(check.usually.map((u) => u.toLowerCase()))}). Use it for ${taskName(outcome.task)} anyway?`,
      lines: [...check.cuts, covers],
      replies: [{ id: 'yes', label: 'Use it anyway' }, { id: 'no', label: 'No' }],
    };
  }
  if (check.problem) return { kind: 'study', text: `I can’t put ${taskName(outcome.task)} on ${when}. ${check.problem} Which time instead?`, lines: [], replies: [{ id: 'no', label: 'Never mind' }] };
  return { kind: 'study', text: `Study ${taskName(outcome.task)} on ${when}?`, lines: [covers], replies: [{ id: 'yes', label: 'Yes, add it' }, { id: 'no', label: 'No' }] };
}

export function currentPrompt(memory: Memory, ctx: Context): Prompt | null {
  const { result, tz } = ctx;
  if (ctx.applied) return { kind: 'applied', text: `It’s on your calendar now. Undo puts back exactly what you had.${(ctx.savedShortH ?? 0) > 0 ? ` ${formatHours(ctx.savedShortH!)} of work still doesn’t fit; say “find me more time” to look at that.` : ' Everything fits.'}${ctx.savedWhat?.length ? ' What changed:' : ''}`, lines: ctx.savedWhat ?? [], replies: [{ id: 'open', label: 'Open calendar' }, { id: 'undo', label: 'Undo' }] };
  const partial = memory.partials[0];
  if (partial) return { kind: 'question', text: missing(partial), lines: [], replies: [{ id: 'no', label: 'Never mind' }] };
  if (memory.drafts.length) return confirmDrafts(memory, ctx);
  if (memory.freeing.length) return confirmFree(memory, ctx);
  if (memory.studying) return confirmStudy(memory.studying, ctx);
  if (memory.offer) return { kind: 'offer', text: memory.offer.label, lines: [], replies: [{ id: 'yes', label: 'Yes' }, { id: 'no', label: 'No' }] };
  const waiting = result.clashes.filter((c) => !c.choice);
  // Several at once: one question listing every trade, rather than one question each.
  if (waiting.length > 1 && !memory.oneByOne) {
    return {
      kind: 'clash',
      text: `${waiting.length} things overlap. Here is what I’d do. OK?`,
      lines: waiting.map((c) => clashText(c, tz).title),
      replies: [{ id: 'yes', label: 'Yes, do all of that' }, ...(waiting.some((c) => c.canSwap) ? [{ id: 'pick' as const, label: 'Let me choose' }] : [])],
    };
  }
  const clash = waiting[0];
  if (clash) {
    const words = clashText(clash, tz);
    return { kind: 'clash', text: `${words.title}. Is that OK?`, lines: [words.detail], replies: [{ id: 'yes', label: 'Yes' }, ...(clash.canSwap ? [{ id: 'swap' as const, label: words.swap }] : [])] };
  }
  const { shortH } = result.plan;
  const suggested = result.offers.filter((o) => o.state === 'suggested');
  if (memory.wantRoom && shortH > 0 && suggested.length) {
    const left = result.shortIfSuggestedH;
    const free = suggested.some((o) => o.kind === 'free') && suggested.some((o) => o.kind === 'class' || o.kind === 'sleep');
    return {
      kind: 'room',
      text: `To fit more in you could ${offerWords(result, tz)}. ${left ? `Even then ${formatHours(left)} won’t fit.` : 'Then everything fits.'} Want that?`,
      lines: [],
      replies: [{ id: 'yes', label: 'Use all of it' }, ...(free ? [{ id: 'free' as const, label: 'Free time only' }] : []), { id: 'pick', label: 'Let me pick' }, { id: 'no', label: 'No' }],
    };
  }
  if (memory.wantApply) {
    const n = result.plan.sessions.length;
    return { kind: 'apply', text: `I’ll add ${n} study session${n === 1 ? '' : 's'}${ctx.forms.length ? ' and what you told me' : ''} to your calendar.${shortH ? ` ${formatHours(shortH)} still won’t fit.` : ''} Go ahead?`, lines: [], replies: [{ id: 'yes', label: 'Yes, add it' }, { id: 'no', label: 'Not yet' }] };
  }
  if (ctx.canUndoEdit) return { kind: 'edited', text: '', lines: [], replies: [{ id: 'undo_edit', label: 'Undo' }] };
  if (ctx.forms.length === 0 && !result.study.length && !result.daysOff.length) return null;
  return {
    kind: 'idle',
    text: `${shortH ? `As it stands, ${formatHours(shortH)} of work doesn’t fit.` : 'Everything fits now.'} ${ctx.path === '/week' ? 'It isn’t on your calendar until you confirm it.' : 'It’s on your Rescue plan, not your calendar yet: look it over, then add it to your calendar.'} Anything else going on?`,
    lines: [],
    replies: [
      ...(shortH && suggested.length ? [{ id: 'find' as const, label: 'Find me more time' }] : []),
      // Away from the Rescue page the plan isn't drawn, so it can be looked at first.
      ...(ctx.onRescuePage === false ? [{ id: 'rescue' as const, label: 'See the plan' }] : []),
      { id: 'calendar', label: 'Add to calendar' },
    ],
  };
}

/** Juggle's way of still fitting the work, as one change. */
const relief = (imp: Impact | null): Effect[] => (helps(imp) ? [{ type: 'relieve', overrides: imp!.overrides, speedUp: imp!.speedUp }] : []);

const turn = (memory: Memory, say: string | Message[] = [], effects: Effect[] = []): Turn => ({ memory, say: typeof say === 'string' ? [{ text: say }] : say, effects });
const settled: Memory = EMPTY_MEMORY;

/** Makes calendar changes: says exactly what changed and why anything didn't. */
export function editTurn(ops: CalendarOp[], memory: Memory, ctx: Context, missing: string[] = []): Turn {
  const found = ops.length ? ctx.checkEdit?.(ops) : undefined;
  const done = found?.done ?? [];
  const refused = [...(found?.refused ?? []), ...missing];
  const say: Message[] = [
    ...(done.length ? [done.length === 1 ? { text: done[0] } : { text: 'Done:', lines: done }] : []),
    ...(refused.length ? [{ text: refused.join(' ') }] : []),
  ];
  return { memory: { ...memory, offer: found?.instead ?? null }, say, effects: found?.applied.length ? [{ type: 'edit', ops: found.applied }] : [] };
}

/** A reply button was pressed (or typed as a word that means the same). */
export function tap(id: Reply['id'], memory: Memory, ctx: Context): Turn {
  if (id.startsWith('task:') && memory.studying) return turn({ ...memory, studying: { ...memory.studying, taskId: id.slice(5) } });
  if (id === 'find') {
    return ctx.result.offers.some((o) => o.state === 'suggested') ? turn({ ...memory, wantRoom: true, wantApply: false }) : turn(memory, 'I have no more time to offer. “What doesn’t fit?” shows what is short.');
  }
  if (id === 'calendar') return turn({ ...memory, wantApply: true, wantRoom: false });
  if (id === 'rescue') return turn(memory, [], [{ type: 'openRescue' }]);
  if (id === 'undo_edit') return turn({ ...memory, offer: null }, 'Undone.', [{ type: 'undoEdit' }]);
  const prompt = currentPrompt(memory, ctx);
  switch (prompt?.kind) {
    case 'offer':
      return id === 'yes' ? editTurn(memory.offer!.ops, { ...memory, offer: null }, ctx) : turn({ ...memory, offer: null }, 'OK, left as it was.');
    case 'question':
      return turn({ ...memory, partials: memory.partials.slice(1) }, 'No problem, I left that out.');
    case 'drafts': {
      if (id === 'no') return turn({ ...memory, drafts: [] }, 'OK, nothing added. What should it be?');
      const { clashes } = ctx.preview(memory.drafts);
      const swapped = id === 'swap' ? clashes[0] : null;
      const choices = Object.fromEntries(clashes.map((c): [string, ClashChoice] => [c.id, c === swapped ? 'swap' : 'accept']));
      const imp = id === 'yes' ? (ctx.impact?.({ drafts: memory.drafts }) ?? null) : null;
      return turn(settled, helps(imp) ? 'Added, and the rest is fitted around it.' : 'Added.', [{ type: 'add', drafts: memory.drafts, choices }, ...relief(imp)]);
    }
    case 'study': {
      const ask = memory.studying!;
      if (id !== 'yes' || !ask.taskId) return turn({ ...memory, studying: null }, 'OK, no session added.');
      const check = ctx.checkStudy({ taskId: ask.taskId, start: ask.start, end: ask.end });
      if (check.problem && !check.canForce) return turn({ ...memory, studying: null }, 'OK, no session added.');
      const force = !!check.problem;
      return turn({ ...memory, studying: null }, 'Added. The rest is planned around it.', [
        { type: 'study', taskId: ask.taskId, start: ask.start, end: ask.end, force },
        // The student saw what it cuts and said yes, so those clashes are settled.
        ...check.cutIds.map((id): Effect => ({ type: 'choose', id, choice: 'accept' })),
      ]);
    }
    case 'free': {
      if (id === 'no') return turn({ ...memory, freeing: [], freeTimes: undefined }, 'OK, I left it as it was.');
      const times = memory.freeTimes;
      const within = (f: ActivityForm) => memory.freeing.includes(f.date) && (!times || (f.start < times.end && times.start < f.end));
      const removeIds = id === 'swap' ? [] : ctx.forms.filter(within).map((f) => f.id);
      const imp = id === 'yes' ? (ctx.impact?.({ dates: memory.freeing, times, removeIds }) ?? null) : null;
      return turn({ ...memory, freeing: [], freeTimes: undefined }, `${list(memory.freeing.map(dateName))}${times ? `, ${time(times.start)} to ${time(times.end)},` : ''} is free of study now.`, [{ type: 'freeDays', dates: memory.freeing, removeIds, times }, ...relief(imp)]);
    }
    case 'clash': {
      const waiting = ctx.result.clashes.filter((c) => !c.choice);
      if (waiting.length > 1 && !memory.oneByOne) {
        if (id === 'pick') return turn({ ...memory, oneByOne: true });
        return turn(memory, 'Done.', waiting.map((c): Effect => ({ type: 'choose', id: c.id, choice: 'accept' })));
      }
      const clash = waiting[0];
      const swap = id === 'swap' && clash.canSwap;
      return turn(memory, swap ? `OK, keeping ${clash.give.title}.` : 'Done.', [{ type: 'choose', id: clash.id, choice: swap ? 'swap' : 'accept' }]);
    }
    case 'room':
      if (id === 'yes') return turn({ ...memory, wantRoom: false }, 'Using that time.', [{ type: 'useSuggested' }]);
      if (id === 'free') return turn({ ...memory, wantRoom: false }, 'Using your free time only.', [{ type: 'useSuggested', only: ['optional', 'free'] }]);
      if (id === 'pick') return turn({ ...memory, wantRoom: false }, 'Tick what you want under “Make room”.', [{ type: 'showRoom' }]);
      return turn({ ...memory, wantRoom: false }, 'OK, I won’t use any extra time.');
    case 'apply':
      return id === 'yes' ? turn(settled, [], [{ type: 'apply' }]) : turn({ ...memory, wantApply: false }, 'Sure. Nothing has changed on your calendar.');
    case 'applied':
      return id === 'open' ? turn(memory, [], [{ type: 'openCalendar' }]) : turn(settled, 'Undone.', [{ type: 'undo' }]);
    default:
      return turn(memory, 'OK.');
  }
}

const YES = /^(yes|y|yeah|yea|yep|yup|ok|okay|k|sure|confirm|confirmed|correct|right|go ahead|do it|do that|use it|use all|add it|sounds good|fine)( please| thanks| do it| add it| do that)?[.! ]*$/;
const NO = /^(no|n|nope|nah|not now|not yet|skip|skip this|skip it|wrong|never ?mind|cancel)( thanks)?[.! ]*$/;
const QUESTION = /^(what|which|when|how|where|why|show|tell|is|are|am|will|does|do i|can i|did|have you|has)\b|\?$/;
/** "Did you add Monday as well?" "Is Wednesday in?" */
const IS_IT_IN = /\b(did you|have you|has|is|are|was)\b.*\b(add(ed)?|includ(e|ed)|put|in( there)?)\b/;
const AGAIN = /\b(too|as well|same( time)?|also|aswell)\b/;
const CHANGE = /\b(actually|change|make it|instead|move|ends?|ending|finish(es)?|starts?|until|till)\b/;

const asDraft = (f: ActivityForm, days: Weekday[], dates: ISODate[]): CommitmentDraft => ({ quote: f.title.toLowerCase(), title: f.title, category: f.category, days, dates, start: f.start, end: f.end, level: f.level, inPerson: f.inPerson });

/** Whether something is on the plan for the days asked about, and an offer to copy it if not. */
function sameOnOtherDays(s: Slots, memory: Memory, ctx: Context, asked: boolean): Turn | null {
  const known = [...ctx.forms, ...memory.drafts.map((d) => ({ ...d, id: '', date: d.dates[0] ?? '' }))].filter((f) => !s.category || f.category === s.category);
  const like = known.at(-1);
  const wanted = [...s.days, ...s.dates.map(weekdayOf)];
  if (wanted.length === 0) return null;
  const has = (day: Weekday) => ctx.forms.some((f) => (!s.category || f.category === s.category) && weekdayOf(f.date) === day) || memory.drafts.some((d) => (!s.category || d.category === s.category) && d.days.includes(day));
  const absent = wanted.filter((d) => !has(d));
  if (absent.length === 0) {
    if (!asked) return null;
    const there = ctx.forms.filter((f) => wanted.includes(weekdayOf(f.date)) && (!s.category || f.category === s.category));
    return turn(memory, there.length ? [{ text: 'Yes, it’s in:', lines: there.map((f) => `${f.title}, ${dateName(f.date)} ${time(f.start)} to ${time(f.end)}`) }] : 'It’s waiting for your yes below.');
  }
  const names = list(absent.map((d) => DAY_NAMES[WEEK.indexOf(d)]));
  const say = asked ? `Not yet, ${names} isn’t in.` : [];
  if (!like) return turn({ ...memory, partials: [...memory.partials, { ...s, days: absent, dates: [], quote: names.toLowerCase() }] }, say);
  const copy: CommitmentDraft = { ...like, quote: names.toLowerCase(), days: absent, dates: [] };
  const draft = 'id' in like ? asDraft(like as ActivityForm, absent, []) : copy;
  return turn({ ...memory, drafts: withNew(memory.drafts, [draft]), partials: [], wantApply: false, wantRoom: false }, say);
}

/** "Monday work ends at 7pm": the same thing with one time changed, to confirm. */
function correction(s: Slots, text: string, memory: Memory, ctx: Context): Turn | null {
  if (!s.start && !s.end) return null;
  const days = [...s.days, ...s.dates.map(weekdayOf)];
  const fits = (category: string, title: string, on: Weekday[]) => (!s.category || category === s.category || title === s.title) && (days.length === 0 || on.some((d) => days.includes(d)));
  const retime = <T extends { start: string; end: string }>(x: T): T => {
    // "make it 7" after a start time means the end.
    const end = s.end ?? (s.start && /\b(ends?|finish)/.test(text) ? s.start : x.end);
    const start = s.start && !(/\b(ends?|finish)/.test(text) && !s.end) ? s.start : x.start;
    return { ...x, start, end };
  };
  const ok = (x: { start: string; end: string }) => x.end > x.start;
  const pending = memory.drafts.filter((d) => fits(d.category, d.title, d.days));
  if (pending.length === 1 || (pending.length && (s.category || days.length))) {
    const drafts = memory.drafts.map((d) => (pending.includes(d) ? retime(d) : d));
    return drafts.every(ok) ? turn({ ...memory, drafts }, 'Changed.') : null;
  }
  const there = ctx.forms.filter((f) => fits(f.category, f.title, [weekdayOf(f.date)]));
  if (there.length === 0 || (there.length > 1 && !s.category && days.length === 0)) return null;
  const drafts = there.map((f) => retime(asDraft(f, [], [f.date])));
  return drafts.every(ok) ? turn({ ...memory, drafts, wantApply: false, wantRoom: false }) : null;
}

const KIND_WORDS: [RegExp, (title: string, category: string) => boolean][] = [
  [/\b(work|shifts?|job)\b/, (_, category) => category === 'work'],
  [/\bmeetings?\b/, (title) => /meeting/i.test(title)],
];

/** "Remove Tuesday's 7 pm study session": the one thing on the calendar the words point at. */
function removeFromCalendar(text: string, memory: Memory, ctx: Context): Turn | null {
  if (!ctx.calendar?.length) return null;
  const said = slotsIn(text, ctx.today);
  const nowMs = Date.parse(ctx.now ?? `${ctx.today}T00:00:00Z`);
  // "Work session" can mean study time or a job shift.
  const kinds: CalendarEntry['kind'][] = /\bwork sessions?\b/.test(text)
    ? ['study', 'shift']
    : [...(/\b(study|session|block)s?\b/.test(text) ? ['study' as const] : []), ...(/\b(work|shifts?|job)\b/.test(text) ? ['shift' as const] : []), ...(/\b(event|meeting|appointment)s?\b/.test(text) ? ['event' as const] : [])];
  const codes = text.match(/\b[a-z]{3,5} ?\d{3}\b/g)?.map((c) => c.replace(/ /g, '')) ?? [];
  const named = ctx.calendar.filter((e) => e.kind === 'event' && text.includes(e.title.toLowerCase()));
  if (!kinds.length && !codes.length && !named.length) return null;
  // "Tuesday" is the next Tuesday.
  const dates = datesMeant(said, ctx.today);
  const matches = (named.length ? named : ctx.calendar).filter((e) => {
    if (Date.parse(e.end) <= nowMs) return false;
    const date = toLocalDate(e.start, ctx.tz);
    if (!named.length && kinds.length && !kinds.includes(e.kind)) return false;
    if (codes.length && !codes.some((c) => e.title.toLowerCase().replace(/ /g, '').includes(c))) return false;
    if (dates.length && !dates.includes(date)) return false;
    return !said.start || at(e.start, ctx.tz, 'HH:mm') === said.start;
  });
  if (!matches.length) return turn(memory, 'I couldn’t find that on your calendar.');
  if (matches.length > 1) return turn(memory, [{ text: 'Which one? Say the day and time.', lines: matches.slice(0, 4).map((e) => `${e.title}, ${at(e.start, ctx.tz, 'ccc LLL d')} ${range(e.start, e.end, ctx.tz)}`) }]);
  return editTurn([{ op: 'remove', ref: matches[0].ref }], { ...memory, partials: [] }, ctx);
}

/** "Remove Wednesday work": the added things (or unconfirmed ones) the words point at. */
function remove(text: string, memory: Memory, ctx: Context): Turn {
  const said = slotsIn(text, ctx.today);
  const everything = /\b(all|everything)\b/.test(text);
  const kinds = KIND_WORDS.filter(([re]) => re.test(text));
  const isNamed = (title: string, category: string) => kinds.some(([, is]) => is(title, category)) || text.includes(title.toLowerCase());
  const anyNamed = kinds.length > 0 || [...ctx.forms, ...memory.drafts].some((x) => text.includes(x.title.toLowerCase()));
  const hasDay = said.days.length + said.dates.length > 0;
  const onDay = (date: ISODate) => said.dates.includes(date) || said.days.includes(weekdayOf(date));
  const picks = (title: string, category: string, dayMatches: boolean) => everything || ((hasDay || anyNamed) && (!hasDay || dayMatches) && (!anyNamed || isNamed(title, category)));

  const gone = ctx.forms.filter((f) => picks(f.title, f.category, onDay(f.date)));
  const drafts = memory.drafts.filter((d) => !picks(d.title, d.category, d.days.some((day) => said.days.includes(day)) || d.dates.some((x) => said.dates.includes(x))));
  if (gone.length === 0 && drafts.length === memory.drafts.length) return removeFromCalendar(text, memory, ctx) ?? turn(memory, 'I couldn’t find that one. Try “remove Wednesday work”.');
  const names = gone.map((f) => `${f.title}, ${dateName(f.date)}`);
  return turn({ ...memory, drafts, partials: [] }, [{ text: gone.length ? 'Removed.' : 'OK, left out.', lines: names }], gone.length ? [{ type: 'remove', ids: gone.map((f) => f.id) }] : []);
}

const ADD_SESSION = /^(please |can you |could you )?(add|schedule|book|put( in)?)\b.*\b(study|work|revision) (session|block|time)\b/;
const JOB_WORDS = /\bwork (session|block|time)\b/;
const STUDY_NAMED = /\b(study|course|assignment|exam|midterm|final|prep|revision|homework|[a-z]{3,4} ?\d{3})\b/;
const REMOVE = /^(please |can you |could you )?(remove|delete|cancel|drop|forget)\b/;
const tidy = (typed: string) => typed.trim().toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ');

/**
 * Plain calendar commands are done at once, without waiting for the AI: "add a study session
 * Thursday", "remove Tuesday's 7 pm study". Null for anything less clear-cut.
 */
export function instant(typed: string, memory: Memory, ctx: Context): Turn | null {
  if (!ctx.direct || !ctx.checkEdit || ctx.path === '/rescue') return null;
  const text = tidy(typed);
  const said = slotsIn(typed, ctx.today);
  const dates = datesMeant(said, ctx.today);
  const clean = { ...memory, offer: null };
  // One thing, one day: anything with "and", "every" or "move" in it is left to the AI.
  if (/\b(and|every|each|move|instead|then)\b/.test(text)) return null;
  if (REMOVE.test(text)) {
    if (/\b(class|lecture)\b/.test(text) || ctx.forms.length || memory.drafts.length) return null;
    const turn = removeFromCalendar(text, clean, ctx);
    return turn?.effects.length ? turn : null;
  }
  if (!ADD_SESSION.test(text) || dates.length !== 1) return null;
  const asked = /\b(\d+(?:\.\d+)?)\s*(?:h|hrs?|hours?)\b/.exec(text);
  const minutes = Math.round(Math.min(8, Math.max(0.5, asked ? Number(asked[1]) : 1)) * 60);
  // A time that wasn't read for certain goes to the AI rather than being guessed.
  if (!said.start && /\b(at|from|after|before|until)\b|\d\s*(am|pm)|\d:\d\d|morning|afternoon|evening|tonight|noon/.test(text)) return null;
  // "A work session from 1 to 8" with no study named is their job.
  if (JOB_WORDS.test(text) && said.start && said.end && !STUDY_NAMED.test(text)) return editTurn([{ op: 'add', title: 'Work', category: 'work', ...ctx.zoneTimes(dates[0], said.start, said.end) }], clean, ctx);
  const found = tasksMentioned(text, ctx);
  let when: { start: ISODateTime; end: ISODateTime } | null;
  if (said.start) {
    const { start, end } = ctx.zoneTimes(dates[0], said.start, said.end ?? said.start);
    when = { start, end: said.end ? end : new Date(Date.parse(start) + minutes * 60_000).toISOString() };
  } else when = ctx.freeOn?.(dates[0], minutes) ?? null;
  if (!when) return turn(clean, `No free ${formatHours(minutes / 60)} on ${dateName(dates[0])}.`);
  return editTurn([{ op: 'study', taskId: found.length === 1 ? found[0].id : undefined, ...when }], clean, ctx);
}

/** Answers about the plan as it stands. */
function answer(text: string, ctx: Context): Message | null {
  const { result, tz } = ctx;
  const { plan } = result;
  const name = new Map(plan.outcomes.map((o) => [o.task.id, taskName(o.task)]));
  const line = (s: (typeof plan.sessions)[number]) => `${range(s.start, s.end, tz)} ${name.get(s.taskId)}`;
  if (/\b(clash|clashes|conflict|overlap)/.test(text)) {
    return result.clashes.length ? { text: 'Here is what clashes:', lines: result.clashes.map((c) => `${clashText(c, tz).title}${c.choice ? '' : ' (not confirmed)'}`) } : { text: 'Nothing clashes.' };
  }
  if (/\b(fit|fits|short|miss|risk|behind|finish|enough|make it)\b/.test(text)) {
    const short = plan.outcomes.filter((o) => o.shortH > 0);
    return short.length
      ? { text: `${formatHours(plan.shortH)} doesn’t fit:`, lines: short.map((o) => `${taskName(o.task)}: ${formatHours(o.shortH)} short, due ${at(o.task.due, tz, 'cccc')}`) }
      : { text: 'Everything fits before its deadline.' };
  }
  const said = slotsIn(text, ctx.today);
  if (said.days.length + said.dates.length > 0) {
    const mine = plan.sessions.filter((s) => {
      const date = toLocalDate(s.start, tz);
      return said.dates.includes(date) || said.days.includes(weekdayOf(date));
    });
    return mine.length ? { text: `Your study for ${named(said)}:`, lines: mine.map(line) } : { text: `No study is planned for ${named(said)}.` };
  }
  if (/\b(first|next|start|now|do)\b/.test(text)) {
    const next = plan.sessions[0];
    if (!next) return { text: 'There is no study time to plan yet.' };
    const waiting = result.clashes.some((c) => !c.choice);
    return { text: `Start with ${name.get(next.taskId)}, ${toLocalDate(next.start, tz) === ctx.today ? 'today' : at(next.start, tz, 'cccc')} ${range(next.start, next.end, tz)}.${waiting ? ' That may change once the clash is settled.' : ''}` };
  }
  return null;
}

/** The dates meant by the days in a message: the next time each weekday comes round. */
function datesMeant(s: Slots, today: ISODate): ISODate[] {
  const next = s.days.map((day) => DateTime.fromISO(today).plus({ days: (WEEK.indexOf(day) - WEEK.indexOf(weekdayOf(today)) + 7) % 7 }).toISODate()!);
  return [...new Set([...next, ...s.dates])].sort();
}

const FREE = /\b(free|day off|off|no study(ing)?|clear|rest day|nothing (on|planned))\b/;
/** "Make Wednesday free", "I want Friday off", "no study Sunday", "use Wednesday again". */
function freeDay(s: Slots, text: string, memory: Memory, ctx: Context): Turn | null {
  const dates = datesMeant(s, ctx.today);
  if (dates.length === 0) return null;
  const taken = dates.filter((d) => ctx.result.daysOff.includes(d));
  if (taken.length && /\b(not free|study|use|again|undo|back|remove|cancel|delete)\b/.test(text) && !/\bno study/.test(text)) {
    return turn(memory, `OK, study can go on ${list(taken.map(dateName))} again.`, [{ type: 'unfreeDays', dates: taken }]);
  }
  if (!FREE.test(text)) return null;
  const times = s.start && s.end ? { start: s.start, end: s.end } : undefined;
  if (!times && dates.every((d) => ctx.result.daysOff.includes(d))) return turn(memory, `${list(dates.map(dateName))} is already free of study.`);
  const next = { ...memory, freeing: dates, freeTimes: times, partials: [], wantApply: false, wantRoom: false };
  // Another question is open: it comes first, so say this one was heard too.
  return memory.drafts.length ? turn(next, `Got it, ${list(dates.map(dateName))} is next. First, the question below.`) : turn(next);
}

/** The deliverables a message names, best match first ("CPSC 399", "the portfolio"). Ties are all kept. */
export function tasksMentioned(text: string, ctx: Context) {
  const said = text.toLowerCase().replace(/\b([a-z]{3,5}) ?(\d{3})/g, '$1 $2');
  const words = new Set(said.match(/[a-z0-9]{3,}/g) ?? []);
  const common = new Set(['final', 'project', 'assignment', 'the', 'and', 'with', 'done', 'half', 'finished', 'study', 'session']);
  const score = (code: string, title: string) =>
    (code.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []).filter((w) => words.has(w)).length * 3 + (title.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []).reduce((sum, w) => sum + (words.has(w) ? (common.has(w) ? 0.5 : 2) : 0), 0);
  const ranked = ctx.result.plan.outcomes.map((o) => ({ task: o.task, score: score(o.task.code, o.task.title) })).filter((r) => r.score >= 1).sort((a, b) => b.score - a.score);
  return ranked.filter((r) => r.score === ranked[0]?.score).map((r) => r.task);
}

/** "I finished the SENG assignment", "half done with CPSC 482". */
function progressSaid(text: string, ctx: Context): Turn | null {
  const done = /\b(not started|haven'?t started)\b/.test(text) ? 0 : /\b(almost|nearly) (done|finished)\b/.test(text) ? 0.75 : /\bhalf(way)?\b/.test(text) ? 0.5 : /\b(a bit|started|a quarter)\b/.test(text) ? 0.25 : /\b(finished|done|completed|submitted|handed in)\b/.test(text) ? 1 : null;
  if (done === null) return null;
  const found = tasksMentioned(text, ctx);
  const ranked = found.map((task) => ({ task }));
  if (!ranked.length) return null;
  if (ranked.length > 1) return turn(EMPTY_MEMORY, [{ text: 'Which one do you mean?', lines: ranked.map((r) => taskName(r.task)) }]);
  const word = done === 1 ? 'finished' : done === 0 ? 'not started' : `${done * 100}% done`;
  return turn(EMPTY_MEMORY, `Marked ${taskName(ranked[0].task)} as ${word}. The plan is updated.`, [{ type: 'progress', taskId: ranked[0].task.id, done }]);
}

/** "Skip Friday's class": the student chooses to study through it. */
function skipClass(s: Slots, text: string, memory: Memory, ctx: Context): Turn | null {
  if (!/\b(skip|miss)\b/.test(text) || !/\b(class|classes|lecture|lab)\b/.test(text)) return null;
  const dates = datesMeant(s, ctx.today);
  const classes = ctx.result.offers.filter((o) => o.kind === 'class' && (dates.length === 0 || dates.includes(o.date)));
  const named = classes.filter((o) => (o.label.toLowerCase().match(/[a-z0-9.]{3,}/g) ?? []).some((w) => w !== 'class' && text.includes(w)));
  const meant = named.length ? named : classes;
  if (meant.length === 0) return turn(memory, 'I can’t find a class to skip there. A class with something due in it always stays.');
  if (meant.length > 1) return turn(memory, [{ text: 'Which class? Say the course and day.', lines: meant.map((o) => `${o.label}, ${at(o.start, ctx.tz, 'cccc h:mm a')}`) }]);
  const using = meant[0].state === 'confirmed';
  return turn(memory, using ? `${meant[0].label} is already skipped.` : `OK, study can use the time of ${meant[0].label} on ${at(meant[0].start, ctx.tz, 'cccc')}.`, using ? [] : [{ type: 'toggleTime', id: meant[0].id }]);
}

/** The student typed something. */
export function reply(typed: string, memory: Memory, ctx: Context): Turn {
  const text = tidy(typed);
  if (!text) return turn(memory);
  const now = instant(typed, memory, ctx);
  if (now) return now;
  const prompt = currentPrompt(memory, ctx);

  if (YES.test(text)) {
    if (!prompt || prompt.kind === 'question') return turn(memory, prompt ? prompt.text : 'Tell me what’s taking your time.');
    if (prompt.kind === 'idle') return tap(prompt.replies[0].id, memory, ctx);
    return prompt.kind === 'applied' || prompt.kind === 'edited' ? turn(memory, 'Great.') : tap('yes', memory, ctx);
  }
  if (NO.test(text)) {
    if (!prompt || prompt.kind === 'idle' || prompt.kind === 'applied' || prompt.kind === 'edited') return turn(memory, 'OK. I’m here if anything changes.');
    if (prompt.kind === 'clash') {
      const clash = ctx.result.clashes.find((c) => !c.choice)!;
      return turn(memory, clash.canSwap ? `Say “keep ${clash.give.title}” to do it the other way.` : `${clash.keep.title} is a must, so it stays. If it isn’t happening, say “remove ${clash.keep.title.toLowerCase()}”.`);
    }
    return tap('no', memory, ctx);
  }
  // Anything else moves on from a time offered for an earlier request.
  if (memory.offer) return reply(typed, { ...memory, offer: null }, ctx);
  if (/^(hi|hey|hello|yo)\b[.! ]*$/.test(text)) return turn(memory, 'Hi! What’s taking your time this week?');
  if (/^(thanks|thank you|thx|great|cool|nice)\b[.! ]*$/.test(text)) return turn(memory, 'Any time.');
  if (/^(help|what can you do)\b/.test(text)) return turn(memory, [HELP]);
  if (REMOVE.test(text) && !/\b(class|lecture)\b/.test(text)) return remove(text, memory, ctx);
  if (/\bundo\b/.test(text) && ctx.applied) return tap('undo', memory, ctx);
  if (/\bundo\b/.test(text) && ctx.canUndoEdit) return tap('undo_edit', memory, ctx);
  if (/^(please )?undo\b/.test(text)) return turn(memory, 'There’s no recent change to undo. If something on your calendar looks wrong, tell me what to remove or move.');
  if (/\b(add|put|save|apply)\b.*\bcalendar\b/.test(text) && !ctx.applied) {
    return memory.drafts.length || memory.partials.length || ctx.result.clashes.some((c) => !c.choice) ? turn(memory, 'Let’s finish the question below first.') : tap('calendar', memory, ctx);
  }
  if (/\b(find|make|free up|need)\b.*\b(more )?(time|room)\b/.test(text) && !/\d/.test(text)) return tap('find', memory, ctx);
  if (prompt && (prompt.kind === 'clash' || prompt.kind === 'drafts') && /^(please )?keep\b|\binstead\b/.test(text) && !/\d/.test(text)) {
    return prompt.replies.some((r) => r.id === 'swap') ? tap('swap', memory, ctx) : turn(memory, 'That one can’t be swapped. A must always stays.');
  }

  const said = slotsIn(typed, ctx.today);
  const hasDay = said.days.length + said.dates.length > 0;
  const hasTime = !!(said.start || said.end);

  // A study session the student wants at a set time: ask which work, unless they said.
  const STUDY = /\b(study|studying|revise|revision|session|work on (?!(mon|tue|wed|thu|fri|sat|sun|today|tomorrow)))/;
  if (prompt?.kind === 'study' && memory.studying && !memory.studying.taskId) {
    const found = tasksMentioned(text, ctx);
    if (found.length === 1) return turn({ ...memory, studying: { ...memory.studying, taskId: found[0].id } });
    if (found.length > 1) return turn(memory, [{ text: 'Which one exactly?', lines: found.map(taskName) }]);
  }
  if (STUDY.test(text) && said.start && said.end && said.category !== 'work') {
    const date = datesMeant(said, ctx.today)[0] ?? ctx.today;
    const found = tasksMentioned(text, ctx);
    return turn({ ...memory, studying: { ...ctx.zoneTimes(date, said.start, said.end), taskId: found.length === 1 ? found[0].id : undefined }, partials: [], wantApply: false, wantRoom: false });
  }
  if (prompt?.kind === 'study' && memory.studying?.taskId && (said.start || hasDay)) {
    // "make it 10 to 12" moves the session being set up.
    const first = memory.studying;
    const date = datesMeant(said, ctx.today)[0] ?? at(first.start, ctx.tz, 'yyyy-MM-dd');
    if (said.start && said.end) return turn({ ...memory, studying: { ...first, ...ctx.zoneTimes(date, said.start, said.end) } });
  }

  if (!hasTime) {
    const done = skipClass(said, text, memory, ctx) ?? (QUESTION.test(text) && !/^(can|could|will) (you|u)\b/.test(text) ? null : (freeDay(said, text, memory, ctx) ?? progressSaid(text, ctx)));
    if (done) return done;
  } else if (/\bfree\b/.test(text) && hasDay && said.start && said.end) {
    // "Keep Friday 6 to 9 free" keeps study off those hours; classes and work there stay as they are,
    // and the study that was there is moved (asked about first).
    const done = freeDay(said, text, memory, ctx);
    if (done) return done;
  }

  if (IS_IT_IN.test(text) && !hasTime) {
    const found = sameOnOtherDays(said, memory, ctx, true);
    if (found) return found;
    return turn(memory, ctx.forms.length ? [{ text: 'Here is what I have:', lines: ctx.forms.map((f) => `${f.title}, ${dateName(f.date)} ${time(f.start)} to ${time(f.end)}`) }] : 'Nothing is added yet.');
  }

  const read = readCommitments(typed, ctx.today);
  const partial = memory.partials[0];
  // An answer to what was asked, unless the message is clearly about something else.
  if (partial && (!said.category || !partial.category || said.category === partial.category) && (hasDay || hasTime || /^\W*(at |until |till )?\d{1,2}(:\d\d)?\W*$/.test(text))) {
    const next = fill(partial, said, text);
    const done = completed(next);
    const rest = memory.partials.slice(1);
    if (done) return turn({ ...memory, partials: rest, drafts: withNew(memory.drafts, [done]) });
    if (next.start && next.end && next.end <= next.start) return turn(memory, 'That ends before it starts. What are the two times?');
    return turn({ ...memory, partials: [next, ...rest] });
  }
  if (read.items.length) {
    const unfinished = read.unread.map((u) => ({ ...slotsIn(u.quote, ctx.today), quote: u.quote }));
    return turn({ ...memory, drafts: withNew(memory.drafts, read.items), partials: [...memory.partials, ...unfinished], wantApply: false, wantRoom: false });
  }
  if (AGAIN.test(text) && hasDay && !hasTime) {
    const copied = sameOnOtherDays(said, memory, ctx, false);
    if (copied) return copied;
  }
  if (hasTime && CHANGE.test(text)) {
    const changed = correction(said, text, memory, ctx);
    if (changed) return changed;
  }
  if (QUESTION.test(text) && !hasTime) {
    const told = answer(text, ctx);
    if (told) return turn(memory, [told]);
  }
  // A bare time while something waits for a yes is a correction of it.
  if (hasTime && !hasDay && !said.category) {
    const changed = correction(said, text, memory, ctx);
    if (changed) return changed;
  }
  // The start of something new: keep what was said and ask for the rest.
  if (said.category || (hasDay && hasTime)) {
    const fresh: Partial_ = { ...said, quote: text };
    const done = completed(fresh);
    return done ? turn({ ...memory, drafts: withNew(memory.drafts, [done]) }) : turn({ ...memory, partials: [fresh, ...memory.partials], wantApply: false, wantRoom: false });
  }
  if (hasDay) {
    const copied = sameOnOtherDays(said, memory, ctx, false);
    if (copied) return copied;
    return turn({ ...memory, partials: [{ ...said, quote: text }, ...memory.partials] });
  }
  const told = answer(text, ctx);
  if (told) return turn(memory, [told]);
  return turn(memory, [{ text: 'Sorry, I didn’t follow that.' }, HELP]);
}
