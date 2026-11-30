// The calendar as the assistant sees it, and the changes it can make to it: remove, move, add study
// and add something of the student's own. Pure. Every change follows the calendar's rules
// (logic/calendarRules.ts); a refused one says why and, where it can, what time would work instead.
// What it reports as done is exactly what changed, so the assistant can never claim anything else.
import { DateTime } from 'luxon';
import { nowIso, toLocalDate, weekStartOf } from '../../lib/format';
import { SLEEP_PROBLEM, activityProblem, busyNamed, classItemId, classesInWeek, isStudyFree, nearestFree, nearestInSleep, newAdhocBlock, onlySleep, onlyTheirs, placementProblem, skippedClasses, type Activity, type Placement } from '../../logic';
import { applyChange } from '../../logic/changes';
import { applicationLabel } from '../../logic/demand';
import { schedulerTasks } from '../../logic/tasks';
import type { ISODate, ISODateTime, PlanBlock, PlannerInput, ScheduleResult, Shift } from '../../types';
import { applyEdit, timeProblem } from '../week/editItemModel';
import { moveSentence, scheduleMoves, type SessionMove, type Span } from '../week/moves';
import { itemsForWeek, shiftsForWeek, type WeekItem } from '../week/weekModel';
import type { Context, Effect } from './chatModel';

const MIN_MS = 60_000;

export interface CalendarEntry {
  /** What the assistant names it by. */
  ref: string;
  kind: 'study' | 'shift' | 'event' | 'class' | 'protected';
  title: string;
  start: ISODateTime;
  end: ISODateTime;
  item: WeekItem;
}

/**
 * `anyway`: the student agreed to study going off the calendar when there is no other time for it.
 * `sleep`: they agreed to use sleep time. `kept`: protected time, or time kept free of study.
 */
export type CalendarOp =
  | { op: 'remove'; ref: string }
  | { op: 'move'; ref: string; start: ISODateTime; end: ISODateTime; anyway?: boolean; sleep?: boolean }
  /** A study session to another time Juggle picks, on `date` when the student named a day. */
  | { op: 'relocate'; ref: string; date?: ISODate; anyway?: boolean }
  | { op: 'study'; taskId?: string; start: ISODateTime; end: ISODateTime; anyway?: boolean; sleep?: boolean; kept?: boolean }
  /** No study on these days (or those hours of them): what is there moves elsewhere. */
  | { op: 'free'; dates: ISODate[]; start?: string; end?: string; anyway?: boolean }
  /** Study may go on these days again. */
  | { op: 'allow'; dates: ISODate[] }
  /** Classes are over: none after this day. */
  | { op: 'endClasses'; after: ISODate }
  /** Study of this length at the next time Juggle can find. */
  | { op: 'fit'; taskId?: string; minutes: number }
  | { op: 'add'; title: string; category: Activity['category']; start: ISODateTime; end: ISODateTime; anyway?: boolean; kept?: boolean };

export interface EditResult {
  input: PlannerInput;
  schedule: ScheduleResult;
  /** What changed, one short sentence each. */
  done: string[];
  /** What didn't, and why. */
  refused: string[];
  /** The changes that went through, to save. */
  applied: CalendarOp[];
  /** A time that would work for what was refused, offered as one yes. */
  instead: { ops: CalendarOp[]; label: string } | null;
  /** The first day that changed, to show it. */
  date: ISODate | null;
  /** Study that changed time, to show and say where it went. */
  moves: SessionMove[];
}

const zoneOfInput = (input: PlannerInput) => input.profile.timezone || 'America/Edmonton';
const dateParts = (date: ISODate) => {
  const [year, month, day] = date.split('-').map(Number);
  return { year, month, day };
};

/** "Thu, Dec 3" and "7 to 8 pm". */
const dayName = (iso: ISODateTime, tz: string) => DateTime.fromISO(iso, { zone: tz }).toFormat('ccc LLL d', { locale: 'en-US' });
function times(start: ISODateTime, end: ISODateTime, tz: string): string {
  const clock = (iso: ISODateTime) => DateTime.fromISO(iso, { zone: tz }).toFormat('h:mm a', { locale: 'en-US' }).replace(':00', '').toLowerCase();
  const [a, b] = [clock(start), clock(end)];
  return `${a.slice(-2) === b.slice(-2) ? a.slice(0, -3) : a} to ${b}`;
}
export const whenWords = (start: ISODateTime, end: ISODateTime, tz: string) => `${dayName(start, tz)}, ${times(start, end, tz)}`;

