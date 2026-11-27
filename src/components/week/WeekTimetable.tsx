import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { DateTime } from 'luxon';
import { formatTime, nowIso, toLocalDate } from '../../lib/format';
import type { ISODate, ISODateTime, PlannerInput, ScheduleResult } from '../../types';
import { dueDetail, type DueDetail } from '../today/dueDetails';
import { DueSheet } from '../today/DueSheet';
import { dueOn } from '../today/todayModel';
import { useNow } from '../today/useNow';
import { categoryOf, type Category } from './category';
import { DayPicker } from './DayPicker';
import { dueRows } from './dueTone';
import { examSittingsOn } from './exams';
import { GridDay } from './GridDay';
import { busyHours, hourOn, hourRange } from './gridModel';
import { ItemSheet } from './ItemSheet';
import { useWide } from './useWide';
import type { WeekItem } from './weekModel';
import { WeekSummary } from './WeekSummary';

export interface WeekTimetableProps {
  input: PlannerInput;
  schedule: ScheduleResult | null;
  days: { date: ISODate; items: WeekItem[] }[];
  tz: string;
  today: ISODate;
  movedFrom: Map<string, ISODateTime>;
  addedIds: Set<string>;
  pinDisabled: boolean;
  onTogglePin: (blockId: string) => void;
  /** A one-line note shown right above the grid (e.g. "shifts are estimates"). */
  note?: ReactNode;
}

const HEAD_PX = 72; // the day header row on wide screens
const GUTTER_PX = 52;
const COMPACT_COL_PX = 110; // narrower day columns show start times only
const SWIPE_PX = 48;

