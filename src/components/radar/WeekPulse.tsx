import { useState } from 'react';
import { DateTime } from 'luxon';
import { formatDate, formatTime, todayIso } from '../../lib/format';
import type { ISODate } from '../../types';
import { Icon } from '../ui';
import { daysOfWeek } from '../week/weekModel';
import { KIND } from './kinds';
import type { DueEntry, SemesterWeek } from './semesterModel';

/** A smooth line through the day counts, so a busy stretch reads as a hill. */
function curve(points: number[], width: number, height: number): { line: string; area: string } {
  const step = width / points.length;
  const xy = points.map((v, i) => [step * (i + 0.5), height - 4 - v * (height - 12)] as const);
  let line = `M0,${xy[0][1]} L${xy[0][0]},${xy[0][1]}`;
  for (let i = 1; i < xy.length; i++) {
    const [x0, y0] = xy[i - 1];
    const [x1, y1] = xy[i];
    const mid = (x0 + x1) / 2;
    line += ` C${mid},${y0} ${mid},${y1} ${x1},${y1}`;
  }
  line += ` L${width},${xy[xy.length - 1][1]}`;
  return { line, area: `${line} L${width},${height} L0,${height} Z` };
}

function Row({ entry, tz, sameDay, showDay }: { entry: DueEntry; tz: string; sameDay: boolean; showDay?: boolean }) {
  const kind = KIND[entry.kind];
  return (
    <li data-kind={entry.kind} className={`flex items-center gap-3 rounded-card px-3 py-2.5 ${kind.tint} ${entry.done ? 'opacity-55' : ''}`}>
      <Icon name={entry.done ? 'check' : kind.icon} size={18} className="shrink-0" />
      <span className="sr-only">
        {kind.word}
        {entry.done ? ', done' : ''}:{' '}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-xs font-bold text-ink-soft">
          {showDay ? `${formatDate(entry.date, tz, { weekday: true })} · ` : ''}
          {entry.code}
        </span>
        <span className="block text-sm font-semibold text-ink">{entry.title}</span>
      </span>
      {sameDay ? (
        <span data-flag="same-day" title="Several things due this day">
          <Icon name="bolt" size={15} />
          <span className="sr-only">Same-day deadlines: several things due {formatDate(entry.date, tz)}</span>
        </span>
      ) : null}
      <span className="nums shrink-0 text-xs font-semibold text-ink-soft">{formatTime(entry.at, tz)}</span>
    </li>
  );
}

/**
 * The picked week as a strip of days with a curve for how much is due, like a calendar app's week:
 * tap a day to read what is due that day (today's, if it is this week), or "Whole week" for all of it.
 */
export function WeekPulse({ week, tz, today = todayIso(tz) }: { week: SemesterWeek; tz: string; today?: ISODate }) {
  const days = daysOfWeek(week.weekStart);
  const byDay = new Map<ISODate, DueEntry[]>(days.map((d) => [d, week.due.filter((e) => e.date === d)]));
  const [picked, setPicked] = useState<ISODate | 'all'>(() => (days.includes(today) ? today : days.find((d) => byDay.get(d)!.length > 0) ?? days[0]));
  const counts = days.map((d) => byDay.get(d)!.length);
  const most = Math.max(1, ...counts);
  const shape = curve(counts.map((c) => c / most), 700, 40);
  const list = picked === 'all' ? week.due : byDay.get(picked) ?? [];
  const label = picked === 'all' ? `week ${week.weekNumber}` : formatDate(picked, tz, { weekday: true });

  return (
    <div className="mt-4">
      <div role="group" aria-label="Days of the week, choose one" className="relative overflow-hidden rounded-card border border-line bg-paper-sunk">
        <svg aria-hidden="true" viewBox="0 0 700 40" preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 h-10 w-full text-brand-200">
          <path d={shape.area} fill="currentColor" opacity="0.7" />
          <path d={shape.line} fill="none" stroke="var(--color-brand-600)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        </svg>
        <div className="relative grid grid-cols-7">
          {days.map((date, i) => {
            const dt = DateTime.fromISO(date, { zone: tz });
            const on = picked === date;
            const isToday = date === today;
            const n = counts[i];
            return (
              <button
                key={date}
                type="button"
                aria-pressed={on}
                aria-label={`${formatDate(date, tz, { weekday: true })}${isToday ? ', today' : ''}, ${n === 0 ? 'nothing due' : `${n} due`}`}
                onClick={() => setPicked(date)}
                className={`flex h-28 flex-col items-center justify-between border-r border-line/60 px-0.5 pt-2 pb-1.5 transition-colors last:border-r-0 ${on ? 'bg-paper-raised/80' : 'hover:bg-paper-raised/40'}`}
              >
                <span className="text-[11px] leading-none font-semibold text-ink-muted uppercase">{dt.toFormat('ccc', { locale: 'en-US' })}</span>
                <span className={`nums grid size-8 place-items-center rounded-full font-display text-base leading-none font-bold ${isToday ? 'bg-brand-700 text-white' : on ? 'bg-ink text-paper' : 'text-ink'}`}>{dt.day}</span>
                <span aria-hidden="true" className="nums text-xs font-bold text-ink-soft">{n || ''}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between gap-2">
        <h3 className="font-display text-base font-bold text-ink">{picked === 'all' ? 'Whole week' : label}</h3>
        <button type="button" aria-pressed={picked === 'all'} onClick={() => setPicked(picked === 'all' ? (days.includes(today) ? today : days[0]) : 'all')} className="pressable rounded-full px-3 py-1.5 text-sm font-semibold text-brand-700 hover:bg-paper-sunk">
          {picked === 'all' ? 'Back to a day' : 'Whole week'}
        </button>
      </div>
      {list.length > 0 ? (
        <ul aria-label={`Due ${label}`} className="mt-2 space-y-1.5">
          {list.map((d) => (
            <Row key={d.id} entry={d} tz={tz} showDay={picked === 'all'} sameDay={week.sameDayFlags.includes(d.date)} />
          ))}
        </ul>
      ) : (
        <p className="mt-3 rounded-card bg-paper-sunk px-3 py-4 text-center text-sm text-ink-muted">Nothing due {picked === 'all' ? 'this week' : label}.</p>
      )}
    </div>
  );
}