function refOf(item: WeekItem, input: PlannerInput, tz: string): string {
  const date = toLocalDate(item.start, tz);
  if (item.kind === 'shift') return `shift:${item.start}`;
  if (item.kind === 'protected') return `${item.id}@${date}`;
  if (item.kind === 'class') {
    const [, courseId, index] = item.id.split(':');
    const slot = input.courses.find((c) => c.id === courseId)?.classMeetings[Number(index)];
    return classItemId(courseId, date, slot?.start ?? '');
  }
  return item.id;
}

const KIND: Record<WeekItem['kind'], CalendarEntry['kind']> = { block: 'study', class: 'class', shift: 'shift', protected: 'protected', event: 'event' };
const entryOf = (item: WeekItem, input: PlannerInput, tz: string): CalendarEntry => ({ ref: refOf(item, input, tz), kind: KIND[item.kind], title: item.title, start: item.start, end: item.end, item });

/** Everything on the calendar from today for `days` days, soonest first. */
export function calendarEntries(input: PlannerInput, schedule: ScheduleResult, now: ISODateTime, days = 14): CalendarEntry[] {
  const tz = zoneOfInput(input);
  const today = toLocalDate(now, tz);
  const until = DateTime.fromISO(today).plus({ days }).toISODate() as ISODate;
  const out: CalendarEntry[] = [];
  for (let week = weekStartOf(today, tz); week < until; week = DateTime.fromISO(week).plus({ weeks: 1 }).toISODate() as ISODate) {
    for (const item of itemsForWeek(input, schedule, week)) {
      const date = toLocalDate(item.start, tz);
      if (date >= today && date < until) out.push(entryOf(item, input, tz));
    }
  }
  return out;
}

/** The chat's context with the calendar to read, try changes on and find free time in. */
export function withCalendar(ctx: Context): Context {
  const { board } = ctx;
  if (!board) return ctx;
  let entries: CalendarEntry[] | undefined;
  return {
    ...ctx,
    // Worked out when first read.
    get calendar() {
      return (entries ??= calendarEntries(board.input, board.schedule, ctx.now ?? nowIso()));
    },
    // The rules are checked against the time right now, not when the page last drew.
    checkEdit: (ops) => editCalendar(board.input, board.schedule, ops, nowIso()),
    freeOn: (date, minutes, after, before) => freeOn(board.input, board.schedule, date, minutes, nowIso(), after, before),
  };
}

/** An edit carries the code that makes it, so the rest of the app needn't load it. */
export const runnable = (effect: Effect): Effect =>
  effect.type === 'edit' ? { ...effect, apply: (input, schedule, now) => editCalendar(input, schedule, effect.ops, now) } : effect;

/** The thing a ref names, as the calendar stands now. */
export function findEntry(input: PlannerInput, schedule: ScheduleResult, ref: string): CalendarEntry | null {
  const tz = zoneOfInput(input);
  if (ref.startsWith('block:') || ref.startsWith('plan:')) {
    const block = schedule.blocks.find((b) => `block:${b.id}` === ref || b.id === ref);
    return block ? { ref, kind: 'study', title: block.title, start: block.start, end: block.end, item: { kind: 'block', id: `block:${block.id}`, start: block.start, end: block.end, title: block.title, block } } : null;
  }
  const at = ref.startsWith('shift:') ? ref.slice(6) : ref.startsWith('event:') ? input.oneOffEvents.find((e) => `event:${e.id}` === ref)?.start : /@(\d{4}-\d{2}-\d{2})/.exec(ref)?.[1];
  if (!at || !DateTime.fromISO(at).isValid) return null;
  const item = itemsForWeek(input, schedule, weekStartOf(at, tz)).find((i) => i.kind !== 'block' && refOf(i, input, tz) === ref);
  return item ? entryOf(item, input, tz) : null;
}

/** The work a new study session is for: the one named, else what most needs time before its deadline. */
function workFor(input: PlannerInput, schedule: ScheduleResult, taskId: string | undefined, end: ISODateTime): { taskId: string; title: string; kind: PlanBlock['kind']; picked: boolean } | null {
  const named = (id: string, title: string, kind: PlanBlock['kind'], picked: boolean) => ({ taskId: id, title: schedule.blocks.find((b) => b.taskId === id)?.title ?? title, kind, picked });
  if (taskId) {
    for (const c of input.courses) {
      const d = c.deliverables.find((x) => `prep:${x.id}` === taskId);
      if (d) return named(taskId, `${c.code} ${d.title} prep`, 'study', false);
    }
    const a = input.applications.find((x) => `app:${x.id}` === taskId);
    if (a) return named(taskId, applicationLabel(a), 'application', false);
  }
  const endMs = Date.parse(end);
  const open = schedulerTasks(input).filter((t) => (t.id.startsWith('prep:') || t.id.startsWith('app:')) && t.dueMs - 30 * MIN_MS >= endMs);
  // Work that doesn't fit the plan yet needs the time most; otherwise what is due soonest.
  const next = open.find((t) => schedule.unplaced.some((u) => u.taskId === t.id)) ?? open[0];
  return next ? named(next.id, next.title, next.kind, true) : null;
}