/** The week as a timetable: time down the side, days across (one day at a time on a phone). */
export function WeekTimetable({ input, schedule, days, tz, today, movedFrom, addedIds, pinDisabled, onTogglePin, note }: WeekTimetableProps) {
  const now = useNow();
  const wide = useWide();
  const hourPx = wide ? 64 : 56;
  const [only, setOnly] = useState<Category | null>(null);
  const [picked, setPicked] = useState<ISODate | null>(null);
  const [openItem, setOpenItem] = useState<string | null>(null);
  const [openDue, setOpenDue] = useState<DueDetail | null>(null);
  const [allDue, setAllDue] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const [gridPx, setGridPx] = useState(0);
  useEffect(() => {
    const el = scroller.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(([entry]) => setGridPx(entry.contentRect.width));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  const compact = wide && gridPx > 0 && (gridPx - GUTTER_PX) / 7 < COMPACT_COL_PX;
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const slide = useRef(0);
  const dates = days.map((d) => d.date);
  // The day shown on phones: the one chosen, else today, else the first with something on it.
  const chosen = picked && dates.includes(picked) ? picked : dates.includes(today) ? today : (days.find((d) => d.items.length)?.date ?? dates[0]);
  const [first, last] = hourRange(days, tz);
  const due = new Map(days.map((d) => [d.date, dueOn(input, d.date).map((x) => dueDetail(x, input, schedule, nowIso()))]));
  // The "due" strip is as tall as the busiest day shown (all week on wide screens, one day on a
  // phone), so the hours line up across days.
  // Chips are 36 px (two lines) on wide screens and 32 px on a phone.
  const stripHeight = (rows: number) => (rows ? rows * (wide ? 40 : 36) + 4 : 0);
  const weekStrip = stripHeight(Math.max(0, ...[...due.values()].map((list) => dueRows(list.length, allDue))));
  const dayStrip = stripHeight(dueRows(due.get(chosen)?.length ?? 0, allDue));
  const items = days.flatMap((d) => d.items);
  const open = items.find((i) => i.id === openItem);
  const maxBusy = Math.max(0, ...days.map((d) => busyHours(d.items)));
  const nowDate = toLocalDate(now, tz);
  const weekHasNow = dates.includes(nowDate);
  const nowHour = weekHasNow ? hourOn(nowDate, now, tz) : null;
  const nowY = nowHour !== null && nowHour > first && nowHour < last && (wide || chosen === nowDate) ? (nowHour - first) * hourPx : null;
  const head = wide ? HEAD_PX + weekStrip : dayStrip;
  const vars = { '--due-week': `${weekStrip}px`, '--due-day': `${dayStrip}px`, '--grid-head': `${wide ? HEAD_PX + weekStrip : 0}px` } as CSSProperties;
  const midnight = DateTime.fromISO(today, { zone: tz });

  // Open on "now", about a third of the way down, when this week holds today.
  const scrolledFor = useRef<string | null>(null);
  useLayoutEffect(() => {
    const key = `${dates[0]}|${wide}`;
    if (scrolledFor.current === key || nowHour === null) return;
    scrolledFor.current = key;
    const y = Math.max(0, (nowHour - first) * hourPx);
    const box = scroller.current;
    if (!box) return;
    if (wide) {
      // A third of the way down the part below the sticky day headers.
      box.scrollTop = Math.max(0, y - (box.clientHeight - head) / 3);
    } else if (typeof window.scrollTo === 'function') {
      const top = box.getBoundingClientRect().top + window.scrollY + head + y;
      if (top > window.innerHeight * 0.8) window.scrollTo({ top: Math.max(0, top - window.innerHeight / 3) });
    }
  });

  // A short slide when the phone's day changes (skipped with reduced motion).
  useEffect(() => {
    const dir = slide.current;
    slide.current = 0;
    if (!dir || wide) return;
    const el = scroller.current?.querySelector<HTMLElement>(`[aria-labelledby="day-${chosen}"]`);
    if (!el?.animate || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    el.animate([{ transform: `translateX(${dir * 24}px)`, opacity: 0.2 }, { transform: 'none', opacity: 1 }], { duration: 180, easing: 'ease-out' });
  }, [chosen, wide]);

  function choose(date: ISODate) {
    slide.current = dates.indexOf(date) > dates.indexOf(chosen) ? 1 : -1;
    setPicked(date);
  }
  function onPointerUp(e: PointerEvent) {
    const start = swipe.current;
    swipe.current = null;
    if (!start || wide) return;
    const dx = e.clientX - start.x;
    if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) < Math.abs(e.clientY - start.y)) return;
    const next = dates[dates.indexOf(chosen) + (dx < 0 ? 1 : -1)];
    if (next) choose(next);
  }

  return (
    <div className="space-y-3">
      <WeekSummary items={items} only={only} onOnly={setOnly} />
      <DayPicker days={days} tz={tz} today={today} chosen={chosen} due={due} onChoose={choose} />
      {note}
      {items.length === 0 ? <p className="text-center text-sm text-ink-muted">A quiet week. Add something with +</p> : null}
      <div
        ref={scroller}
        style={vars}
        onPointerDown={(e) => (swipe.current = { x: e.clientX, y: e.clientY })}
        onPointerUp={onPointerUp}
        onPointerCancel={() => (swipe.current = null)}
        className="relative grid touch-pan-y grid-cols-[44px_minmax(0,1fr)] rounded-card border border-line bg-paper-raised pr-1 pb-3 shadow-card lg:max-h-[calc(100dvh-220px)] lg:min-h-[420px] lg:grid-cols-[52px_repeat(7,minmax(0,1fr))] lg:overflow-y-auto lg:pr-0 lg:pb-0"
      >
        <div aria-hidden="true" className="nums text-right text-[11px] text-ink-muted">
          <div className="z-30 bg-paper-raised lg:sticky lg:top-0 lg:rounded-tl-card lg:border-b lg:border-line" style={{ height: wide ? head + 1 : head }} />
          <div className="relative isolate border-t border-transparent" style={{ height: (last - first) * hourPx }}>
            {Array.from({ length: last - first + 1 }, (_, i) =>
              nowY !== null && Math.abs(nowY - i * hourPx) < 12 ? null : (
                <span key={i} className={`absolute right-1.5 whitespace-nowrap ${i === 0 ? 'translate-y-0.5' : '-translate-y-1/2'}`} style={{ top: i * hourPx }}>
                  {formatTime(midnight.plus({ hours: first + i }).toUTC().toISO() ?? '', tz)}
                </span>
              ),
            )}
            {nowY !== null ? (
              <span className="absolute right-0.5 z-30 -translate-y-1/2 rounded-full bg-due-now px-1.5 py-0.5 text-[10px] leading-none font-bold text-white" style={{ top: nowY }}>
                {DateTime.fromISO(now, { zone: tz }).toFormat('h:mm')}
              </span>
            ) : null}
          </div>
        </div>
        {days.map((day) => (
          <GridDay
            key={day.date}
            date={day.date}
            items={day.items}
            sittings={examSittingsOn(input, day.date)}
            courses={input.courses}
            due={due.get(day.date) ?? []}
            range={[first, last]}
            now={now}
            tz={tz}
            hourPx={hourPx}
            wide={wide}
            compact={compact}
            today={today}
            isToday={day.date === nowDate}
            nowHour={nowHour}
            maxBusy={maxBusy}
            chosen={day.date === chosen}
            isDimmed={(item) => only !== null && categoryOf(item) !== only}
            movedFrom={movedFrom}
            addedIds={addedIds}
            pinDisabled={pinDisabled}
            onTogglePin={onTogglePin}
            onOpenItem={(item) => setOpenItem(item.id)}
            onOpenDue={setOpenDue}
            allDue={allDue}
            onAllDue={setAllDue}
          />
        ))}
      </div>
      {open ? <ItemSheet item={open} tz={tz} courses={input.courses} pinDisabled={pinDisabled} onTogglePin={onTogglePin} onClose={() => setOpenItem(null)} /> : null}
      {openDue ? <DueSheet detail={openDue} input={input} now={now} tz={tz} onClose={() => setOpenDue(null)} /> : null}
    </div>
  );
}
