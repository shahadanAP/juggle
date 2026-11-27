import { useState, type CSSProperties } from 'react';
import { formatTime, nowIso, toLocalDate } from '../../lib/format';
import type { ISODate, ISODateTime, PlannerInput, ScheduleResult } from '../../types';
import { dueDetail, type DueDetail } from '../today/dueDetails';
import { DueSheet } from '../today/DueSheet';
import { dueOn } from '../today/todayModel';
import { useNow } from '../today/useNow';
import { categoryOf, type Category } from './category';
import { DayPicker } from './DayPicker';
import { GridDay } from './GridDay';
import { hourRange } from './gridModel';
import { ItemSheet } from './ItemSheet';
import type { WeekItem } from './weekModel';
import { WeekSummary } from './WeekSummary';
import { DateTime } from 'luxon';

const HOUR_PX = 52;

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
}

/** The week as a timetable: time down the side, days across, deadlines flagged above each day. */
export function WeekTimetable({ input, schedule, days, tz, today, movedFrom, addedIds, pinDisabled, onTogglePin }: WeekTimetableProps) {
  const now = useNow();
  const [only, setOnly] = useState<Category | null>(null);
  const [picked, setPicked] = useState<ISODate | null>(null);
  const [openItem, setOpenItem] = useState<string | null>(null);
  const [openDue, setOpenDue] = useState<DueDetail | null>(null);
  const dates = days.map((d) => d.date);
  // The day shown on phones: the one chosen, else today, else the first with something on it.
  const chosen = picked && dates.includes(picked) ? picked : dates.includes(today) ? today : (days.find((d) => d.items.length)?.date ?? dates[0]);
  const range = hourRange(days, tz);
  const due = new Map(days.map((d) => [d.date, dueOn(input, d.date).map((x) => dueDetail(x, input, schedule, nowIso()))]));
  // The "due" strip is as tall as the busiest day shown (all week on wide screens, one day on a phone),
  // so the hours line up across days.
  const stripHeight = (rows: number) => (rows ? rows * 28 + 6 : 0);
  const weekStrip = stripHeight(Math.max(0, ...[...due.values()].map((list) => list.length)));
  const dueDays = new Set(days.filter((d) => due.get(d.date)?.length).map((d) => d.date));
  const items = days.flatMap((d) => d.items);
  const open = items.find((i) => i.id === openItem);
  const dayStrip = stripHeight(due.get(chosen)?.length ?? 0);
  const strips = { '--due-week': `${weekStrip}px`, '--due-day': `${dayStrip}px` } as CSSProperties;
  const midnight = DateTime.fromISO(today, { zone: tz });

  return (
    <div className="space-y-4">
      <WeekSummary items={items} only={only} onOnly={setOnly} />
      <DayPicker days={days} range={range} tz={tz} today={today} chosen={chosen} dueDays={dueDays} onChoose={setPicked} />
      <div style={strips} className="grid grid-cols-[48px_minmax(0,1fr)] rounded-card border border-line bg-paper-raised pt-1 pr-1 pb-3 shadow-card lg:grid-cols-[52px_repeat(7,minmax(0,1fr))]">
        <div aria-hidden="true" className="nums text-right text-[11px] text-ink-muted">
          <div className="h-[68px]" />
          <div className="flex h-[var(--due-day)] items-start justify-end overflow-hidden pr-1.5 font-semibold lg:h-[var(--due-week)]">Due</div>
          <div className="relative border-t border-transparent" style={{ height: (range[1] - range[0]) * HOUR_PX }}>
            {Array.from({ length: range[1] - range[0] + 1 }, (_, i) => (
              <span key={i} className="absolute right-1.5 -translate-y-1/2 whitespace-nowrap" style={{ top: i * HOUR_PX }}>
                {formatTime(midnight.plus({ hours: range[0] + i }).toUTC().toISO() ?? '', tz)}
              </span>
            ))}
          </div>
        </div>
        {days.map((day) => (
          <GridDay
            key={day.date}
            date={day.date}
            items={day.items}
            due={due.get(day.date) ?? []}
            range={range}
            now={now}
            tz={tz}
            hourPx={HOUR_PX}
            isToday={day.date === toLocalDate(now, tz)}
            chosen={day.date === chosen}
            isDimmed={(item) => only !== null && categoryOf(item) !== only}
            movedFrom={movedFrom}
            addedIds={addedIds}
            pinDisabled={pinDisabled}
            onTogglePin={onTogglePin}
            onOpenItem={(item) => setOpenItem(item.id)}
            onOpenDue={setOpenDue}
          />
        ))}
      </div>
      {open ? <ItemSheet item={open} tz={tz} courses={input.courses} pinDisabled={pinDisabled} onTogglePin={onTogglePin} onClose={() => setOpenItem(null)} /> : null}
      {openDue ? <DueSheet detail={openDue} input={input} now={now} tz={tz} onClose={() => setOpenDue(null)} /> : null}
    </div>
  );
}
