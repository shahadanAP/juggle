import { formatTime, formatTimeRange } from '../../lib/format';
import type { DaySpan, HourLoad } from './dayLoadModel';
import { KIND_BG, KIND_NAME } from './dayLoadStyle';

/** What happens in one hour, in words: "Cafe (Work) 60 min", or "Free". */
function words(hour: HourLoad, spans: DaySpan[]): string {
  const parts = spans.flatMap((s) => {
    const minutes = Math.round((Math.min(Date.parse(hour.end), Date.parse(s.end)) - Math.max(Date.parse(hour.start), Date.parse(s.start))) / 60_000);
    return minutes > 0 ? [`${s.name} (${KIND_NAME[s.kind]}) ${minutes} min`] : [];
  });
  return parts.length ? parts.join(', ') : 'Free';
}

/** One column per hour, filled by the minutes booked in it. Hover, focus or tap a column to read it. */
export function DayBars({ hours, spans, tz, label }: { hours: HourLoad[]; spans: DaySpan[]; tz: string; label: string }) {
  return (
    <ol aria-label={label} className="flex h-28 gap-[3px]">
      {hours.map((h, i) => {
        const text = `${formatTimeRange(h.start, h.end, tz)} · ${words(h, spans)}`;
        const edge = i < 4 ? 'left-0' : i > hours.length - 5 ? 'right-0' : 'left-1/2 -translate-x-1/2';
        const kinds = (Object.keys(h.minutes) as (keyof HourLoad['minutes'])[]).filter((k) => h.minutes[k] > 0);
        return (
          <li key={h.start} tabIndex={0} aria-label={text} className="group relative flex flex-1 justify-center outline-none">
            {/* Capped, so columns stay slim on a wide screen. */}
            <span className="flex h-full w-full max-w-7 flex-col-reverse gap-0.5 rounded-[5px] bg-paper-sunk group-focus-visible:ring-2 group-focus-visible:ring-brand-700">
              {kinds.map((k) => (
                <span key={k} className={`shrink rounded-[5px] ${KIND_BG[k]}`} style={{ height: `${(h.minutes[k] / 60) * 100}%` }} />
              ))}
            </span>
            <span aria-hidden="true" className={`pointer-events-none absolute bottom-full z-10 mb-1.5 hidden rounded-lg bg-ink px-2 py-1 text-xs whitespace-nowrap text-white group-hover:block group-focus-visible:block ${edge}`}>
              {text}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** Hour labels every three hours; each slides left by its own position, so both ends stay inside. */
export function DayTicks({ hours, tz }: { hours: HourLoad[]; tz: string }) {
  return (
    <p className="nums relative mt-1.5 h-4 text-xs text-ink-muted" aria-hidden="true">
      {hours.map((h, i) =>
        i % 3 === 0 ? (
          <span key={h.start} className="absolute whitespace-nowrap" style={{ left: `${(i / hours.length) * 100}%`, transform: `translateX(-${(i / hours.length) * 100}%)` }}>
            {formatTime(h.start, tz)}
          </span>
        ) : null,
      )}
    </p>
  );
}
