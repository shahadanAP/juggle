import { formatDate, formatHours } from '../../lib/format';
import type { WeekShape } from './shape';

/** Seven columns, one per day; each session is a segment as tall as it is long. */
export function ShapeChart({ shape, tz, max }: { shape: WeekShape; tz: string; max: number }) {
  return (
    <ol aria-label="Study sessions over the next 7 days" className="flex h-36 items-end gap-1.5">
      {shape.days.map((d) => {
        const total = d.sessions.reduce((s, h) => s + h, 0);
        const day = formatDate(d.date, tz, { weekday: true }).split(',')[0];
        return (
          <li key={d.date} aria-label={`${day}: ${d.sessions.length} sessions, ${formatHours(total)}`} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
            <span className="nums text-[11px] font-semibold text-ink-soft" aria-hidden="true">{total > 0 ? formatHours(total) : ''}</span>
            <span aria-hidden="true" className="flex w-full max-w-9 flex-col-reverse gap-0.5" style={{ height: `${(total / max) * 100}%` }}>
              {d.sessions.map((h, i) => (
                <span key={i} className="animate-rise rounded-[5px] bg-load-study" style={{ flexGrow: h, animationDelay: `${i * 60}ms` }} />
              ))}
            </span>
            <span aria-hidden="true" className="text-[11px] font-bold text-ink-muted">{day.slice(0, 2)}</span>
          </li>
        );
      })}
    </ol>
  );
}
