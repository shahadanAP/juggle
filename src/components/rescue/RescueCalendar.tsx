import { DateTime } from 'luxon';
import { useState, type CSSProperties, type MouseEvent } from 'react';
import { formatHours, hoursBetween, toLocalDate } from '../../lib/format';
import type { Rescue, RescueTask, TaskOutcome } from '../../logic';
import { DUE_BUFFER_MIN } from '../../logic';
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

/**
 * What a block is, said in a word and an icon as well as a colour, with the calendar's own colours:
 * assignment and project work, exam and quiz prep, applications, classes, work, the student's plans.
 */
type Look = 'assignment' | 'examPrep' | 'apply' | 'class' | 'work' | 'event' | 'own' | 'sitting' | 'clash';
const LOOKS: Record<Look, { box: string; icon: IconName }> = {
  assignment: { box: CATEGORY.study.block, icon: 'star' },
  examPrep: { box: CATEGORY.exam.block, icon: 'flag' },
  apply: { box: CATEGORY.apply.block, icon: 'mail' },
  class: { box: CATEGORY.class.block, icon: 'users' },
  work: { box: CATEGORY.work.block, icon: 'briefcase' },
  event: { box: CATEGORY.event.block, icon: 'calendar' },
  own: { box: CATEGORY.personal.block, icon: 'heart' },
  sitting: { box: 'bg-ink text-white border-ink', icon: 'flag' },
  clash: { box: 'bg-today text-ink border-ink', icon: 'alert' },
};

/** The legend, in the same words the blocks use. */
export const RESCUE_KEY: { look: Look; word: string }[] = [
  { look: 'assignment', word: 'Assignment or project work' },
  { look: 'examPrep', word: 'Exam or quiz prep' },
  { look: 'apply', word: 'Application' },
  { look: 'class', word: 'Class' },
  { look: 'work', word: 'Work' },
  { look: 'event', word: 'Your plans' },
  { look: 'clash', word: 'Waiting for your OK' },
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
  /** The kind, in a word ("Assignment", "Class"), and its name. */
  word: string;
  title: string;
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

function blocksFor(result: Rescue, tz: string, onOpenActivity: (id: string) => void, onUseClass: (id: string) => void, moves: Move[] = []): Block[] {
  const { plan, items, clashes, offers } = result;
  const outcomes = new Map(plan.outcomes.map((o) => [o.task.id, o]));
  const last = new Map(plan.sessions.map((s) => [s.taskId, s.start]));
  const make = (key: string, when: { start: ISODateTime; end: ISODateTime }, word: string, title: string, look: Look, extra: Partial<Block> = {}): Block => ({ key, ...placed(when.start, tz), start: when.start, end: when.end, word, title, look, ...extra });
  // In a preview, each new session of a piece of work is paired with one it lost, in time order.
  let order = 0;
  const study = plan.sessions.map((s, i) => {
    const o = outcomes.get(s.taskId)!;
    const { look, word } = taskLook(o.task);
    const move = moves.find((m) => m.taskId === s.taskId);
    const n = move ? move.to.findIndex((p) => p.start === s.start && p.end === s.end) : -1;
    const moved = move && n >= 0 ? { movedFrom: move.from[Math.min(n, move.from.length - 1)], order: order++ } : {};
    return make(`study:${i}`, s, word, o.task.kind === 'study' ? `${o.task.code} ${o.task.title}` : o.task.title, look, { given: s.over.length > 0, spot: taskSpot(o.task), done: o.finish !== null && last.get(s.taskId) === s.start, ...moved });
  });
  const exams = plan.outcomes
    .filter((o) => o.task.exam)
    .map((o) => make(`exam:${o.task.id}`, { start: o.task.due, end: new Date(Date.parse(o.task.due) + EXAM_SITTING_MIN * 60_000).toISOString() }, 'Exam', `${o.task.code} ${o.task.title}`, 'sitting', { spot: taskSpot(o.task) }));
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
      return pieces.map((p, n) => make(`${item.id}:${n}`, p, word, item.title.replace(/ class$/, ''), look, { open, spot }));
    });
  // Study the student placed themselves for other work: it stays put, like a class.
  const pinned = result.background.filter((b) => b.kind === 'pinned').map((b) => make(b.id, b, 'Your block', b.title, 'own'));
  return [...busy, ...pinned, ...study, ...exams];
}

