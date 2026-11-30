import { DateTime } from 'luxon';
import { useEffect, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { formatHours, hoursBetween, localToUtcIso, toLocalDate } from '../../lib/format';
import type { Rescue, RescueTask, TaskOutcome } from '../../logic';
import { DUE_BUFFER_MIN, studyBy } from '../../logic';
import { EXAM_SITTING_MIN } from '../../logic/exams';
import { addDays } from '../../logic/time';
import type { ISODate, ISODateTime } from '../../types';
import { Icon, type IconName } from '../ui';
import { CATEGORY, PROTECTED_HATCH } from '../week/category';
import { lanes } from './calendarLanes';
import type { Move } from './chatModel';
import { at, clock, range, suggestedPieces } from './rescueText';
import { spotKey } from './spotKeys';
import { spotlight } from './spotlight';

const HOUR_PX = 52;
/** Days on one page of the calendar. */
const PAGE_DAYS = 7;
const STEP_MIN = 15;
const SHORTEST_MIN = 30;
const MIN_MS = 60_000;

/**
 * What a block is, said in a word and an icon as well as a colour. This calendar is for finding time,
 * so the work being planned is drawn in full colour and everything already fixed (classes, work, the
 * student's plans) is drawn quietly, with only a coloured edge to say what it is.
 */
type Look = 'assignment' | 'examPrep' | 'apply' | 'class' | 'work' | 'event' | 'own' | 'sitting' | 'clash';
const QUIET = 'bg-paper-raised text-ink-soft border-line';
const LOOKS: Record<Look, { box: string; icon: IconName; quiet?: boolean }> = {
  assignment: { box: CATEGORY.study.block, icon: 'star' },
  examPrep: { box: 'bg-brand-50 text-brand-800 border-brand-500', icon: 'flag' },
  apply: { box: CATEGORY.apply.block, icon: 'mail' },
  class: { box: `${QUIET} ${CATEGORY.class.stripe}`, icon: 'users', quiet: true },
  work: { box: `${QUIET} ${CATEGORY.work.stripe}`, icon: 'briefcase', quiet: true },
  event: { box: `${QUIET} ${CATEGORY.event.stripe}`, icon: 'calendar', quiet: true },
  own: { box: `${QUIET} ${CATEGORY.personal.stripe}`, icon: 'heart', quiet: true },
  sitting: { box: 'bg-ink text-white border-ink', icon: 'flag' },
  clash: { box: 'bg-highlight-soft text-ink border-ink', icon: 'alert' },
};

const EDGE: Record<Look, string> = {
  assignment: CATEGORY.study.stripe,
  examPrep: 'border-l-brand-500',
  apply: CATEGORY.apply.stripe,
  class: CATEGORY.class.stripe,
  work: CATEGORY.work.stripe,
  event: CATEGORY.event.stripe,
  own: CATEGORY.personal.stripe,
  sitting: 'border-l-ink',
  clash: 'border-l-ink',
};

/** The legend, one short word per colour. */
export const RESCUE_KEY: { look: Look; word: string }[] = [
  { look: 'assignment', word: 'Study' },
  { look: 'examPrep', word: 'Exam prep' },
  { look: 'apply', word: 'Application' },
  { look: 'class', word: 'Class' },
  { look: 'work', word: 'Work' },
  { look: 'event', word: 'Your plans' },
];
export const keySwatch = (look: Look) => LOOKS[look].box;

/** Study after midnight belongs to the evening it follows. */
const NIGHT_UNTIL_MIN = 4 * 60;

interface Block {
  key: string;
  date: ISODate;
  /** Minutes after the start of that date; past 1440 is after midnight. */
  from: number;
  start: ISODateTime;
  end: ISODateTime;
  /** The kind, in a word ("Assignment", "Class"), and its name: read out and shown on hover. */
  word: string;
  title: string;
  /** What the box itself says: a short name, and a second line when there is room. */
  name: string;
  sub: string;
  look: Look;
  /** Study in time the student gave up for it (a late night, a skipped class). */
  given?: boolean;
  done?: boolean;
  open?: () => void;
  /** What the chat can point at (spotKeys.ts). */
  spot?: string;
  /** In a preview: where this study was before the change. */
  movedFrom?: { start: ISODateTime; end: ISODateTime };
  /** The order it moves in, so several glide one after another. */
  order?: number;
  /** Study that can be dragged to another time or length. */
  task?: RescueTask;
}

/** A task's own key: coursework is a deadline, the rest an application. */
const taskSpot = (task: { kind: string; refId: string }) => spotKey(task.kind === 'application' ? 'app' : 'deadline', task.refId);

/** How a task's study looks and is named. */
function taskLook(task: RescueTask): { look: Look; word: string } {
  if (task.kind === 'application') return { look: 'apply', word: 'Application' };
  if (task.exam) return { look: 'examPrep', word: 'Exam prep' };
  if (task.type === 'quiz') return { look: 'examPrep', word: 'Quiz prep' };
  return { look: 'assignment', word: task.type === 'project' ? 'Project' : task.type === 'case_report' ? 'Case report' : 'Assignment' };
}

const minutesOf = (iso: ISODateTime, tz: string) => {
  const t = DateTime.fromISO(iso, { zone: tz });
  return t.hour * 60 + t.minute;
};

const placed = (start: ISODateTime, tz: string) => {
  const minute = minutesOf(start, tz);
  const date = toLocalDate(start, tz);
  return minute < NIGHT_UNTIL_MIN ? { date: addDays(date, -1), from: minute + 1440 } : { date, from: minute };
};

/** The moment `minutes` after the start of a date (past 1440 runs into the next day). */
const momentAt = (date: ISODate, minutes: number, tz: string): ISODateTime => {
  const day = minutes >= 1440 ? addDays(date, 1) : date;
  const m = ((minutes % 1440) + 1440) % 1440;
  return localToUtcIso(day, `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`, tz);
};

function blocksFor(result: Rescue, tz: string, onOpenActivity: (id: string) => void, onUseClass: (id: string) => void, moves: Move[] = []): Block[] {
  const { plan, items, clashes, offers } = result;
  const outcomes = new Map(plan.outcomes.map((o) => [o.task.id, o]));
  const last = new Map(plan.sessions.map((s) => [s.taskId, s.start]));
  const make = (key: string, when: { start: ISODateTime; end: ISODateTime }, word: string, title: string, look: Look, extra: Partial<Block> = {}): Block => ({ key, ...placed(when.start, tz), start: when.start, end: when.end, word, title, name: title, sub: '', look, ...extra });
  // In a preview, each new session of a piece of work is paired with one it lost, in time order.
  let order = 0;
  const study = plan.sessions.map((s, i) => {
    const o = outcomes.get(s.taskId)!;
    const { look, word } = taskLook(o.task);
    const move = moves.find((m) => m.taskId === s.taskId);
    const n = move ? move.to.findIndex((p) => p.start === s.start && p.end === s.end) : -1;
    const moved = move && n >= 0 ? { movedFrom: move.from.length ? move.from[Math.min(n, move.from.length - 1)] : undefined, order: order++ } : {};
    return make(`study:${i}`, s, word, o.task.kind === 'study' ? `${o.task.code} ${o.task.title}` : o.task.title, look, { ...(o.task.kind === 'study' ? { name: o.task.code, sub: look === 'examPrep' ? `${word}: ${o.task.title}` : o.task.title } : {}), given: s.over.length > 0, spot: taskSpot(o.task), done: o.finish !== null && last.get(s.taskId) === s.start, task: o.task, ...moved });
  });
  const exams = plan.outcomes
    .filter((o) => o.task.exam)
    .map((o) => make(`exam:${o.task.id}`, { start: o.task.due, end: new Date(Date.parse(o.task.due) + EXAM_SITTING_MIN * MIN_MS).toISOString() }, 'Exam', `${o.task.code} ${o.task.title}`, 'sitting', { name: o.task.code, sub: 'Exam', spot: taskSpot(o.task) }));
  const busy = items
    // A session the student forced in is drawn as study, not as a second block.
    .filter((i) => i.kind !== 'exam' && !i.id.startsWith('added:study:'))
    .flatMap((item) => {
      const added = item.id.startsWith('added:') ? () => onOpenActivity(item.id.slice('added:'.length)) : undefined;
      const offer = offers.find((o) => o.id === item.id);
      const open = added ?? (offer ? () => onUseClass(item.id) : undefined);
      if (offer?.state === 'confirmed') return [];
      // Clashing things are never drawn on top of each other: what gives way shows only what would be
      // left, and what is kept is marked while the student still has to confirm it.
      const waiting = clashes.filter((c) => !c.choice);
      const giving = waiting.filter((c) => c.give.id === item.id);
      const pieces = giving.length ? suggestedPieces(item, giving).filter((p) => item.held.some((h) => h.start < p.end && p.start < h.end)) : item.held;
      const asking = waiting.some((c) => c.keep.id === item.id);
      const look: Look = asking ? 'clash' : item.kind === 'class' ? 'class' : item.kind === 'work' ? 'work' : 'event';
      const word = asking ? 'Confirm' : item.kind === 'class' ? 'Class' : item.kind === 'work' ? 'Work' : added ? 'Your plan' : 'Event';
      const spot = item.id.startsWith('added:') ? spotKey('added', item.id.slice('added:'.length)) : undefined;
      // A class says enough with its code; a shift or plan also says its hours.
      return pieces.map((p, n) => make(`${item.id}:${n}`, p, word, item.title.replace(/ class$/, ''), look, { open, spot, sub: asking ? 'Needs your OK' : item.kind === 'class' ? '' : range(p.start, p.end, tz) }));
    });
  // Study the student placed themselves for other work: it stays put, like a class.
  const pinned = result.background.filter((b) => b.kind === 'pinned').map((b) => make(b.id, b, 'Your block', b.title, 'own'));
  return [...busy, ...pinned, ...study, ...exams];
}

/** The deadlines of one day, grouped by their minute. */
function dueTimes(outcomes: TaskOutcome[], tz: string): [number, RescueTask[]][] {
  const out = new Map<number, RescueTask[]>();
  for (const o of outcomes) {
    const minute = placed(o.task.due, tz).from;
    out.set(minute, [...(out.get(minute) ?? []), o.task]);
  }
  return [...out];
}

/** What is due, by day, beside the calendar: the hours planned before each deadline. */
function DueList({ outcomes, tz }: { outcomes: TaskOutcome[]; tz: string }) {
  const open = outcomes.filter((o) => o.task.needH > 0 || o.task.exam);
  const byDay = [...new Set(open.map((o) => toLocalDate(o.task.due, tz)))].sort();
  return (
    <aside aria-label="Due" className="rounded-panel border border-line bg-paper-raised p-3 @4xl:sticky @4xl:top-4 @4xl:max-h-[calc(100dvh-6rem)] @4xl:overflow-y-auto" data-lenis-prevent>
      <h3 className="px-1 text-sm font-extrabold text-ink">Due</h3>
      <p className="mb-2 px-1 text-[11px] text-ink-muted">Hours planned by {DUE_BUFFER_MIN} min before.</p>
      {byDay.length === 0 ? <p className="px-1 text-sm text-ink-muted">Nothing due in these days.</p> : null}
      <div className="space-y-3">
        {byDay.map((date) => (
          <section key={date} aria-label={at(`${date}T12:00:00`, tz, 'cccc, LLL d')}>
            <p className="px-1 text-xs font-bold tracking-wide text-ink-muted uppercase">{at(`${date}T12:00:00`, tz, 'ccc LLL d')}</p>
            <ul className="mt-1 space-y-1.5">
              {open
                .filter((o) => toLocalDate(o.task.due, tz) === date)
                .map((o) => {
                  const { look, word } = taskLook(o.task);
                  // The hours planned before it's due (ending DUE_BUFFER_MIN early), out of the hours it needs.
                  const need = o.task.needH;
                  const share = need > 0 ? Math.min(1, o.plannedH / need) : 1;
                  const all = need > 0 && o.shortH === 0;
                  const name = o.task.kind === 'study' ? o.task.code : o.task.title;
                  const more = o.task.kind === 'study' ? o.task.title : word;
                  const state = need <= 0 ? 'Nothing left to plan' : all && o.finish ? `Done by ${at(o.finish, tz, 'ccc')} ${clock(o.finish, tz)}` : `${formatHours(o.shortH)} still needs time`;
                  return (
                    <li key={o.task.id}>
                      <button
                        type="button"
                        data-spot={taskSpot(o.task)}
                        onClick={() => void spotlight([taskSpot(o.task)], { byHand: true })}
                        title={`${o.task.exam ? 'Exam' : word}: ${more}. ${state}.`}
                        className={`w-full rounded-[12px] border border-l-4 border-line bg-paper-raised px-2.5 py-2 text-left hover:bg-paper-sunk focus-visible:outline-2 focus-visible:outline-brand-700 ${EDGE[look]}`}
                      >
                        <span className="flex items-baseline justify-between gap-2">
                          <span className="truncate text-sm font-extrabold text-ink">{name}</span>
                          <span className="nums shrink-0 text-[11px] font-semibold text-ink-muted">{clock(o.task.due, tz)}</span>
                        </span>
                        <span className="block truncate text-xs text-ink-soft">{o.task.exam ? `Exam: ${more}` : more}</span>
                        {need > 0 ? (
                          <span className="mt-1.5 flex items-center gap-2">
                            <span aria-hidden="true" className="block h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-paper-sunk">
                              <span className={`block h-full rounded-full ${all ? 'bg-ok' : 'bg-load-study'}`} style={{ width: `${share * 100}%` }} />
                            </span>
                            <span className="nums shrink-0 text-[11px] font-bold text-ink-soft">{formatHours(o.plannedH)} of {formatHours(need)}</span>
                            {all ? <Icon name="check-circle" size={12} className="shrink-0 text-ok" /> : null}
                          </span>
                        ) : null}
                        <span className="sr-only">{state}</span>
                      </button>
                    </li>
                  );
                })}
            </ul>
          </section>
        ))}
      </div>
    </aside>
  );
}

/** A study block being dragged: what it is, and where it would land. */
interface Drag {
  key: string;
  task: RescueTask;
  /** The session as planned. */
  start: ISODateTime;
  end: ISODateTime;
  mode: 'move' | 'resize';
  x: number;
  y: number;
  /** Where it would land. */
  date: ISODate;
  from: number;
  minutes: number;
  moved: boolean;
}

export interface RescueCalendarProps {
  result: Rescue;
  now: ISODateTime;
  tz: string;
  /** The days being planned (the "Next N days" choice). */
  horizon: number;
  /** The student's waking day, in hours ("7" to "23"): always shown, so the evening is never cut off. */
  dayHours: { from: number; to: number };
  onAddAt: (date: ISODate, time: string) => void;
  onOpenActivity: (id: string) => void;
  onUseClass: (id: string) => void;
  /** A study block dragged to a new time or length. */
  onMoveStudy?: (from: { taskId: string; start: ISODateTime }, to: { start: ISODateTime; end: ISODateTime }) => void;
  moves?: Move[];
  replay?: number;
}

/**
 * The next days side by side, made for finding time: free time is marked, what's fixed is quiet,
 * the work being planned is in colour, and time already gone or after a deadline can't be used.
 * Study can be dragged to another time, or made longer or shorter by its bottom edge.
 */
export function RescueCalendar({ result, now, tz, horizon, dayHours, onAddAt, onOpenActivity, onUseClass, onMoveStudy, moves, replay = 0 }: RescueCalendarProps) {
  const { plan } = result;
  const today = toLocalDate(now, tz);
  const nowMs = Date.parse(now);
  const lastDay = [addDays(today, Math.max(1, horizon) - 1), ...plan.outcomes.map((o) => toLocalDate(o.task.due, tz))].sort().at(-1)!;
  const all: ISODate[] = [];
  for (let d = today; d <= lastDay; d = addDays(d, 1)) all.push(d);
  // A week at a time, so the days fill the width instead of scrolling sideways.
  const pages = Math.ceil(all.length / PAGE_DAYS);
  const [page, setPage] = useState(0);
  const shown = Math.min(page, pages - 1);
  const days = all.slice(shown * PAGE_DAYS, (shown + 1) * PAGE_DAYS);
  const [drag, setDrag] = useState<Drag | null>(null);
  /** The work being looked at (hovered or dragged): the time after its deadline is shaded. */
  const [focus, setFocus] = useState<RescueTask | null>(null);
  const columnsRef = useRef<HTMLDivElement>(null);
  /** The day whose grey time is named (tapped, for screens with no pointer to hover with). */
  const [named, setNamed] = useState<ISODate | null>(null);
  /** Why the last drop didn't stick, said for a few seconds. */
  const [refused, setRefused] = useState<string | null>(null);
  useEffect(() => {
    if (!refused) return;
    const id = setTimeout(() => setRefused(null), 6000);
    return () => clearTimeout(id);
  }, [refused]);

  // The move player: each moved block starts where it was, waits, glides slowly to its new place and
  // rests there, a few times over, one after another. It plays when the moves first show and on
  // "Show the moves again".
  const moveKey = (moves ?? []).map((m) => `${m.taskId}:${m.to.map((p) => p.start).join()}`).join('|');
  useEffect(() => {
    const root = columnsRef.current;
    if (!root || !moveKey || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const running: Animation[] = [];
    const frame = requestAnimationFrame(() => {
      const columnOf = (date: string) => root.querySelector<HTMLElement>(`[data-date="${date}"]`);
      root.querySelectorAll<HTMLElement>('[data-move]').forEach((el) => {
        const order = Number(el.dataset.move) || 0;
        const fromDate = el.dataset.fromDate ?? '';
        const fromMin = Number(el.dataset.fromMin);
        const own = el.parentElement;
        const there = fromDate ? columnOf(fromDate) : null;
        const timing = { duration: 3200, iterations: 3, delay: order * 450, easing: 'linear', fill: 'both' as const };
        if (!own || !there || !Number.isFinite(fromMin)) {
          // From another page of days: it fades in where it lands.
          running.push(el.animate([{ opacity: 0, transform: 'scale(0.92)' }, { opacity: 0, offset: 0.2 }, { opacity: 1, transform: 'none', offset: 0.6 }, { opacity: 1, transform: 'none' }], timing));
          return;
        }
        const dx = there.getBoundingClientRect().left - own.getBoundingClientRect().left;
        const dy = ((fromMin - first * 60) / 60) * HOUR_PX + 1 - el.offsetTop;
        const at = `translate(${dx}px, ${dy}px)`;
        running.push(
          el.animate(
            [
              { transform: at, zIndex: 60, offset: 0 },
              { transform: at, zIndex: 60, offset: 0.2, easing: 'cubic-bezier(0.45, 0, 0.2, 1)' },
              { transform: 'none', zIndex: 60, offset: 0.7 },
              { transform: 'none', zIndex: 60, offset: 1 },
            ],
            timing,
          ),
        );
      });
    });
    return () => {
      cancelAnimationFrame(frame);
      running.forEach((a) => a.cancel());
    };
  }, [moveKey, replay, shown]); // eslint-disable-line react-hooks/exhaustive-deps

  const blocks = blocksFor(result, tz, onOpenActivity, onUseClass, moves).filter((b) => days.includes(b.date));
  // Where moved study was: drawn as an empty outline saying where it went.
  const left = (moves ?? [])
    .flatMap((m) =>
      m.from.map((p, n) => {
        const to = m.to.length ? m.to[Math.min(n, m.to.length - 1)] : undefined;
        return { key: `was:${m.taskId}:${p.start}`, ...placed(p.start, tz), start: p.start, end: p.end, title: m.title, to, lessH: m.lessH };
      }),
    )
    .filter((g) => days.includes(g.date));
  // Protected time (family time, days kept free of study) is drawn behind everything, as on the calendar.
  const kept = result.background.filter((b) => b.kind === 'protected').map((b) => ({ ...b, ...placed(b.start, tz) })).filter((b) => days.includes(b.date));
  const freed = (result.timeOff ?? []).map((p, i) => ({ id: `off:${i}`, title: 'Kept free of study', start: p.start, end: p.end, ...placed(p.start, tz) })).filter((b) => days.includes(b.date));
  const behind = [...kept, ...freed];
  // Meals, travel, chores…: named in the grey, so no gap is left unexplained.
  const daily = (result.life ?? []).map((l) => ({ ...l, ...placed(l.start, tz) })).filter((l) => days.includes(l.date));
  // Only stretches long enough to sit down and work in.
  const free = (result.free ?? []).filter((p) => hoursBetween(p.start, p.end) * 60 >= SHORTEST_MIN).map((p) => ({ ...p, ...placed(p.start, tz) })).filter((f) => days.includes(f.date));

  // The whole waking day, and anything planned outside it.
  const spans = [...blocks, ...left, ...free];
  const first = Math.min(dayHours.from, ...spans.map((b) => Math.floor(b.from / 60)));
  // Deadlines too: an 11:59 pm hand-in keeps the day open to midnight.
  const dues = plan.outcomes.filter((o) => days.includes(placed(o.task.due, tz).date)).map((o) => Math.ceil((placed(o.task.due, tz).from + 1) / 60));
  const finish = Math.min(28, Math.max(dayHours.to, ...dues, ...spans.map((b) => Math.ceil((b.from + hoursBetween(b.start, b.end) * 60) / 60))));
  const hours = Array.from({ length: Math.max(1, finish - first) }, (_, i) => first + i);
  const height = hours.length * HOUR_PX;
  const top = (minutes: number) => Math.max(0, ((minutes - first * 60) / 60) * HOUR_PX);
  const tall = (start: ISODateTime, end: ISODateTime) => hoursBetween(start, end) * HOUR_PX;
  // Phones scroll sideways through the days; wider screens fit them all.
  const columns = { '--days': days.length } as CSSProperties;
  const grid = 'grid grid-cols-[3.25rem_repeat(var(--days),minmax(7.5rem,1fr))] lg:grid-cols-[3.25rem_repeat(var(--days),minmax(0,1fr))]';
  const hourName = (h: number) => `${h % 12 || 12} ${h % 24 < 12 ? 'am' : 'pm'}`;
  /** Minutes into a day column that are already over (all of an earlier day, part of today). */
  const pastUntil = (date: ISODate) => (date < today ? finish * 60 : date === today ? Math.max(first * 60, placed(now, tz).date === date ? placed(now, tz).from : 0) : 0);

  // Where study may go: free time, or other study (which then moves).
  const open = [...(result.free ?? []), ...plan.sessions].map((p) => ({ startMs: Date.parse(p.start), endMs: Date.parse(p.end) }));
  function problem(task: RescueTask, startMs: number, endMs: number): string | null {
    if (startMs < nowMs) return 'That time is over';
    if (endMs > studyBy(task)) return `${task.code} is due ${at(task.due, tz, 'ccc')} ${clock(task.due, tz)}: study ends ${DUE_BUFFER_MIN} min before`;
    for (let ms = startMs; ms < endMs; ms += STEP_MIN * MIN_MS) {
      if (!open.some((o) => o.startMs <= ms && ms + STEP_MIN * MIN_MS <= o.endMs)) return 'Something else is planned then';
    }
    return null;
  }

  function addAt(date: ISODate, e: MouseEvent<HTMLButtonElement>) {
    const y = e.clientY ? e.clientY - e.currentTarget.getBoundingClientRect().top : top(17 * 60);
    const hour = Math.min(22, first + Math.floor(y / HOUR_PX));
    onAddAt(date, `${String(hour).padStart(2, '0')}:00`);
  }

  function startDrag(b: Block, mode: Drag['mode'], e: ReactPointerEvent<HTMLElement>) {
    if (!onMoveStudy || !b.task || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setFocus(b.task);
    setDrag({ key: b.key, task: b.task, start: b.start, end: b.end, mode, x: e.clientX, y: e.clientY, date: b.date, from: b.from, minutes: Math.round(hoursBetween(b.start, b.end) * 60), moved: false });
  }
  function moveDrag(e: ReactPointerEvent<HTMLElement>) {
    if (!drag) return;
    const steps = Math.round(((e.clientY - drag.y) / HOUR_PX) * (60 / STEP_MIN)) * STEP_MIN;
    const origin = placed(drag.start, tz);
    const length = Math.round(hoursBetween(drag.start, drag.end) * 60);
    if (drag.mode === 'resize') {
      setDrag({ ...drag, minutes: Math.max(SHORTEST_MIN, length + steps), moved: drag.moved || Math.abs(e.clientY - drag.y) > 4 });
      return;
    }
    // The day under the pointer, from the columns as drawn.
    const cols = [...(columnsRef.current?.querySelectorAll<HTMLElement>('[data-date]') ?? [])];
    const over = cols.find((c) => {
      const r = c.getBoundingClientRect();
      return e.clientX >= r.left && e.clientX < r.right;
    });
    const date = (over?.dataset.date as ISODate | undefined) ?? drag.date;
    const from = Math.max(first * 60, Math.min(finish * 60 - length, origin.from + steps));
    setDrag({ ...drag, date, from, moved: drag.moved || Math.abs(e.clientY - drag.y) > 4 || Math.abs(e.clientX - drag.x) > 4 });
  }
  function endDrag() {
    if (!drag) return;
    setDrag(null);
    setFocus(null);
    if (!drag.moved) return;
    const start = momentAt(drag.date, drag.from, tz);
    const end = new Date(Date.parse(start) + drag.minutes * MIN_MS).toISOString();
    const why = problem(drag.task, Date.parse(start), Date.parse(end));
    if (why) {
      setRefused(`Not moved. ${why}.`);
      return;
    }
    if (start === drag.start && Date.parse(end) === Date.parse(drag.end)) return;
    onMoveStudy?.({ taskId: drag.task.id, start: drag.start }, { start, end });
  }
  const landing = drag?.moved ? (() => {
    const start = momentAt(drag.date, drag.from, tz);
    const end = new Date(Date.parse(start) + drag.minutes * MIN_MS).toISOString();
    return { start, end, why: problem(drag.task, Date.parse(start), Date.parse(end)) };
  })() : null;
  const looking = drag?.task ?? focus;

  return (
    <div className="@container">
      <div className="grid items-start gap-3 @4xl:grid-cols-[minmax(0,1fr)_16rem]">
        <div className="min-w-0 space-y-2">
          {pages > 1 ? (
            <div className="flex items-center justify-end gap-2">
              <p className="nums text-sm font-bold text-ink">{at(`${days[0]}T12:00:00`, tz, 'LLL d')} – {at(`${days.at(-1)}T12:00:00`, tz, 'LLL d')}</p>
              <button type="button" aria-label="Earlier days" disabled={shown === 0} onClick={() => setPage(shown - 1)} className="grid size-10 place-items-center rounded-full border border-line bg-paper-raised text-ink disabled:opacity-40"><Icon name="chevron-right" size={16} className="rotate-180" /></button>
              <button type="button" aria-label="Later days" disabled={shown === pages - 1} onClick={() => setPage(shown + 1)} className="grid size-10 place-items-center rounded-full border border-line bg-paper-raised text-ink disabled:opacity-40"><Icon name="chevron-right" size={16} /></button>
            </div>
          ) : null}
          {refused ? <p role="alert" className="rounded-card border border-over-line bg-over-bg px-3 py-2 text-sm font-semibold text-ink">{refused}</p> : null}
          <div className="overflow-x-auto rounded-panel border border-line bg-paper-raised lg:overflow-x-visible">
            <div className="min-w-fit lg:min-w-0">
              <div className={`${grid} rounded-t-[23px] border-b border-line bg-paper-raised`} style={columns}>
                <span />
                {days.map((date) => {
                  const freeH = free.filter((f) => f.date === date).reduce((sum, f) => sum + hoursBetween(f.start, f.end), 0);
                  return (
                    <button
                    key={date}
                    type="button"
                    aria-pressed={named === date}
                    title="Name the grey time on this day"
                    onClick={() => setNamed((d) => (d === date ? null : date))}
                    className={`border-l border-line px-2 py-2 text-left last:rounded-tr-[23px] hover:bg-paper-sunk focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-700 ${named === date ? 'bg-paper-sunk' : ''}`}
                  >
                      <span className="flex items-baseline gap-1.5">
                        <span className={`nums font-display text-xl leading-none font-extrabold ${date === today ? 'text-brand-700' : 'text-ink'}`}>{at(`${date}T12:00:00`, tz, 'd')}</span>
                        <span className={`text-xs font-bold ${date === today ? 'text-brand-700' : 'text-ink-muted'}`}>{date === today ? 'Today' : at(`${date}T12:00:00`, tz, 'ccc')}</span>
                      </span>
                      <span className="nums mt-0.5 block h-4 text-[11px] font-bold text-ok">{freeH >= 0.25 ? `${formatHours(Math.round(freeH * 4) / 4)} free` : <span className="sr-only">No free time</span>}</span>
                    </button>
                  );
                })}
              </div>

              {/* Its layers stay its own: without `isolate` the past hours sat over the phone's tab bar and took its taps. */}
              <div ref={columnsRef} className={`isolate ${grid} pt-2`} style={columns} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={() => { setDrag(null); setFocus(null); }}>
                <div className="sticky left-0 z-30 rounded-bl-[23px] bg-paper-raised" style={{ height }}>
                  {hours.map((h) => (
                    <p key={h} className="nums -mt-1.5 pr-2 text-right text-[11px] font-semibold text-ink-muted" style={{ height: HOUR_PX }}>{hourName(h)}</p>
                  ))}
                </div>
                {days.map((date) => {
                  const past = pastUntil(date);
                  const mine = blocks.filter((b) => b.date === date);
                  const places = lanes(mine.map((x) => ({ startMs: Date.parse(x.start), endMs: Date.parse(x.end) })));
                  // After the deadline of the work being looked at: shaded, since its study can't go there.
                  const dueAt = looking ? placed(new Date(studyBy(looking)).toISOString(), tz) : null;
                  const lateFrom = dueAt ? (date > dueAt.date ? first * 60 : date === dueAt.date ? dueAt.from : null) : null;
                  return (
                    <div key={date} data-date={date} data-named={named === date} className="group/day relative border-l border-line bg-paper-sunk last:rounded-br-[23px]" style={{ height, backgroundImage: `repeating-linear-gradient(to bottom, var(--color-line) 0 1px, transparent 1px ${HOUR_PX}px)` }}>
                      <button type="button" aria-label={`Add something on ${at(`${date}T12:00:00`, tz, 'cccc, LLL d')}`} onClick={(e) => addAt(date, e)} className="absolute inset-0 size-full cursor-copy hover:bg-ink/[0.03] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-700" />
                      {daily
                        .filter((l) => l.date === date)
                        .map((l) => {
                          const y = top(l.from);
                          const h = Math.min(height - y, tall(l.start, l.end));
                          return (
                            <div key={`life:${l.start}`} aria-label={`${l.label} ${range(l.start, l.end, tz)}`} className="pointer-events-none absolute inset-x-0.5 z-[1] overflow-hidden rounded-[4px] bg-paper-sunk" style={{ top: y, height: h }}>
                              {h >= 14 ? <span className="block truncate px-1 text-[10px] leading-[13px] font-medium text-ink-muted opacity-0 transition-opacity group-hover/day:opacity-100 group-data-[named=true]/day:opacity-100">{l.label}</span> : null}
                            </div>
                          );
                        })}
                      {/* Free time: the thing this calendar is for finding. */}
                      {free
                        .filter((f) => f.date === date)
                        .map((f) => {
                          const y = top(f.from);
                          const h = Math.min(height - y, tall(f.start, f.end));
                          return (
                            <div key={`free:${f.start}`} aria-label={`Free ${range(f.start, f.end, tz)}`} className="pointer-events-none absolute inset-x-0.5 z-[2] rounded-[6px] border-[1.5px] border-dashed border-ok bg-paper-raised" style={{ top: y, height: h }}>
                              {h >= 22 ? <span className="nums m-1 inline-block rounded-[4px] px-1 text-[10px] font-bold text-ok">Free · {formatHours(hoursBetween(f.start, f.end))}</span> : null}
                            </div>
                          );
                        })}
                      {behind
                        .filter((b) => b.date === date)
                        .map((b) => {
                          const y = top(b.from);
                          const h = Math.min(height - y, Math.max(16, tall(b.start, b.end)));
                          return (
                            <div key={b.id} aria-hidden="true" className="pointer-events-none absolute inset-x-0 z-[1]" style={{ top: y, height: h, backgroundImage: PROTECTED_HATCH }}>
                              <span className="m-1 inline-block max-w-[calc(100%-0.5rem)] truncate rounded-[4px] bg-paper-raised/90 px-1 text-[10px] font-semibold text-ink-muted opacity-0 transition-opacity group-hover/day:opacity-100 group-data-[named=true]/day:opacity-100">{b.title}</span>
                            </div>
                          );
                        })}
                      {/* Time already gone: greyed and out of reach, not free. */}
                      {past > first * 60 ? (
                        <div aria-label="Already past" className="absolute inset-x-0 top-0 z-[35] cursor-not-allowed bg-ink/[0.12] backdrop-grayscale" style={{ height: Math.min(height, top(past)) }}>
                          <span className="m-1 inline-block rounded-[4px] bg-paper-raised/90 px-1 text-[10px] font-semibold text-ink-muted">Past</span>
                        </div>
                      ) : null}
                      {lateFrom !== null && looking ? (
                        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 z-[34] border-t-2 border-ink bg-ink/[0.10]" style={{ top: top(lateFrom) }}>
                          <span className="m-1 inline-block rounded-[4px] bg-ink px-1 text-[10px] font-bold text-white">Too late for {looking.code}</span>
                        </div>
                      ) : null}
                      {result.daysOff.includes(date) ? <p className="pointer-events-none absolute inset-x-1 top-2 z-20 mx-auto w-fit rounded-full bg-brand-700 px-2 py-0.5 text-center text-[11px] font-bold text-white">Free of study</p> : null}
                      {left
                        .filter((g) => g.date === date)
                        .map((g) => {
                          const y = top(g.from);
                          const h = Math.min(height - y, Math.max(22, tall(g.start, g.end) - 3));
                          return (
                            <div key={g.key} className="juggle-was pointer-events-none absolute right-1 z-[25] w-[58%] overflow-hidden rounded-[8px] border-2 border-dashed border-ink/50 bg-paper-raised/90 px-1.5 py-1 text-[11px] leading-tight font-bold text-ink-soft shadow-card" style={{ top: y + 1, height: h }}>
                              <span className="line-clamp-2">{g.title}</span>
                              <span className="mt-0.5 flex items-center gap-1 text-ink"><Icon name="arrow-right" size={11} />{g.to ? `${at(g.to.start, tz, 'ccc')} ${clock(g.to.start, tz)}` : g.lessH >= 0.25 ? `${formatHours(g.lessH)} less in all` : 'Fits in its other sessions'}</span>
                            </div>
                          );
                        })}
                      {mine.map((b, i) => {
                        const spot = places[i];
                        const y = top(b.from);
                        const h = Math.min(height - y, Math.max(22, tall(b.start, b.end) - 3));
                        // A moved block glides in from where it was (the column and the hour), one after another.
                        const from = b.movedFrom ? placed(b.movedFrom.start, tz) : null;
                        const glide = {};
                        const style = { top: y + 1, height: h, left: `calc(${(spot.lane / spot.of) * 100}% + 3px)`, width: `calc(${100 / spot.of}% - 6px)`, ...glide } as CSSProperties;
                        const when = range(b.start, b.end, tz);
                        const label = `${b.word}: ${b.title}, ${when}${b.given ? ', in time you gave up' : ''}${b.done ? ', finished here' : ''}${b.movedFrom ? `, moved here from ${at(b.movedFrom.start, tz, 'cccc')} ${range(b.movedFrom.start, b.movedFrom.end, tz)}` : ''}${b.task && onMoveStudy ? '. Drag to move it, or drag its bottom edge to change its length' : ''}`;
                        const quiet = LOOKS[b.look].quiet;
                        const dragging = drag?.key === b.key;
                        const look = `@container absolute overflow-hidden rounded-[8px] border border-l-4 px-1.5 ${h < 28 ? 'py-0.5' : 'py-1'} text-left ${quiet ? 'z-[8]' : 'z-10 shadow-card'} ${LOOKS[b.look].box} ${b.given ? 'outline-2 -outline-offset-4 outline-dashed outline-current/50' : ''} ${b.order !== undefined ? 'juggle-move' : ''} ${b.task && onMoveStudy ? 'group cursor-grab touch-none select-none active:cursor-grabbing' : ''} ${dragging && drag?.moved ? 'opacity-35' : ''}`;
                        // The name, then one quiet line when there is room. The kind is in the colour, the
                        // icon, and the words read out or shown on hover.
                        const body = (
                          <>
                            <span className={`flex items-center gap-1 text-[12px] leading-[15px] ${quiet ? 'font-semibold' : 'font-extrabold'}`}>
                              {/* A narrow box keeps its room for the name. */}
                            <Icon name={b.done ? 'check' : LOOKS[b.look].icon} size={11} className="hidden shrink-0 opacity-70 @[88px]:block" />
                              <span className="truncate">{b.name}</span>
                            </span>
                            {b.sub && h >= 40 ? <span className={`mt-0.5 block break-words text-[11px] leading-[14px] font-medium opacity-80 ${h >= 72 ? 'line-clamp-2' : 'line-clamp-1'}`}>{b.sub}</span> : null}
                          </>
                        );
                        const key = b.key;
                        // Read by the move player (below): where this block was before.
                        const moveData = b.order !== undefined ? { 'data-move': b.order, 'data-from-date': from?.date ?? '', 'data-from-min': from?.from ?? '' } : {};
                        if (b.task && onMoveStudy) {
                          return (
                            <div
                              key={key}
                              data-spot={b.spot}
                              {...moveData}
                              role="button"
                              tabIndex={0}
                              title={label}
                              aria-label={label}
                              className={look}
                              style={style}
                              onPointerDown={(e) => startDrag(b, 'move', e)}
                              onPointerEnter={() => !drag && setFocus(b.task!)}
                              onPointerLeave={() => !drag && setFocus(null)}
                              onFocus={() => setFocus(b.task!)}
                              onBlur={() => setFocus(null)}
                            >
                              {body}
                              <span aria-hidden="true" onPointerDown={(e) => startDrag(b, 'resize', e)} className="absolute inset-x-0 bottom-0 h-2 cursor-ns-resize after:absolute after:bottom-0.5 after:left-1/2 after:h-1 after:w-6 after:-translate-x-1/2 after:rounded-full after:bg-current after:opacity-0 group-hover:after:opacity-50 group-focus-visible:after:opacity-50" />
                            </div>
                          );
                        }
                        return b.open ? (
                          <button key={key} {...moveData} data-spot={b.spot} type="button" title={label} aria-label={label} onClick={b.open} className={look} style={style}>{body}</button>
                        ) : (
                          <div key={key} {...moveData} data-spot={b.spot} title={label} aria-label={label} role="img" className={`${look} pointer-events-none`} style={style}>{body}</div>
                        );
                      })}
                      {/* Where a dragged block would land, and whether it can. */}
                      {drag && landing && drag.date === date ? (
                        <div
                          aria-live="polite"
                          className={`pointer-events-none absolute inset-x-1 z-40 rounded-[8px] border-2 border-dashed px-1.5 py-1 text-[11px] leading-tight font-bold ${landing.why ? 'border-ink bg-paper-raised/95 text-ink' : 'border-brand-700 bg-brand-50/95 text-brand-800'}`}
                          style={{ top: top(drag.from) + 1, height: Math.max(22, (drag.minutes / 60) * HOUR_PX - 3) }}
                        >
                          <span className="nums block">{range(landing.start, landing.end, tz)}</span>
                          <span className="block">{landing.why ?? `Move ${drag.task.code} here`}</span>
                        </div>
                      ) : null}
                      {/* Deadlines that day: a line at the time, with the half hour before it marked too.
                          Work due at the same time shares one line and one label. */}
                      {dueTimes(plan.outcomes.filter((o) => !o.task.exam && o.task.needH > 0 && placed(o.task.due, tz).date === date), tz).map(([due, tasks]) => (
                        <div key={due} aria-hidden="true" className="pointer-events-none absolute inset-x-0 z-20" style={{ top: top(due - DUE_BUFFER_MIN), height: (DUE_BUFFER_MIN / 60) * HOUR_PX }}>
                          <div className="absolute inset-x-0 top-0 border-t border-dashed border-ink/40" />
                          <div className="absolute inset-x-0 bottom-0 border-t-2 border-ink" />
                          <span className="absolute right-1 bottom-0.5 max-w-[calc(100%-0.5rem)] truncate rounded-full bg-ink px-1.5 text-[10px] leading-4 font-bold whitespace-nowrap text-white">{tasks.length > 1 ? `${tasks.length} due` : `Due ${tasks[0].code}`}</span>
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
        <DueList outcomes={plan.outcomes} tz={tz} />
      </div>
    </div>
  );
}
