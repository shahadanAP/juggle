import { DateTime } from 'luxon';
import type { MouseEvent } from 'react';
import { hoursBetween, toLocalDate } from '../../lib/format';
import type { Rescue } from '../../logic';
import { EXAM_SITTING_MIN } from '../../logic/exams';
import { addDays } from '../../logic/time';
import type { ISODate, ISODateTime } from '../../types';
import { lanes } from './calendarLanes';
import { at, clock, range, suggestedPieces, taskName } from './rescueText';
import { spotKey } from './spotKeys';

const HOUR_PX = 40;

/** Three things carry colour: study (indigo), deadlines (ink) and trouble (yellow). The rest is grey. */
const LOOK = {
  study: 'bg-brand-100 text-brand-900',
  given: 'border-2 border-dashed border-brand-700 bg-brand-100 text-brand-900',
  fixed: 'bg-paper-sunk text-ink-muted',
  added: 'border-2 border-dashed border-ink bg-paper-raised text-ink',
  clash: 'border-2 border-ink bg-today text-ink',
  exam: 'bg-ink text-white',
};

/** Study after midnight belongs to the evening it follows. */
const NIGHT_UNTIL_MIN = 4 * 60;

interface Block {
  key: string;
  date: ISODate;
  /** Minutes after the start of that date; past 1440 is after midnight. */
  from: number;
  start: ISODateTime;
  end: ISODateTime;
  title: string;
  kind: keyof typeof LOOK;
  done?: boolean;
  open?: () => void;
  /** What the chat can point at (spotKeys.ts). */
  spot?: string;
}

/** A task's own key: coursework is a deadline, the rest an application. */
const taskSpot = (task: { kind: string; refId: string }) => spotKey(task.kind === 'application' ? 'app' : 'deadline', task.refId);

const minutesOf = (iso: ISODateTime, tz: string) => {
  const t = DateTime.fromISO(iso, { zone: tz });
  return t.hour * 60 + t.minute;
};

const placed = (start: ISODateTime, tz: string) => {
  const minute = minutesOf(start, tz);
  const date = toLocalDate(start, tz);
  return minute < NIGHT_UNTIL_MIN ? { date: addDays(date, -1), from: minute + 1440 } : { date, from: minute };
};

function blocksFor(result: Rescue, tz: string, onOpenActivity: (id: string) => void, onUseClass: (id: string) => void): Block[] {
  const { plan, items, clashes, offers } = result;
  const outcomes = new Map(plan.outcomes.map((o) => [o.task.id, o]));
  const last = new Map(plan.sessions.map((s) => [s.taskId, s.start]));
  const make = (key: string, when: { start: ISODateTime; end: ISODateTime }, title: string, kind: Block['kind'], extra: Partial<Block> = {}): Block => ({ key, ...placed(when.start, tz), start: when.start, end: when.end, title, kind, ...extra });
  const study = plan.sessions.map((s, i) => {
    const o = outcomes.get(s.taskId)!;
    return make(`study:${i}`, s, taskName(o.task), s.over.length ? 'given' : 'study', { spot: taskSpot(o.task), done: o.finish !== null && last.get(s.taskId) === s.start });
  });
  const exams = plan.outcomes
    .filter((o) => o.task.exam)
    .map((o) => make(`exam:${o.task.id}`, { start: o.task.due, end: new Date(Date.parse(o.task.due) + EXAM_SITTING_MIN * 60_000).toISOString() }, `Exam: ${taskName(o.task)}`, 'exam', { spot: taskSpot(o.task) }));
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
      return pieces.map((p, n) => make(`${item.id}:${n}`, p, asking ? `Confirm: ${item.title}` : item.title, asking ? 'clash' : added ? 'added' : 'fixed', { open, spot: item.id.startsWith('added:') ? spotKey('added', item.id.slice('added:'.length)) : undefined }));
    });
  // Study the student placed themselves for other work: it stays put, like a class.
  const pinned = result.background.filter((b) => b.kind === 'pinned').map((b) => make(b.id, b, b.title, 'fixed'));
  return [...busy, ...pinned, ...study, ...exams];
}

