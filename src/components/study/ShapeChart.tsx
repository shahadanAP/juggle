import { formatDate, formatHours } from '../../lib/format';
import type { WeekShape } from './shape';

const dayTotal = (sessions: number[]) => sessions.reduce((s, h) => s + h, 0);

/**
 * Seven columns, one per day; each session is a segment as tall as it is long. With `before`, a
 * dashed outline shows how tall each day is in the plan as it is now, so the change is visible.
 */
export function ShapeChart({ shape, tz, max, before }: { shape: WeekShape; tz: string; max: number; before?: WeekShape }) {
  return (
    <ol aria-label="Study sessions over the next 7 days" className="flex h-36 items-end gap-1.5">
      {shape.days.map((d, i) => {
        const total = dayTotal(d.sessions);
        const was = before ? dayTotal(before.days[i]?.sessions ?? []) : null;
        const day = formatDate(d.date, tz, { weekday: true }).split(',')[0];
        const changed = was !== null && Math.abs(was - total) > 0.01;
        return (
          <li
            key={d.date}
            aria-label={`${day}: ${d.sessions.length} sessions, ${formatHours(total)}${changed ? `, now ${formatHours(was)}` : ''}`}
            className="flex h-full flex-1 flex-col items-center justify-end gap-1"
          >
            <span className="nums text-[11px] font-semibold text-ink-soft" aria-hidden="true">{total > 0 ? formatHours(total) : ''}</span>
            <span aria-hidden="true" className="relative flex h-full w-full max-w-9 flex-col justify-end">
              {changed && was ? (
                <span className="absolute inset-x-0 bottom-0 rounded-[6px] border-2 border-dashed border-ink-muted/60" style={{ height: `${(was / max) * 100}%` }} />
              ) : null}
              <span className="flex w-full flex-col-reverse gap-0.5" style={{ height: `${(total / max) * 100}%` }}>
                {d.sessions.map((h, k) => (
                  <span key={k} className="animate-rise rounded-[5px] bg-load-study" style={{ flexGrow: h, animationDelay: `${k * 60}ms` }} />
                ))}
              </span>
            </span>
            <span aria-hidden="true" className="text-[11px] font-bold text-ink-muted">{day.slice(0, 2)}</span>
          </li>
        );
      })}
    </ol>
  );
}
