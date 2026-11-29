import { useState } from 'react';
import { createPortal } from 'react-dom';
import { DateTime } from 'luxon';
import { formatTimeRange } from '../../lib/format';
import type { ISODate, PlannerInput, ScheduleResult } from '../../types';
import { CATEGORY, categoryOf } from './category';
import { monthDays } from './monthModel';
import type { WeekItem } from './weekModel';

const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
/** How many event cards a cell shows before folding the rest into "+N more". */
const SHOWN = 3;

/**
 * A real month calendar: each day cell carries its own events as small coloured cards (a left
 * stripe + title + time, the same category colours the timetable already uses), not just dots —
 * close to a full calendar app's month view, in Juggle's own light theme. Click a card for its
 * full detail in a small popover; click the day number to jump into Week on that day. No drag here
 * — a cell this size isn't a usable drag target — that stays Week/Day-only.
 */
export function MonthView({
  input,
  schedule,
  monthStart,
  today,
  tz,
  onOpenDay,
}: {
  input: PlannerInput;
  schedule: ScheduleResult | null;
  monthStart: ISODate;
  today: ISODate;
  tz: string;
  onOpenDay: (date: ISODate) => void;
}) {
  const days = monthDays(input, schedule, monthStart, tz);
  const [open, setOpen] = useState<{ item: WeekItem; x: number; y: number } | null>(null);
  return (
    <div className="rounded-card border border-line bg-paper-raised p-2 shadow-card">
      <div aria-hidden="true" className="mb-1.5 grid grid-cols-7 gap-px text-center text-[11px] font-bold tracking-wide text-ink-muted uppercase">
        {DAY_NAMES.map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
      <ol className="grid grid-cols-7 gap-px overflow-hidden rounded-[10px] border border-line bg-line">
        {days.map((day) => {
          const isToday = day.date === today;
          const shown = day.items.slice(0, SHOWN);
          const extra = day.items.length - shown.length;
          return (
            <li key={day.date} className={`flex min-h-24 flex-col gap-1 p-1 lg:min-h-28 ${day.inMonth ? 'bg-paper-raised' : 'bg-paper-sunk/40'}`}>
              <button
                type="button"
                onClick={() => onOpenDay(day.date)}
                className={`nums self-start rounded-full px-1.5 py-0.5 text-[12px] leading-none font-bold transition-colors hover:bg-paper-sunk ${
                  isToday ? 'bg-today font-extrabold text-ink' : day.inMonth ? 'text-ink' : 'text-ink-muted'
                }`}
              >
                {DateTime.fromISO(day.date, { zone: tz }).day}
              </button>
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                {shown.map((item) => {
                  const category = categoryOf(item);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={(e) => setOpen({ item, x: e.clientX, y: e.clientY })}
                      className={`flex items-stretch overflow-hidden rounded-[4px] text-left ${CATEGORY[category].block}`}
                    >
                      <span aria-hidden="true" className={`w-0.5 shrink-0 ${CATEGORY[category].solid}`} />
                      <span className="min-w-0 flex-1 truncate px-1 py-0.5 text-[11px] leading-tight font-semibold">{item.title}</span>
                    </button>
                  );
                })}
                {extra > 0 ? (
                  <button type="button" onClick={() => onOpenDay(day.date)} className="px-1 text-left text-[11px] leading-tight font-bold text-brand-700 hover:underline">
                    +{extra} more
                  </button>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>
      {open
        ? createPortal(
            <>
              <button type="button" aria-label="Close" onClick={() => setOpen(null)} className="fixed inset-0 z-[400] cursor-default" />
              <div
                role="dialog"
                className="fixed z-[401] w-60 rounded-card border border-line bg-paper-raised p-3 shadow-float"
                style={{ left: Math.min(open.x, window.innerWidth - 256), top: Math.min(open.y + 8, window.innerHeight - 140) }}
              >
                <div className="mb-1.5 flex items-start justify-between gap-2">
                  <p className="font-display text-sm leading-tight font-bold text-ink">{open.item.title}</p>
                  <button type="button" aria-label="Close" onClick={() => setOpen(null)} className="shrink-0 text-ink-muted hover:text-ink">
                    ✕
                  </button>
                </div>
                <p className="meta text-ink-muted">{CATEGORY[categoryOf(open.item)].label}</p>
                <p className="nums mt-1 text-sm font-semibold text-ink">{formatTimeRange(open.item.start, open.item.end, tz)}</p>
                <button
                  type="button"
                  onClick={() => {
                    onOpenDay(DateTime.fromISO(open.item.start, { zone: tz }).toISODate() as ISODate);
                    setOpen(null);
                  }}
                  className="mt-2 text-sm font-bold text-brand-700 hover:underline"
                >
                  Open in Week →
                </button>
              </div>
            </>,
            document.body,
          )
        : null}
    </div>
  );
}