/**
 * The next days side by side. Each day's heading lists what is due, so back-to-back deadlines show at
 * a glance; below, the planned study sits around classes and anything else going on.
 */
export function RescueCalendar({ result, now, tz, onAddAt, onOpenActivity, onUseClass }: { result: Rescue; now: ISODateTime; tz: string; onAddAt: (date: ISODate, time: string) => void; onOpenActivity: (id: string) => void; onUseClass: (id: string) => void }) {
  const { plan } = result;
  const today = toLocalDate(now, tz);
  const last = [today, ...plan.outcomes.map((o) => toLocalDate(o.task.due, tz))].sort().at(-1)!;
  const days: ISODate[] = [];
  for (let d = today; d <= last; d = addDays(d, 1)) days.push(d);
  const blocks = blocksFor(result, tz, onOpenActivity, onUseClass).filter((b) => days.includes(b.date));
  // Protected time (family time, days kept free of study) is drawn behind everything, as on the calendar.
  const kept = result.background.filter((b) => b.kind === 'protected').map((b) => ({ ...b, ...placed(b.start, tz) })).filter((b) => days.includes(b.date));
  // Only the hours something happens in, so there is no empty space to scan past.
  const starts = [...blocks, ...kept].map((b) => Math.floor(b.from / 60));
  const ends = [...blocks, ...kept].map((b) => Math.ceil((b.from + hoursBetween(b.start, b.end) * 60) / 60));
  const first = starts.length ? Math.min(...starts) : 9;
  const finish = Math.min(28, ends.length ? Math.max(...ends) : 21);
  const hours = Array.from({ length: Math.max(1, finish - first) }, (_, i) => first + i);
  const height = hours.length * HOUR_PX;
  const top = (minutes: number) => Math.max(0, ((minutes - first * 60) / 60) * HOUR_PX);
  const columns = { gridTemplateColumns: `3rem repeat(${days.length}, minmax(7.5rem, 1fr))` };
  const hourName = (h: number) => `${h % 12 || 12} ${h % 24 < 12 ? 'am' : 'pm'}`;

  function addAt(date: ISODate, e: MouseEvent<HTMLButtonElement>) {
    const y = e.clientY ? e.clientY - e.currentTarget.getBoundingClientRect().top : top(17 * 60);
    const hour = Math.min(22, first + Math.floor(y / HOUR_PX));
    onAddAt(date, `${String(hour).padStart(2, '0')}:00`);
  }

  return (
    <div className="overflow-x-auto rounded-panel border border-line bg-paper-raised">
      <div className="min-w-fit">
        <div className="grid border-b border-line" style={columns}>
          <p className="sticky left-0 z-30 self-end bg-paper-raised pr-1.5 pb-2 text-right text-[10px] font-semibold text-ink-muted">Due</p>
          {days.map((date) => {
            const due = plan.outcomes.filter((o) => o.task.needH > 0 && toLocalDate(o.task.due, tz) === date);
            return (
              <div key={date} className="flex flex-col gap-1 border-l border-line p-1.5">
                <p className="flex items-baseline gap-1.5">
                  <span className="nums font-display text-xl leading-none font-extrabold text-ink">{at(`${date}T12:00:00`, tz, 'd')}</span>
                  <span className={`text-xs font-bold ${date === today ? 'text-brand-700' : 'text-ink-muted'}`}>{date === today ? 'Today' : at(`${date}T12:00:00`, tz, 'ccc')}</span>
                </p>
                {due.map((o) => (
                  <p key={o.task.id} data-spot={taskSpot(o.task)} title={`${taskName(o.task)}, due ${clock(o.task.due, tz)}`} className={`rounded-[6px] px-1.5 py-1 text-[11px] leading-tight font-bold ${o.shortH > 0 ? 'bg-today text-ink' : 'bg-ink text-white'}`}>
                    <span className="block truncate">{o.task.kind === 'study' ? o.task.code : o.task.title}</span>
                    {o.task.kind === 'study' ? <span className="block truncate font-semibold">{o.task.title}</span> : null}
                    <span className="nums block font-semibold opacity-80">{clock(o.task.due, tz)}{o.shortH > 0 ? ' · short' : ''}</span>
                  </p>
                ))}
              </div>
            );
          })}
        </div>

        <div className="grid" style={columns}>
          <div className="sticky left-0 z-30 bg-paper-raised" style={{ height }}>
            {hours.map((h) => (
              <p key={h} className="nums pr-1.5 text-right text-[10px] font-semibold text-ink-muted" style={{ height: HOUR_PX }}>{hourName(h)}</p>
            ))}
          </div>
          {days.map((date) => (
            <div key={date} data-date={date} className="relative border-l border-line" style={{ height, backgroundImage: `repeating-linear-gradient(to bottom, var(--color-line) 0 1px, transparent 1px ${HOUR_PX}px)` }}>
              <button type="button" aria-label={`Add something on ${at(`${date}T12:00:00`, tz, 'cccc, LLL d')}`} onClick={(e) => addAt(date, e)} className="absolute inset-0 size-full cursor-copy hover:bg-paper-sunk/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-700" />
              {kept
                .filter((b) => b.date === date)
                .map((b) => {
                  const y = top(b.from);
                  const h = Math.min(height - y, Math.max(16, hoursBetween(b.start, b.end) * HOUR_PX));
                  return (
                    <div key={b.id} aria-hidden="true" className="pointer-events-none absolute inset-x-0 z-[1] border-y border-line" style={{ top: y, height: h, backgroundImage: 'repeating-linear-gradient(135deg, var(--color-line) 0 1px, transparent 1px 8px)' }}>
                      <span className="m-1 inline-block max-w-[calc(100%-0.5rem)] truncate rounded-[4px] bg-paper-raised/90 px-1 text-[10px] font-semibold text-ink-muted">{b.title}</span>
                    </div>
                  );
                })}
              {result.daysOff.includes(date) ? <p className="pointer-events-none absolute inset-x-1 top-2 z-20 mx-auto w-fit rounded-full bg-brand-700 px-2 py-0.5 text-center text-[11px] font-bold text-white">Free of study</p> : blocks.every((b) => b.date !== date) && !kept.some((b) => b.date === date) ? <p className="pointer-events-none absolute inset-x-1 top-2 text-center text-[11px] font-semibold text-ink-muted">Nothing planned</p> : null}
              {blocks
                .filter((b) => b.date === date)
                .map((b, i, mine) => {
                  const spot = lanes(mine.map((x) => ({ startMs: Date.parse(x.start), endMs: Date.parse(x.end) })))[i];
                  const y = top(b.from);
                  const h = Math.min(height - y, Math.max(18, hoursBetween(b.start, b.end) * HOUR_PX - 2));
                  const style = { top: y, height: h, left: `calc(${(spot.lane / spot.of) * 100}% + 2px)`, width: `calc(${100 / spot.of}% - 4px)` };
                  const title = `${b.title}, ${range(b.start, b.end, tz)}${b.done ? ', finished here' : ''}`;
                  const look = `absolute z-10 overflow-hidden rounded-[6px] px-1.5 py-0.5 text-left ${LOOK[b.kind]}`;
                  const body = <span className={`${h >= 32 ? 'line-clamp-2' : 'line-clamp-1'} text-[11px] leading-tight font-bold break-words`}>{b.done ? '✓ ' : ''}{b.title}</span>;
                  return b.open ? (
                    <button key={b.key} data-spot={b.spot} type="button" title={title} onClick={b.open} className={look} style={style}>{body}</button>
                  ) : (
                    <div key={b.key} data-spot={b.spot} title={title} className={`${look} pointer-events-none`} style={style}>{body}</div>
                  );
                })}
              {/* A hand-in during the day gets a line; one at the end of the day is clear from the heading. */}
              {plan.outcomes
                .filter((o) => !o.task.exam && o.task.needH > 0 && toLocalDate(o.task.due, tz) === date && minutesOf(o.task.due, tz) < finish * 60)
                .map((o) => (
                  <div key={o.task.id} aria-hidden="true" className="pointer-events-none absolute inset-x-0 z-20 h-0.5 bg-ink" style={{ top: top(minutesOf(o.task.due, tz)) }} />
                ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
