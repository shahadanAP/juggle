import { motion, useReducedMotion } from 'motion/react';
import { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { DateTime } from 'luxon';
import { formatTimeRange } from '../../lib/format';
import type { ISODate, PlannerInput, ScheduleResult } from '../../types';
import { Icon } from '../ui';
import { CATEGORY, DUE_STYLE, categoryOf, itemLook } from './category';
import { monthDays } from './monthModel';
import { useFitHeight } from './useFitHeight';
import type { WeekItem } from './weekModel';

const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
/** A cell's own header (date and hours), and the height of one line inside it. */
const CELL_HEAD = 28;
const ROW = 20;
const startTime = (iso: string, tz: string) => {
  const d = DateTime.fromISO(iso, { zone: tz });
  return d.toFormat(d.minute ? 'h:mm a' : 'h a', { locale: 'en-US' }).toLowerCase();
};

/**
 * The month as a calendar that fits the screen. Each day lists what's due first, then what's
 * planned, each with its start time, as small copies of the week's own cards; protected time is
 * left out (it repeats every week and would crowd out real work). Lines that don't fit fold into
 * "+N more". The date, or "+N more", opens that day; a card opens its details.
 */
export function MonthView({
  input,
  schedule,
  monthStart,
  today,
  tz,
  onOpenDay,
  onAddDay,
}: {
  input: PlannerInput;
  schedule: ScheduleResult | null;
  monthStart: ISODate;
  today: ISODate;
  tz: string;
  onOpenDay: (date: ISODate) => void;
  /** "+" on a day: add an exam, assignment, project, quiz or custom event there. */
  onAddDay?: (date: ISODate) => void;
}) {
  const still = useReducedMotion() ?? false;
  const days = useMemo(() => monthDays(input, schedule, monthStart, tz), [input, schedule, monthStart, tz]);
  const todayCol = (DateTime.fromISO(today, { zone: tz }).weekday + 6) % 7;
  const todayAt = days.findIndex((d) => d.date === today);
  const todayRow = todayAt < 0 ? -1 : Math.floor(todayAt / 7);
  const rows = days.length / 7;
  const body = useRef<HTMLOListElement>(null);
  const height = useFitHeight(body, { gap: 20, min: rows * 92, max: 2000 });
  const rowHeight = Math.floor((height - (rows - 1)) / rows);
  // How many single-line entries a cell has room for under its date.
  const fits = Math.max(1, Math.floor((rowHeight - CELL_HEAD - 6) / ROW));
  const [open, setOpen] = useState<{ item: WeekItem; x: number; y: number } | null>(null);
  // Exams wear the exam pink, other coursework the deadline magenta, applications their own green.
  const kindOf = useMemo(() => new Map<string, string>(input.courses.flatMap((c) => c.deliverables.map((d) => [`d:${d.id}`, d.type] as const))), [input]);
  const dueBlock = (key: string) => {
    const t = kindOf.get(key);
    return t === 'midterm' || t === 'final' ? CATEGORY.exam.block : t ? DUE_STYLE.block : CATEGORY.apply.block;
  };

  return (
    <div className="lg:rounded-[22px] lg:bg-[linear-gradient(150deg,var(--color-wash-1)_0%,var(--color-wash-2)_45%,var(--color-wash-3)_100%)] lg:p-3 lg:shadow-[inset_0_1px_0_var(--color-wash-edge)]">
      <div className="overflow-hidden rounded-[16px] border border-white/70 bg-paper-raised shadow-[0_1px_2px_rgb(15_16_19/0.05),0_18px_40px_-24px_rgb(55_48_163/0.45)]">
        <div aria-hidden="true" className="grid grid-cols-7 border-b border-line bg-paper-raised">
          {DAY_NAMES.map((d, i) => (
            <span
              key={d}
              className={`px-2.5 py-2 text-[11px] font-bold tracking-wide uppercase ${
                todayAt >= 0 && i === todayCol ? 'text-brand-700' : i >= 5 ? 'bg-paper-sunk/50 text-ink-muted/80' : 'text-ink-muted'
              }`}
            >
              {d}
              {todayAt >= 0 && i === todayCol ? <span className="ml-1.5 inline-block size-1.5 -translate-y-px rounded-full bg-brand-600" /> : null}
            </span>
          ))}
        </div>
        <ol ref={body} className="grid grid-cols-7 gap-px bg-line" style={{ gridAutoRows: rowHeight }}>
          {days.map((day, i) => {
            const isToday = day.date === today;
            const weekend = i % 7 >= 5;
            const items = day.items.filter((it) => it.kind !== 'protected');
            // Deadlines first: they are the reason to look at a month at all.
            const lines = [...day.due.map((d) => ({ kind: 'due' as const, d })), ...items.map((it) => ({ kind: 'item' as const, it }))];
            const shown = lines.length > fits ? lines.slice(0, fits - 1) : lines;
            const extra = lines.length - shown.length;
            const date = DateTime.fromISO(day.date, { zone: tz });
            const past = day.date < today;
            const thisWeekRow = Math.floor(i / 7) === todayRow;
            const bg = isToday
              ? 'bg-[linear-gradient(160deg,var(--color-brand-100)_0%,var(--color-brand-50)_70%)]'
              : !day.inMonth
                ? 'bg-[repeating-linear-gradient(135deg,var(--color-cell-out)_0_7px,var(--color-cell-out-line)_7px_8px)]'
                : thisWeekRow
                  ? 'bg-cell-week'
                  : weekend
                    ? 'bg-cell-weekend'
                    : 'bg-paper-raised';
            return (
              <motion.li
                key={day.date}
                initial={still ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: Math.min(i * 0.012, 0.4), ease: 'easeOut' }}
                className={`group relative flex min-w-0 flex-col overflow-hidden px-1.5 pt-1 pb-1.5 transition-colors ${bg} ${day.inMonth && !isToday ? 'hover:bg-brand-50/40' : ''} ${
                  isToday ? 'z-[1] shadow-[inset_0_0_0_2px_var(--color-brand-600),0_12px_28px_-14px_var(--color-brand-700)]' : ''
                }`}
              >
                <div className="flex h-6 shrink-0 items-center justify-between gap-1">
                  <button
                    type="button"
                    onClick={() => onOpenDay(day.date)}
                    aria-label={`Open ${date.toFormat('cccc, LLLL d')}`}
                    className={`nums grid h-6 min-w-6 place-items-center rounded-full px-1 text-[12px] font-bold transition-colors ${
                      isToday
                        ? 'bg-brand-700 px-2 text-white shadow-[0_4px_10px_-4px_var(--color-brand-700)]'
                        : !day.inMonth
                          ? 'font-medium text-ink-muted/40 hover:bg-paper-sunk'
                          : past
                            ? 'font-semibold text-ink-muted hover:bg-paper-sunk'
                            : 'text-ink hover:bg-paper-sunk'
                    }`}
                  >
                    {date.day === 1 && !isToday ? date.toFormat('LLL d') : date.day}
                  </button>
                  {isToday ? (
                    <span className="mr-auto inline-flex items-center gap-1 text-[10px] font-bold tracking-wide text-brand-700 uppercase">
                      <span className="relative flex size-1.5">
                        <span className="absolute inline-flex size-full animate-ping rounded-full bg-brand-500 opacity-60 motion-reduce:animate-none" />
                        <span className="relative inline-flex size-1.5 rounded-full bg-brand-600" />
                      </span>
                      Today
                    </span>
                  ) : null}
                  <span className="flex items-center gap-1">
                    {day.busy > 0 ? <span className={`nums pr-0.5 text-[10px] font-medium ${day.inMonth ? 'text-ink-muted' : 'text-ink-muted/50'}`}>{Math.round(day.busy)} h</span> : null}
                    {onAddDay ? (
                      <button
                        type="button"
                        onClick={() => onAddDay(day.date)}
                        aria-label={`Add to ${date.toFormat('cccc, LLLL d')}`}
                        title="Add an exam, assignment, project or event"
                        className={`grid size-5 place-items-center rounded-full transition-all focus:opacity-100 ${
                          isToday ? 'bg-brand-700 text-white opacity-100 hover:bg-brand-800' : 'bg-paper-raised text-brand-700 opacity-0 ring-1 ring-brand-200 group-hover:opacity-100 hover:bg-brand-700 hover:text-white'
                        }`}
                      >
                        <Icon name="plus" size={12} />
                      </button>
                    ) : null}
                  </span>
                </div>
                <ul className={`mt-0.5 flex min-h-0 flex-col gap-0.5 ${!day.inMonth ? 'opacity-30 grayscale-[.6]' : past ? 'opacity-75' : ''}`}>
                  {shown.map((line) =>
                    line.kind === 'due' ? (
                      <li key={line.d.key} className={`flex h-[18px] min-w-0 items-center gap-1 rounded-[3px] border-l-[3px] px-1.5 text-[11px] font-semibold ${dueBlock(line.d.key)}`}>
                        <Icon name="flag" size={10} className="shrink-0" />
                        <span className="truncate">{line.d.title}</span>
                      </li>
                    ) : (
                      <li key={line.it.id}>
                        <button
                          type="button"
                          onClick={(e) => setOpen({ item: line.it, x: e.clientX, y: e.clientY })}
                          className={`flex h-[18px] w-full min-w-0 items-center gap-1 rounded-[3px] border-l-[3px] px-1.5 text-left text-[11px] transition-[filter] hover:brightness-95 ${itemLook(line.it, input.courses).block}`}
                        >
                          <span className="nums shrink-0 font-medium opacity-80">{startTime(line.it.start, tz)}</span>
                          <span className="truncate font-semibold">{line.it.title}</span>
                        </button>
                      </li>
                    ),
                  )}
                  {extra > 0 ? (
                    <li>
                      <button type="button" onClick={() => onOpenDay(day.date)} className="h-[18px] px-1.5 text-[11px] font-semibold text-brand-700 hover:underline">
                        +{extra} more
                      </button>
                    </li>
                  ) : null}
                </ul>
              </motion.li>
            );
          })}
        </ol>
      </div>
      {open
        ? createPortal(
            <>
              <button type="button" aria-label="Close" onClick={() => setOpen(null)} className="fixed inset-0 z-[400] cursor-default" />
              <div
                role="dialog"
                aria-label={open.item.title}
                className="fixed z-[401] w-64 overflow-hidden rounded-card border border-line bg-paper-raised shadow-float"
                style={{ left: Math.min(open.x, window.innerWidth - 272), top: Math.min(open.y + 8, window.innerHeight - 170) }}
              >
                <div className={`border-l-[3px] px-3 py-2.5 ${itemLook(open.item, input.courses).block}`}>
                  <p className="nums text-[12px] font-medium">{formatTimeRange(open.item.start, open.item.end, tz)}</p>
                  <p className="text-sm font-semibold">{open.item.title}</p>
                </div>
                <div className="flex items-center justify-between px-3 py-2.5">
                  <p className="text-[12px] font-semibold text-ink-muted">
                    {CATEGORY[categoryOf(open.item)].label} · {DateTime.fromISO(open.item.start, { zone: tz }).toFormat('ccc LLL d')}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      onOpenDay(DateTime.fromISO(open.item.start, { zone: tz }).toISODate() as ISODate);
                      setOpen(null);
                    }}
                    className="text-[12px] font-bold text-brand-700 hover:underline"
                  >
                    Open day →
                  </button>
                </div>
              </div>
            </>,
            document.body,
          )
        : null}
    </div>
  );
}