const SHORTEST_PIECE_MIN = 30;
const MOST_PIECES = 3;

/**
 * Time for `minutes` of this work before its deadline, as close to `near` as the rules allow: in one
 * piece when possible, else up to three. Null when it can't all fit.
 */
function findTime(input: PlannerInput, schedule: ScheduleResult, taskId: string | undefined, near: ISODateTime, minutes: number, now: ISODateTime): Span[] | null {
  const pieces: Span[] = [];
  let blocks = schedule.blocks;
  let left = minutes;
  while (left > 0) {
    if (pieces.length === MOST_PIECES) return null;
    let found: Span | null = null;
    for (let size = left; size >= Math.min(left, SHORTEST_PIECE_MIN); size -= 15) {
      // What would be left over has to be long enough to be a session too.
      if (left - size > 0 && left - size < SHORTEST_PIECE_MIN) continue;
      const end = new Date(Date.parse(near) + size * MIN_MS).toISOString();
      found = nearestFree(input, { ...schedule, blocks }, { taskId, start: near, end }, now);
      if (found) {
        left -= size;
        break;
      }
    }
    if (!found) return null;
    pieces.push(found);
    blocks = [...blocks, { ...newAdhocBlock('Taken', found.start, found.end) }];
  }
  return pieces.sort((a, b) => a.start.localeCompare(b.start));
}

/** A session put at its new time or times; the first keeps its id. */
const placedAt = (block: PlanBlock, to: Span[]): PlanBlock[] => to.map((p, i) => ({ ...block, ...p, id: i ? `${block.id}:${i + 1}` : block.id, pinned: true }));