/** What is due, by day, beside the calendar: each one says whether its work fits. */
function DueList({ outcomes, tz }: { outcomes: TaskOutcome[]; tz: string }) {
  const open = outcomes.filter((o) => o.task.needH > 0 || o.task.exam);
  const byDay = [...new Set(open.map((o) => toLocalDate(o.task.due, tz)))].sort();
  return (
    <aside aria-label="Due" className="rounded-panel border border-line bg-paper-raised p-3 lg:sticky lg:top-4 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto" data-lenis-prevent>
      <h3 className="px-1 text-sm font-extrabold text-ink">Due</h3>
      <p className="mb-2 px-1 text-[11px] text-ink-muted">Hours planned before each deadline. Study ends at least {DUE_BUFFER_MIN} minutes before it&rsquo;s due.</p>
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
                  return (
                    <li key={o.task.id}>
                      <button
                        type="button"
                        data-spot={taskSpot(o.task)}
                        onClick={() => void spotlight([taskSpot(o.task)])}
                        title="Show its study on the calendar"
                        className={`w-full rounded-[10px] border border-l-4 px-2.5 py-2 text-left ${LOOKS[look].box} hover:brightness-[0.97] focus-visible:outline-2 focus-visible:outline-brand-700`}
                      >
                        <span className="flex items-center justify-between gap-2 text-[11px] font-bold tracking-wide uppercase opacity-80">
                          <span className="flex items-center gap-1"><Icon name={LOOKS[look].icon} size={12} />{o.task.exam ? 'Exam' : word}</span>
                          <span className="nums">{clock(o.task.due, tz)}</span>
                        </span>
                        <span className="mt-0.5 block text-sm leading-snug font-bold">{o.task.kind === 'study' ? `${o.task.code} ${o.task.title}` : o.task.title}</span>
                        {need > 0 ? (
                          <>
                            <span className="nums mt-1.5 flex items-baseline justify-between gap-2 text-xs font-bold">
                              <span>{formatHours(o.plannedH)} of {formatHours(need)} planned</span>
                              {all ? <Icon name="check-circle" size={12} className="shrink-0 text-ok" /> : null}
                            </span>
                            <span aria-hidden="true" className="mt-1 block h-1.5 overflow-hidden rounded-full bg-paper-raised/80">
                              <span className={`block h-full rounded-full ${all ? 'bg-ok' : 'bg-current opacity-70'}`} style={{ width: `${share * 100}%` }} />
                            </span>
                            <span className="nums mt-1 block text-[11px] font-semibold opacity-80">
                              {all && o.finish ? `Done by ${at(o.finish, tz, 'ccc')} ${clock(o.finish, tz)}` : `${formatHours(o.shortH)} has no time before it’s due`}
                            </span>
                          </>
                        ) : (
                          <span className="mt-1 block text-[11px] font-semibold opacity-80">Nothing left to plan</span>
                        )}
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

/**
 * The next days side by side, with what is due listed beside them. Each block says what it is in a
 * word and an icon as well as its colour; study sits around classes, work and the student's plans.
 */
export function RescueCalendar({ result, now, tz, onAddAt, onOpenActivity, onUseClass, moves, replay = 0 }: { result: Rescue; now: ISODateTime; tz: string; onAddAt: (date: ISODate, time: string) => void; onOpenActivity: (id: string) => void; onUseClass: (id: string) => void; moves?: Move[]; replay?: number }) {
  const { plan } = result;
  const today = toLocalDate(now, tz);
  const lastDay = [today, ...plan.outcomes.map((o) => toLocalDate(o.task.due, tz))].sort().at(-1)!;
  const all: ISODate[] = [];
  for (let d = today; d <= lastDay; d = addDays(d, 1)) all.push(d);
  // A week at a time, so the days fill the width instead of scrolling sideways.
  const pages = Math.ceil(all.length / PAGE_DAYS);
  const [page, setPage] = useState(0);
  const shown = Math.min(page, pages - 1);
  const days = all.slice(shown * PAGE_DAYS, (shown + 1) * PAGE_DAYS);
  const blocks = blocksFor(result, tz, onOpenActivity, onUseClass, moves).filter((b) => days.includes(b.date));
  // Where moved study was: drawn as an empty outline saying where it went.
  const left = (moves ?? []).flatMap((m) =>
    m.from.map((p, n) => {
      const to = m.to[Math.min(n, m.to.length - 1)];
      return { key: `was:${m.taskId}:${p.start}`, ...placed(p.start, tz), start: p.start, end: p.end, title: m.title, to, lessH: m.lessH };
    }),
  ).filter((g) => days.includes(g.date));
  // Protected time (family time, days kept free of study) is drawn behind everything, as on the calendar.
  const kept = result.background.filter((b) => b.kind === 'protected').map((b) => ({ ...b, ...placed(b.start, tz) })).filter((b) => days.includes(b.date));
  const freed = (result.timeOff ?? []).map((p, i) => ({ id: `off:${i}`, title: 'Kept free of study', start: p.start, end: p.end, ...placed(p.start, tz) })).filter((b) => days.includes(b.date));
  const behind = [...kept, ...freed];
  // Only the hours something happens in, so there is no empty space to scan past.
  const starts = [...blocks, ...behind, ...left].map((b) => Math.floor(b.from / 60));
  const ends = [...blocks, ...behind, ...left].map((b) => Math.ceil((b.from + hoursBetween(b.start, b.end) * 60) / 60));
  const first = starts.length ? Math.min(...starts) : 9;
  const finish = Math.min(28, ends.length ? Math.max(...ends) : 21);
  const hours = Array.from({ length: Math.max(1, finish - first) }, (_, i) => first + i);
  const height = hours.length * HOUR_PX;
  const top = (minutes: number) => Math.max(0, ((minutes - first * 60) / 60) * HOUR_PX);
  // Phones scroll sideways through the days; wider screens fit them all.
  const columns = { '--days': days.length } as CSSProperties;
  const grid = 'grid grid-cols-[3.25rem_repeat(var(--days),minmax(7.5rem,1fr))] lg:grid-cols-[3.25rem_repeat(var(--days),minmax(0,1fr))]';
  const hourName = (h: number) => `${h % 12 || 12} ${h % 24 < 12 ? 'am' : 'pm'}`;

  function addAt(date: ISODate, e: MouseEvent<HTMLButtonElement>) {
    const y = e.clientY ? e.clientY - e.currentTarget.getBoundingClientRect().top : top(17 * 60);
    const hour = Math.min(22, first + Math.floor(y / HOUR_PX));
    onAddAt(date, `${String(hour).padStart(2, '0')}:00`);
  }

  return (
    <div className="grid items-start gap-3 lg:grid-cols-[15rem_minmax(0,1fr)]">
      <DueList outcomes={plan.outcomes} tz={tz} />
      <div className="min-w-0 space-y-2">
      {pages > 1 ? (
        <div className="flex items-center justify-end gap-2">
          <p className="nums text-sm font-bold text-ink">{at(`${days[0]}T12:00:00`, tz, 'LLL d')} – {at(`${days.at(-1)}T12:00:00`, tz, 'LLL d')}</p>
          <button type="button" aria-label="Earlier days" disabled={shown === 0} onClick={() => setPage(shown - 1)} className="grid size-10 place-items-center rounded-full border border-line bg-paper-raised text-ink disabled:opacity-40"><Icon name="chevron-right" size={16} className="rotate-180" /></button>
          <button type="button" aria-label="Later days" disabled={shown === pages - 1} onClick={() => setPage(shown + 1)} className="grid size-10 place-items-center rounded-full border border-line bg-paper-raised text-ink disabled:opacity-40"><Icon name="chevron-right" size={16} /></button>
        </div>
      ) : null}
      <div className="overflow-x-auto rounded-panel border border-line bg-paper-raised lg:overflow-x-visible">
        <div className="min-w-fit lg:min-w-0">
          <div className={`${grid} border-b border-line bg-paper-raised`} style={columns}>
            <span />
            {days.map((date) => (
              <p key={date} className="flex items-baseline gap-1.5 border-l border-line px-2 py-2">
                <span className={`nums font-display text-xl leading-none font-extrabold ${date === today ? 'text-brand-700' : 'text-ink'}`}>{at(`${date}T12:00:00`, tz, 'd')}</span>
                <span className={`text-xs font-bold ${date === today ? 'text-brand-700' : 'text-ink-muted'}`}>{date === today ? 'Today' : at(`${date}T12:00:00`, tz, 'ccc')}</span>
              </p>
            ))}
          </div>

          <div className={`${grid} pt-2`} style={columns}>
            <div className="sticky left-0 z-30 bg-paper-raised" style={{ height }}>
              {hours.map((h) => (
                <p key={h} className="nums -mt-1.5 pr-2 text-right text-[11px] font-semibold text-ink-muted" style={{ height: HOUR_PX }}>{hourName(h)}</p>
              ))}
            </div>
            {days.map((date) => (
              <div key={date} data-date={date} className="relative border-l border-line" style={{ height, backgroundImage: `repeating-linear-gradient(to bottom, var(--color-line) 0 1px, transparent 1px ${HOUR_PX}px)` }}>
                <button type="button" aria-label={`Add something on ${at(`${date}T12:00:00`, tz, 'cccc, LLL d')}`} onClick={(e) => addAt(date, e)} className="absolute inset-0 size-full cursor-copy hover:bg-paper-sunk/40 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-700" />
                {behind
                  .filter((b) => b.date === date)
                  .map((b) => {
                    const y = top(b.from);
                    const h = Math.min(height - y, Math.max(16, hoursBetween(b.start, b.end) * HOUR_PX));
                    return (
                      <div key={b.id} aria-hidden="true" className="pointer-events-none absolute inset-x-0 z-[1]" style={{ top: y, height: h, backgroundImage: PROTECTED_HATCH }}>
                        <span className="m-1 inline-block max-w-[calc(100%-0.5rem)] truncate rounded-[4px] bg-paper-raised/90 px-1 text-[10px] font-semibold text-ink-muted">{b.title}</span>
                      </div>
                    );
                  })}
                {result.daysOff.includes(date) ? <p className="pointer-events-none absolute inset-x-1 top-2 z-20 mx-auto w-fit rounded-full bg-brand-700 px-2 py-0.5 text-center text-[11px] font-bold text-white">Free of study</p> : blocks.every((b) => b.date !== date) && !behind.some((b) => b.date === date) ? <p className="pointer-events-none absolute inset-x-1 top-2 text-center text-[11px] font-semibold text-ink-muted">Nothing planned</p> : null}
                {left
                  .filter((g) => g.date === date)
                  .map((g) => {
                    const y = top(g.from);
                    const h = Math.min(height - y, Math.max(22, hoursBetween(g.start, g.end) * HOUR_PX - 3));
                    return (
                      <div key={g.key} className="juggle-was pointer-events-none absolute right-1 z-[25] w-[58%] overflow-hidden rounded-[8px] border-2 border-dashed border-ink/50 bg-paper-raised/90 shadow-card px-1.5 py-1 text-[11px] leading-tight font-bold text-ink-soft" style={{ top: y + 1, height: h }}>
                        <span className="line-clamp-2">{g.title}</span>
                        <span className="mt-0.5 flex items-center gap-1 text-ink"><Icon name="arrow-right" size={11} />{g.to ? `${at(g.to.start, tz, 'ccc')} ${clock(g.to.start, tz)}` : g.lessH >= 0.25 ? `${formatHours(g.lessH)} less in all` : 'Fits in its other sessions'}</span>
                      </div>
                    );
                  })}
                {blocks
                  .filter((b) => b.date === date)
                  .map((b, i, mine) => {
                    const spot = lanes(mine.map((x) => ({ startMs: Date.parse(x.start), endMs: Date.parse(x.end) })))[i];
                    const y = top(b.from);
                    const h = Math.min(height - y, Math.max(22, hoursBetween(b.start, b.end) * HOUR_PX - 3));
                    // A moved block glides in from where it was (the column and the hour), one after another.
                    const from = b.movedFrom ? placed(b.movedFrom.start, tz) : null;
                    const glide = from
                      ? { '--dx': days.includes(from.date) ? days.indexOf(from.date) - days.indexOf(b.date) : 0, '--dy': `${days.includes(from.date) ? ((from.from - b.from) / 60) * HOUR_PX : -24}px`, '--delay': `${(b.order ?? 0) * 180}ms` }
                      : {};
                    const style = { top: y + 1, height: h, left: `calc(${(spot.lane / spot.of) * 100}% + 3px)`, width: `calc(${100 / spot.of}% - 6px)`, ...glide } as CSSProperties;
                    const when = range(b.start, b.end, tz);
                    const label = `${b.word}: ${b.title}, ${when}${b.given ? ', in time you gave up' : ''}${b.done ? ', finished here' : ''}${b.movedFrom ? `, moved here from ${at(b.movedFrom.start, tz, 'cccc')} ${range(b.movedFrom.start, b.movedFrom.end, tz)}` : ''}`;
                    const look = `absolute z-10 overflow-hidden rounded-[8px] border border-l-4 px-1.5 py-1 text-left ${LOOKS[b.look].box} ${b.given ? 'outline-2 -outline-offset-4 outline-dashed outline-current/50' : ''} ${b.movedFrom ? 'juggle-move' : ''}`;
                    // What fits depends on the height: a short block says kind and name on one line.
                    const showTime = h >= 86;
                    const titleLines = h >= 86 ? 2 : h >= 70 ? 3 : h >= 52 ? 2 : 1;
                    const body =
                      h < 36 ? (
                        <span className="flex items-center gap-1 text-[11px] leading-tight font-bold">
                          <Icon name={LOOKS[b.look].icon} size={11} className="shrink-0 opacity-80" />
                          <span className="truncate"><span className="uppercase opacity-80">{b.word}</span> · {b.title}</span>
                        </span>
                      ) : (
                        <>
                          <span className="flex items-center gap-1 text-[10px] leading-none font-bold tracking-wide uppercase opacity-80">
                            <Icon name={LOOKS[b.look].icon} size={11} className="shrink-0" />
                            <span className="truncate">{b.done ? '✓ ' : ''}{b.word}</span>
                          </span>
                          <span className={`mt-0.5 block text-[12px] leading-[15px] font-bold break-words ${['line-clamp-1', 'line-clamp-2', 'line-clamp-3'][titleLines - 1]}`}>{b.title}</span>
                          {showTime ? <span className="nums mt-0.5 block truncate text-[11px] font-semibold opacity-75">{when}</span> : null}
                        </>
                      );
                    const key = b.movedFrom ? `${b.key}:${replay}` : b.key;
                    return b.open ? (
                      <button key={key} data-spot={b.spot} type="button" title={label} aria-label={label} onClick={b.open} className={look} style={style}>{body}</button>
                    ) : (
                      <div key={key} data-spot={b.spot} title={label} aria-label={label} role="img" className={`${look} pointer-events-none`} style={style}>{body}</div>
                    );
                  })}
                {/* A hand-in during the day gets a labelled line at its time. */}
                {plan.outcomes
                  .filter((o) => !o.task.exam && o.task.needH > 0 && toLocalDate(o.task.due, tz) === date && minutesOf(o.task.due, tz) < finish * 60 && minutesOf(o.task.due, tz) >= first * 60)
                  .map((o) => (
                    <div key={o.task.id} aria-hidden="true" className="pointer-events-none absolute inset-x-0 z-20 border-t-2 border-ink" style={{ top: top(minutesOf(o.task.due, tz)) }}>
                      <span className="absolute -top-2.5 right-1 rounded-full bg-ink px-1.5 text-[10px] font-bold text-white">Due {o.task.code}</span>
                    </div>
                  ))}
              </div>
            ))}
          </div>
        </div>
      </div>
      </div>
    </div>
  );
}
