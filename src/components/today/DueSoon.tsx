import { useState } from 'react';
import { DateTime } from 'luxon';
import { toLocalDate, weekStartOf } from '../../lib/format';
import type { ISODate, PlannerInput, ScheduleResult } from '../../types';
import { CALENDAR_WEEKS, DueCalendar } from './DueCalendar';
import { DueDayCards } from './DueDayCards';
import { dueDetail, type DueDetail } from './dueDetails';
import { dayWord } from './dueGroups';
import { DueSheet } from './DueSheet';
import { dueWithin } from './todayModel';
import { SectionCard } from '../ui/SectionCard';

/**
 * Home's next deadlines on a three-week calendar, with the chosen day's work side by side underneath
 * (the soonest day to start). A card opens its details here.
 */
export function DueSoon({ input, schedule, today, now, tz }: { input: PlannerInput; schedule: ScheduleResult | null; today: ISODate; now: string; tz: string }) {
  const [picked, setPicked] = useState<ISODate | null>(null);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const weekStart = weekStartOf(today, tz);
  const daysLeftInView = CALENDAR_WEEKS * 7 - 1 - Math.round(DateTime.fromISO(today).diff(DateTime.fromISO(weekStart), 'days').days);
  const upcoming = dueWithin(input, today, daysLeftInView).filter((d) => Date.parse(d.due) > Date.parse(now));
  if (upcoming.length === 0) return null;
  const days = new Map<ISODate, DueDetail[]>();
  const left = new Map<ISODate, number>();
  for (const d of upcoming) {
    const date = toLocalDate(d.due, tz);
    days.set(date, [...(days.get(date) ?? []), dueDetail(d, input, schedule, now)]);
    left.set(date, d.daysLeft);
  }
  const selected = picked && days.has(picked) ? picked : toLocalDate(upcoming[0].due, tz);
  const shown = days.get(selected) ?? [];
  const open = shown.find((d) => d.due.key === openKey);
  const label = `${dayWord(left.get(selected) ?? 0)} · ${DateTime.fromISO(selected).toFormat('ccc, LLL d', { locale: 'en-US' })}`;
  return (
    <SectionCard
      id="due-soon-title"
      title="Due soon"
      icon="flag"
      aside={<p className="nums text-xs font-semibold text-ink-muted">{upcoming.length} in the next 3 weeks</p>}
    >
      <DueCalendar weekStart={weekStart} today={today} days={days} selected={selected} onSelect={setPicked} />
      {/* The chosen day, in its own tinted panel so it reads apart from the calendar. */}
      <div className="mt-4 rounded-card bg-brand-50 p-3">
        <p aria-live="polite" className="mb-2.5 flex items-baseline gap-2 px-1">
          <span className="font-display text-base font-extrabold text-brand-900">{label}</span>
          <span className="text-sm font-semibold text-ink-muted">{shown.length} due</span>
        </p>
        <DueDayCards details={shown} tz={tz} onOpen={setOpenKey} />
      </div>
      {open ? <DueSheet detail={open} input={input} now={now} tz={tz} onClose={() => setOpenKey(null)} /> : null}
    </SectionCard>
  );
}
