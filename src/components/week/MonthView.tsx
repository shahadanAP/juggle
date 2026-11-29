import { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { DateTime } from 'luxon';
import { formatTimeRange } from '../../lib/format';
import type { ISODate, PlannerInput, ScheduleResult } from '../../types';
import { Icon } from '../ui';
import { CATEGORY, categoryOf } from './category';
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
}: {
  input: PlannerInput;
  schedule: ScheduleResult | null;
  monthStart: ISODate;
  today: ISODate;
  tz: string;
  onOpenDay: (date: ISODate) => void;
}) {
  const days = useMemo(() => monthDays(input, schedule, monthStart, tz), [input, schedule, monthStart, tz]);
  const rows = days.length / 7;
  const body = useRef<HTMLOListElement>(null);
  const height = useFitHeight(body, { gap: 20, min: rows * 92, max: 2000 });
  const rowHeight = Math.floor((height - (rows - 1)) / rows);
  // How many single-line entries a cell has room for under its date.
  const fits = Math.max(1, Math.floor((rowHeight - CELL_HEAD - 6) / ROW));
  const [open, setOpen] = useState<{ item: WeekItem; x: number; y: number } | null>(null);

  return (
    <div className="lg:rounded-[20px] lg:bg-[#eef1f5] lg:p-3">
      <div className="overflow-hidden rounded-card border border-line bg-paper-raised shadow-card">
        <div aria-hidden="true" className="grid grid-cols-7 border-b border-line">
          {DAY_NAMES.map((d, i) => (
            <span key={d} className={`px-2.5 py-2 text-[11px] font-semibold tracking-wide uppercase ${i >= 5 ? 'bg-paper-sunk/50 text-ink-muted/80' : 'text-ink-muted'}`}>
              {d}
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
            return (
              <li key={day.date} className={`flex min-w-0 flex-col overflow-hidden px-1.5 pt-1 pb-1.5 ${isToday ? 'bg-brand-50/70' : weekend ? 'bg-[#fafbfc]' : 'bg-paper-raised'}`}>
                <div className="flex h-6 shrink-0 items-center justify-between gap-1">
                  <button
                    type="button"
                    onClick={() => onOpenDay(day.date)}
                    aria-label={`Open ${date.toFormat('cccc, LLLL d')}`}
                    className={`nums grid h-6 min-w-6 place-items-center rounded-full px-1 text-[12px] font-semibold transition-colors ${
                      isToday ? 'bg-brand-700 text-white' : day.inMonth ? 'text-ink hover:bg-paper-sunk' : 'text-ink-muted/60 hover:bg-paper-sunk'
                    }`}
                  >
                    {date.day === 1 ? date.toFormat('LLL d') : date.day}
                  </button>
                  {day.busy > 0 ? <span className={`nums pr-0.5 text-[10px] font-medium ${day.inMonth ? 'text-ink-muted' : 'text-ink-muted/50'}`}>{Math.round(day.busy)} h</span> : null}
                </div>
                <ul className={`mt-0.5 flex min-h-0 flex-col gap-0.5 ${day.inMonth ? '' : 'opacity-45'}`}>
                  {shown.map((line) =>
                    line.kind === 'due' ? (
                      <li key={line.d.key} className="flex h-[18px] min-w-0 items-center gap-1 rounded-[3px] bg-over-bg px-1.5 text-[11px] font-semibold text-over">
                        <Icon name="flag" size={10} className="shrink-0" />
                        <span className="truncate">{line.d.title}</span>
                      </li>
                    ) : (
                      <li key={line.it.id}>
                        <button
                          type="button"
                          onClick={(e) => setOpen({ item: line.it, x: e.clientX, y: e.clientY })}
                          className={`flex h-[18px] w-full min-w-0 items-center gap-1 rounded-[3px] border-l-[3px] px-1.5 text-left text-[11px] transition-[filter] hover:brightness-95 ${CATEGORY[categoryOf(line.it)].block}`}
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
              </li>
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
                <div className={`border-l-[3px] px-3 py-2.5 ${CATEGORY[categoryOf(open.item)].block}`}>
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