const minutesOf = (s: Span) => Math.round((Date.parse(s.end) - Date.parse(s.start)) / MIN_MS);
const lengthWords = (minutes: number) => (minutes % 60 === 0 ? `${minutes / 60} h` : minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`);

/** Applies the changes one after another, each checked against the calendar as it then stands. */
export function editCalendar(input: PlannerInput, schedule: ScheduleResult, ops: CalendarOp[], now: ISODateTime): EditResult {
  const tz = zoneOfInput(input);
  const out: EditResult = { input, schedule, done: [], refused: [], applied: [], instead: null, date: null, moves: [] };
  const done = (op: CalendarOp, text: string, at: ISODateTime) => {
    out.done.push(text);
    out.applied.push(op);
    out.date ??= toLocalDate(at, tz);
  };
  /** The closest free time on the day asked for; another day only when that one has none. */
  const near = (place: Placement) => nearestFree(out.input, out.schedule, place, now, toLocalDate(place.start, tz)) ?? nearestFree(out.input, out.schedule, place, now);
  const offer = (op: CalendarOp & { start: ISODateTime; end: ISODateTime }, free: Span | null) => {
    if (free && !out.instead) out.instead = { ops: [{ ...op, ...free }], label: `${whenWords(free.start, free.end, tz)} is free. Use that?` };
  };
  /** Rules no study can give way to: other study can be moved, these can't. */
  const fixedProblem = (place: Placement) => placementProblem(out.input, { ...out.schedule, blocks: [] }, place, now);

  /**
   * Moves the study something now covers to other free time before its deadline. What has none comes
   * off, and is reported as not planned.
   */
  function makeRoomFor(taken: Span, keep?: string): { moves: SessionMove[]; lost: SessionMove[] } {
    const covered = out.schedule.blocks.filter((b) => b.id !== keep && !b.done && Date.parse(b.start) >= Date.parse(now) && Date.parse(b.start) < Date.parse(taken.end) && Date.parse(taken.start) < Date.parse(b.end));
    // All lifted first, so one covered session's old time doesn't block another's new one.
    out.schedule = { ...out.schedule, blocks: out.schedule.blocks.filter((b) => !covered.includes(b)) };
    const result: { moves: SessionMove[]; lost: SessionMove[] } = { moves: [], lost: [] };
    for (const b of covered) {
      // The new thing's own time counts as taken, whatever it is.
      const busy = { ...out.schedule, blocks: [...out.schedule.blocks, newAdhocBlock('Taken', taken.start, taken.end)] };
      const to = findTime(out.input, busy, b.taskId, b.start, minutesOf(b), now) ?? [];
      const move: SessionMove = { title: b.title, from: [{ start: b.start, end: b.end }], to };
      result.moves.push(move);
      if (to.length) out.schedule = { ...out.schedule, blocks: [...out.schedule.blocks, ...placedAt(b, to)] };
      else {
        result.lost.push(move);
        const hours = minutesOf(b) / 60;
        const listed = out.schedule.unplaced.find((u) => u.taskId === b.taskId);
        out.schedule = {
          ...out.schedule,
          unplaced: listed
            ? out.schedule.unplaced.map((u) => (u === listed ? { ...u, hours: u.hours + hours } : u))
            : [...out.schedule.unplaced, { taskId: b.taskId, title: b.title, hours, reason: 'No free study time before the deadline' }],
        };
      }
    }
    return result;
  }

  /**
   * Finishes a change that covers study: says it with where each session went. When some would have
   * no time left, nothing changes until the student agrees.
   */
  function settle(op: Extract<CalendarOp, { anyway?: boolean }>, before: Pick<EditResult, 'input' | 'schedule'>, room: ReturnType<typeof makeRoomFor>, text: string, at: ISODateTime, question: string, own: SessionMove[] = []) {
    if (room.lost.length && !op.anyway) {
      Object.assign(out, before);
      const hours = room.lost.reduce((sum, m) => sum + minutesOf(m.from[0]), 0);
      const names = [...new Set(room.lost.map((m) => m.title))].join(' and ');
      ask({ ...op, anyway: true }, `That leaves ${lengthWords(hours)} of ${names} with no free time before it’s due.`, question);
      return;
    }
    out.moves.push(...own, ...room.moves);
    done(op, text, at);
    // Each session that moved has its own line.
    out.done.push(...room.moves.map((m) => moveSentence(m, tz)));
  }

  const state = () => ({ input: out.input, schedule: out.schedule });
  /** Time added for work comes off what was listed as not planned for it. */
  function nowPlanned(taskId: string, minutes: number) {
    const unplaced = out.schedule.unplaced.flatMap((u) => (u.taskId !== taskId ? [u] : u.hours - minutes / 60 > 0 ? [{ ...u, hours: u.hours - minutes / 60 }] : []));
    out.schedule = { ...out.schedule, unplaced };
  }
  /**
   * Changes waiting on the student's yes. Several are one question, so nothing asked for is dropped
   * because something else needed asking about too.
   */
  const asks: { op: CalendarOp; why: string; question: string }[] = [];
  const ask = (op: CalendarOp, why: string, question: string) => asks.push({ op, why, question });
  /** With no waking time left, a time in their sleep is offered: used only on a yes. */
  function offerSleep(place: Placement, op: (span: Span) => CalendarOp): boolean {
    const found = nearestInSleep(out.input, out.schedule, place, now);
    if (found) ask(op(found), `The only time left before it’s due is in your sleep: ${whenWords(found.start, found.end, tz)}.`, 'Use it?');
    return !!found;
  }

  for (const op of ops) {
    if (op.op === 'free') {
      const { sleepStart, sleepEnd } = out.input.profile;
      const marked = op.dates.flatMap((date) => {
        const clock = (hhmm: string) => DateTime.fromISO(`${date}T${hhmm}`, { zone: tz });
        const midnight = DateTime.fromISO(date, { zone: tz });
        const whole = !(op.start && op.end);
        const taken = { from: whole ? midnight : clock(op.start!), to: whole ? midnight.plus({ days: 1 }) : clock(op.end!) };
        if (taken.to.toMillis() <= Date.parse(now)) {
          out.refused.push(`${dayName(clock('12:00').toUTC().toISO()!, tz)} has already passed.`);
          return [];
        }
        // Saved as the waking hours of the day, or the hours named.
        const start = (whole ? clock(sleepEnd) : taken.from).toUTC().toISO()!;
        const end = (whole ? clock(sleepStart).plus({ days: sleepStart > sleepEnd ? 0 : 1 }) : taken.to).toUTC().toISO()!;
        return [{ date, taken: { start: taken.from.toUTC().toISO()!, end: taken.to.toUTC().toISO()! }, event: { id: whole ? `free-day:${date}` : `free-time:${start}`, title: whole ? 'Free day' : 'Kept free', start, end } }];
      });
      if (!marked.length) continue;
      const before = state();
      // All marked first, so nothing is moved from one of these days onto another.
      for (const m of marked) out.input = applyChange(out.input, { type: 'add_event', event: m.event });
      const rooms = marked.map((m) => makeRoomFor(m.taken));
      const room = { moves: rooms.flatMap((r) => r.moves), lost: rooms.flatMap((r) => r.lost) };
      const days = marked.map((m) => dayName(m.event.start, tz)).join(' and ');
      const hours = op.start && op.end ? `, ${times(marked[0].event.start, marked[0].event.end, tz)},` : '';
      settle(op, before, room, `${days}${hours} ${marked.length > 1 ? 'are' : 'is'} free of study.`, marked[0].event.start, 'Keep it free anyway?');
      continue;
    }

    if (op.op === 'allow') {
      const gone = out.input.oneOffEvents.filter((e) => isStudyFree(e) && op.dates.includes(toLocalDate(e.start, tz)));
      if (!gone.length) {
        out.refused.push('That day isn’t being kept free of study.');
        continue;
      }
      out.input = gone.reduce((plan, e) => applyChange(plan, { type: 'remove_event', eventId: e.id }), out.input);
      done(op, `Study can go on ${[...new Set(gone.map((e) => dayName(e.start, tz)))].join(' and ')} again.`, gone[0].start);
      continue;
    }

    if (op.op === 'endClasses') {
      const today = toLocalDate(now, tz);
      const gone: string[] = [];
      for (let week = weekStartOf(op.after, tz); week <= out.input.semesterEnd; week = DateTime.fromISO(week).plus({ weeks: 1 }).toISODate() as ISODate) {
        for (const c of classesInWeek(out.input, week)) {
          const id = classItemId(c.course.id, c.date, c.slot.start);
          if (c.date > op.after && c.date >= today && c.date <= out.input.semesterEnd && !skippedClasses(out.input).includes(id)) gone.push(id);
        }
      }
      const last = dayName(DateTime.fromISO(`${op.after}T12:00`, { zone: tz }).toUTC().toISO()!, tz);
      if (!gone.length) {
        out.refused.push(`There are no classes after ${last}.`);
        continue;
      }
      out.input = { ...out.input, skippedClasses: [...skippedClasses(out.input), ...gone] } as PlannerInput;
      done(op, `Removed ${gone.length} ${gone.length === 1 ? 'class' : 'classes'} after ${last}.`, DateTime.fromISO(`${op.after}T12:00`, { zone: tz }).plus({ days: 1 }).toUTC().toISO()!);
      continue;
    }

    if (op.op === 'fit') {
      const soonest = new Date(Math.ceil(Date.parse(now) / (15 * MIN_MS)) * 15 * MIN_MS).toISOString();
      const work = workFor(out.input, out.schedule, op.taskId, new Date(Date.parse(soonest) + op.minutes * MIN_MS).toISOString());
      const found = findTime(out.input, out.schedule, work?.taskId, soonest, op.minutes, now);
      if (!found) {
        const wanted = { taskId: work?.taskId, start: soonest, end: new Date(Date.parse(soonest) + op.minutes * MIN_MS).toISOString() };
        if (!offerSleep(wanted, (span) => ({ op: 'study', taskId: work?.taskId, ...span, sleep: true }))) out.refused.push(`Not added. There’s no free ${lengthWords(op.minutes)}${work ? ` before ${work.title} is due` : ''}.`);
        continue;
      }
      const own = newAdhocBlock('Study', found[0].start, found[0].end);
      const block: PlanBlock = work ? { ...own, taskId: work.taskId, title: work.title, kind: work.kind } : own;
      out.schedule = { ...out.schedule, blocks: [...out.schedule.blocks, ...placedAt(block, found)] };
      nowPlanned(block.taskId, op.minutes);
      done(op, `Added ${block.title}, ${found.map((p) => whenWords(p.start, p.end, tz)).join(' and ')}.`, found[0].start);
      continue;
    }

    if (op.op === 'study') {
      const work = workFor(out.input, out.schedule, op.taskId, op.end);
      const place = { taskId: work?.taskId, start: op.start, end: op.end, sleepOk: op.sleep, protectedOk: op.kept, freeOk: op.kept };
      const why = fixedProblem(place);
      if (why) {
        if (onlyTheirs(out.input, { ...out.schedule, blocks: [] }, place, now)) {
          ask({ ...op, ...(why === SLEEP_PROBLEM ? { sleep: true } : { kept: true }) }, why, 'Add it anyway?');
          continue;
        }
        out.refused.push(`Not added. ${why}`);
        offer({ ...op, taskId: work?.taskId }, near({ ...place, sleepOk: false }));
        continue;
      }
      const before = state();
      const own = newAdhocBlock('Study', op.start, op.end);
      const block: PlanBlock = work ? { ...own, taskId: work.taskId, title: work.title, kind: work.kind } : own;
      out.schedule = { ...out.schedule, blocks: [...out.schedule.blocks, block] };
      const room = makeRoomFor(place, block.id);
      nowPlanned(block.taskId, minutesOf(place));
      settle(op, before, room, `Added ${block.title}, ${whenWords(op.start, op.end, tz)}.${work?.picked && !op.taskId ? ' It’s due next.' : ''}`, op.start, 'Add it anyway?');
      continue;
    }

    if (op.op === 'add') {
      const id = crypto.randomUUID();
      // Nobody works two shifts at once: hours that run into a shift they already have make it one
      // shift covering both, so nothing they were down for is cut.
      const week = weekStartOf(op.start, tz);
      const weekShifts = op.category === 'work' ? shiftsForWeek(out.input, week) : [];
      const same = weekShifts.filter((x) => Date.parse(x.start) < Date.parse(op.end) && Date.parse(op.start) < Date.parse(x.end));
      const when = {
        start: new Date(Math.min(Date.parse(op.start), ...same.map((x) => Date.parse(x.start)))).toISOString(),
        end: new Date(Math.max(Date.parse(op.end), ...same.map((x) => Date.parse(x.end)))).toISOString(),
      };
      if (same.length === 1 && Date.parse(same[0].start) === Date.parse(when.start) && Date.parse(same[0].end) === Date.parse(when.end)) {
        out.refused.push(`You’re already working then: ${same[0].jobLabel}, ${whenWords(same[0].start, same[0].end, tz)}.`);
        continue;
      }
      const label = same[0]?.jobLabel ?? op.title;
      const others = weekShifts.filter((x) => !same.includes(x)).map((x, i) => ({ id: out.input.shifts.find((s) => s.start === x.start && s.end === x.end && s.jobLabel === x.jobLabel)?.id ?? `edit:${week}:${i}`, jobLabel: x.jobLabel, offCampus: x.offCampus, start: x.start, end: x.end, confirmed: true }));
      const activity: Activity = { id, title: label, category: op.category, start: when.start, end: when.end, level: 'need', travelMin: 0 };
      // Their own time may run into the night or a day kept free of study, but never into the past or
      // over something fixed. Study isn't fixed: what it covers is moved, nothing else.
      const place = { ...when, sleepOk: true, freeOk: true, protectedOk: op.kept, ...(same.length ? { was: { start: same[0].start, end: same[0].end } } : {}) };
      // The week without the shifts being replaced. An empty shift keeps it a real roster, so the usual
      // week can't come back in their place.
      const monday = DateTime.fromISO(week, { zone: tz }).toUTC().toISO()!;
      const without = same.length ? applyChange(out.input, { type: 'confirm_week_shifts', weekStart: week, shifts: [...others, { id: `none:${week}`, jobLabel: label, offCampus: false, start: monday, end: monday, confirmed: true }] }) : out.input;
      // Only the hours being added are checked: a shift already under way may be made longer.
      const where = placementProblem(without, { ...out.schedule, blocks: [] }, { ...place, start: op.start, end: op.end, was: undefined }, now);
      const why = activityProblem(without, activity, now) ?? where;
      if (why) {
        if (onlyTheirs(without, { ...out.schedule, blocks: [] }, { start: op.start, end: op.end }, now)) {
          ask({ ...op, kept: true }, why, `Add ${op.title} anyway?`);
          continue;
        }
        out.refused.push(`${op.title} not added. ${why}`);
        offer(op, near({ start: op.start, end: op.end }));
        continue;
      }
      const before = state();
      if (op.category === 'work') {
        const shift: Shift = { id, jobLabel: label, offCampus: same[0]?.offCampus ?? true, confirmed: true, ...when };
        out.input = same.length ? applyChange(out.input, { type: 'confirm_week_shifts', weekStart: week, shifts: [...others, shift] }) : applyChange(out.input, { type: 'add_shift', shift });
      } else out.input = applyChange(out.input, { type: 'add_event', event: { id: `activity:${id}`, title: op.title, ...when } });
      const text = same.length
        ? `Your ${label} shift is now ${whenWords(when.start, when.end, tz)} (it was ${same.map((x) => times(x.start, x.end, tz)).join(' and ')}).`
        : `Added ${op.title}, ${whenWords(op.start, op.end, tz)}.`;
      settle(op, before, makeRoomFor(when), text, when.start, `Add ${op.title} anyway?`);
      continue;
    }

    const entry = findEntry(out.input, out.schedule, op.ref);
    if (!entry) {
      out.refused.push('I couldn’t find that on your calendar.');
      continue;
    }
    const { item } = entry;
    const was = whenWords(entry.start, entry.end, tz);

    if (op.op === 'relocate') {
      if (item.kind !== 'block') {
        out.refused.push(`Which day and time should ${entry.title} go to?`);
        continue;
      }
      const { block } = item;
      const place = { taskId: block.taskId, start: entry.start, end: entry.end };
      let to: Span[] | null = null;
      if (op.date) {
        // Around the same hour on the day named. Its present time still counts as taken.
        const start = DateTime.fromISO(entry.start, { zone: tz }).set(dateParts(op.date)).toUTC().toISO()!;
        const wanted = { ...place, start, end: new Date(Date.parse(start) + minutesOf(entry) * MIN_MS).toISOString() };
        const found = nearestFree(out.input, out.schedule, wanted, now, op.date);
        if (found) to = [found];
        else {
          const other = nearestFree(out.input, out.schedule, wanted, now);
          out.refused.push(`Not moved. There’s no free time for ${entry.title} on ${dayName(start, tz)}.`);
          if (other) out.instead ??= { ops: [{ op: 'move', ref: op.ref, ...other }], label: `${whenWords(other.start, other.end, tz)} is free. Use that?` };
          else offerSleep(wanted, (span) => ({ op: 'move', ref: op.ref, ...span, sleep: true }));
          continue;
        }
      } else {
        // "Another day": any day but the one it's on first, then wherever there's room.
        const today = DateTime.fromISO(entry.start, { zone: tz }).startOf('day');
        const thatDay = newAdhocBlock('Taken', today.toUTC().toISO()!, today.plus({ days: 1 }).toUTC().toISO()!);
        const minutes = minutesOf(entry);
        to = findTime(out.input, { ...out.schedule, blocks: [...out.schedule.blocks, thatDay] }, block.taskId, entry.start, minutes, now)
          ?? findTime(out.input, out.schedule, block.taskId, entry.start, minutes, now);
        if (!to) {
          if (!offerSleep(place, (span) => ({ op: 'move', ref: op.ref, ...span, sleep: true }))) out.refused.push(`Not moved. There’s no other free time for ${entry.title} before it’s due.`);
          continue;
        }
      }
      out.schedule = { ...out.schedule, blocks: [...out.schedule.blocks.filter((b) => b.id !== block.id), ...placedAt(block, to)] };
      const move = { title: entry.title, from: [{ start: entry.start, end: entry.end }], to };
      out.moves.push(move);
      done(op, moveSentence(move, tz), to[0].start);
      continue;
    }

    if (op.op === 'move') {
      if (item.kind === 'class' || item.kind === 'protected') {
        out.refused.push(`${entry.title} is ${item.kind === 'class' ? 'a class' : 'protected time'}. Tap it on the calendar to change it.`);
        continue;
      }
      const to = { start: op.start, end: op.end };
      if (Date.parse(to.start) === Date.parse(entry.start) && Date.parse(to.end) === Date.parse(entry.end)) {
        out.refused.push(`${entry.title} is already at ${was}.`);
        continue;
      }
      const place = item.kind === 'block' ? { blockId: item.block.id, taskId: item.block.taskId, ...to, was: item, sleepOk: op.sleep } : null;
      const why = place ? fixedProblem(place) : timeProblem(out.input, out.schedule, item, to, now);
      if (why) {
        if (place && onlySleep(out.input, { ...out.schedule, blocks: [] }, place, now)) {
          ask({ ...op, sleep: true }, SLEEP_PROBLEM, 'Move it there anyway?');
          continue;
        }
        out.refused.push(`Not moved. ${why}`);
        // Its present time still counts as taken, so what's offered is somewhere else.
        if (item.kind === 'block') offer(op, near({ taskId: item.block.taskId, ...to }));
        continue;
      }
      const before = state();
      const from = DateTime.fromISO(op.start, { zone: tz });
      const next = applyEdit(out.input, out.schedule, item, { title: entry.title, date: from.toISODate() as ISODate, start: from.toFormat('HH:mm'), end: DateTime.fromISO(op.end, { zone: tz }).toFormat('HH:mm') }, tz, now);
      out.input = next.input;
      out.schedule = next.schedule;
      // A shift or event moved: the planner may have shifted study around it. Anything still under it moves too.
      const shifted = item.kind === 'block' ? [] : scheduleMoves(before.schedule.blocks, out.schedule.blocks, now);
      const own = { title: entry.title, from: [{ start: entry.start, end: entry.end }], to: [to] };
      const room = makeRoomFor(to, item.kind === 'block' ? item.block.id : undefined);
      room.moves.unshift(...shifted);
      settle(op, before, room, `Moved ${entry.title} from ${was} to ${whenWords(op.start, op.end, tz)}.`, op.start, 'Move it anyway?', [own]);
      continue;
    }

    if (item.kind === 'protected') {
      out.refused.push(`${entry.title} is protected time. Tap it on the calendar to change it.`);
      continue;
    }
    if (item.kind === 'block') {
      out.schedule = { ...out.schedule, blocks: out.schedule.blocks.filter((b) => b.id !== item.block.id) };
    } else if (item.kind === 'event') {
      out.input = applyChange(out.input, { type: 'remove_event', eventId: item.id.slice('event:'.length) });
    } else if (item.kind === 'shift') {
      // That week's roster, confirmed without this one shift.
      const week = weekStartOf(item.start, tz);
      const shifts: Shift[] = shiftsForWeek(out.input, week)
        .filter((s) => !(s.start === item.start && s.end === item.end))
        .map((s, i) => ({ id: out.input.shifts.find((x) => x.start === s.start && x.end === s.end && x.jobLabel === s.jobLabel)?.id ?? `edit:${week}:${i}`, jobLabel: s.jobLabel, offCampus: s.offCampus, start: s.start, end: s.end, confirmed: true }));
      const next = applyChange(out.input, { type: 'confirm_week_shifts', weekStart: week, shifts });
      // A week with no shift left must not fall back to the usual week.
      if (!shifts.length) {
        out.refused.push(`That’s the only ${entry.title} shift that week. Tap “Something came up” to confirm a week with no shifts.`);
        continue;
      }
      out.input = next;
    } else {
      // A class the student is missing: hidden, and its time can be used. Nothing is planned again,
      // so a session removed a moment ago doesn't come back.
      out.input = { ...out.input, skippedClasses: [...new Set([...skippedClasses(out.input), op.ref])] } as PlannerInput;
    }
    done(op, `Removed ${entry.title}, ${was}.`, entry.start);
  }
  if (asks.length) {
    const label = asks.length === 1 ? `${asks[0].why} ${asks[0].question}` : `${[...new Set(asks.map((a) => a.why))].join(' ')} Go ahead with all of it?`;
    out.instead = { ops: asks.map((a) => a.op), label };
  }
  return out;
}

/** The first free time of this length on a date, from `after` (HH:mm) and ending by `before` if given. */
export function freeOn(input: PlannerInput, schedule: ScheduleResult, date: ISODate, minutes: number, now: ISODateTime, after?: string, before?: string): { start: ISODateTime; end: ISODateTime } | null {
  const tz = zoneOfInput(input);
  const clock = /^([01]\d|2[0-3]):[0-5]\d$/;
  // With no time asked for, mid-morning on: not the first minute of the day.
  const usual = input.profile.preferredStudyStart > '10:00' ? input.profile.preferredStudyStart : '10:00';
  const wanted = DateTime.fromISO(`${date}T${after && clock.test(after) ? after : usual}`, { zone: tz });
  const start = wanted.toUTC().toISO()!;
  const end = wanted.plus({ minutes }).toUTC().toISO()!;
  const lower = after && clock.test(after) ? Date.parse(start) : -Infinity;
  const upper = before && clock.test(before) ? DateTime.fromISO(`${date}T${before}`, { zone: tz }).toMillis() : Infinity;
  const fits = (p: { start: ISODateTime; end: ISODateTime }) => Date.parse(p.start) >= lower && Date.parse(p.end) <= upper && toLocalDate(p.start, tz) === date;
  const asked = { start, end };
  if (fits(asked) && !placementProblem(input, schedule, asked, now)) {
    // Daily life (meals, travel) is avoided when another time that day is as good.
    const near = nearestFree(input, schedule, asked, now, date);
    if (near && near.start === start) return asked;
    if (!near || !fits(near)) return asked;
    return near;
  }
  const near = nearestFree(input, schedule, asked, now, date);
  if (near && fits(near)) return near;
  // A limit the nearest time misses: walk the day for one that keeps it.
  const busy = [...busyNamed(input, date, date), ...schedule.blocks.map((b) => ({ startMs: Date.parse(b.start), endMs: Date.parse(b.end) }))];
  for (let t = DateTime.fromISO(`${date}T00:00`, { zone: tz }); t.toISODate() === date; t = t.plus({ minutes: 15 })) {
    const p = { start: t.toUTC().toISO()!, end: t.plus({ minutes }).toUTC().toISO()! };
    const span = { startMs: t.toMillis(), endMs: t.toMillis() + minutes * MIN_MS };
    if (fits(p) && !busy.some((b) => b.startMs < span.endMs && span.startMs < b.endMs) && !placementProblem(input, schedule, p, now)) return p;
  }
  return null;
}
