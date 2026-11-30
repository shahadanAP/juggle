import { useMemo } from 'react';
import { dayAdherence } from '../../logic';
import type { PlannerInput, ScheduleResult } from '../../types';
import { shortDay } from '../radar/chartText';

/** A quiet strip of the last tracked days: a bar per day, taller for more planned hours, filled by how
 * much of it counted as done. Nothing invented — days with no plan are simply not shown. */
export function DayStrip({ input, schedule, now }: { input: PlannerInput; schedule: ScheduleResult | null; now: string }) {
  const days = useMemo(() => dayAdherence(input, schedule, now).slice(-14), [input, schedule, now]);
  if (days.length === 0) return null;
  const maxH = Math.max(1, ...days.map((d) => d.plannedH));
  return (
    <div>
      <p className="text-xs font-semibold text-ink-muted">Your last {days.length} tracked day{days.length === 1 ? '' : 's'}</p>
      <ul aria-label="Planned hours and how much counted as done, by day" className="mt-2 flex items-end gap-1.5">
        {days.map((d) => {
          const h = Math.max(6, Math.round((d.plannedH / maxH) * 44));
          const filled = d.pct === null ? 0 : Math.round(d.pct * 100);
          return (
            <li key={d.date} className="flex flex-1 flex-col items-center gap-1">
              <div aria-hidden="true" className="relative w-full overflow-hidden rounded-t-[3px] bg-paper-sunk" style={{ height: h }}>
                <div className="absolute bottom-0 w-full bg-brand-600" style={{ height: `${filled}%` }} />
              </div>
              <span className="text-[10px] text-ink-muted">{shortDay(d.date, 'ccc')}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
