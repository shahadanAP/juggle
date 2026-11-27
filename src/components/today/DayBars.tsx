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
    <ol aria-label={label} className="flex h-28">
      {hours.map((h, i) => {
        const text = `${formatTimeRange(h.start, h.end, tz)} · ${words(h, spans)}`;
        const edge = i < 4 ? 'left-0' : i > hours.length - 5 ? 'right-0' : 'left-1/2 -translate-x-1/2';
        const kinds = (Object.keys(h.minutes) as (keyof HourLoad['minutes'])[]).filter((k) => h.minutes[k] > 0);
        return (
          <li key={h.start} tabIndex={0} aria-label={text} className="group relative flex-1 outline-none first:[&>span:first-child]:rounded-l-lg last:[&>span:first-child]:rounded-r-lg">
            {/* Columns touch, so a longer activity reads as one solid block. */}
            <span className="flex h-full flex-col-reverse overflow-hidden bg-paper-sunk group-focus-visible:ring-2 group-focus-visible:ring-brand-700 group-focus-visible:ring-inset">
              {kinds.map((k) => (
                <span key={k} className={`shrink ${KIND_BG[k]}`} style={{ height: `${(h.minutes[k] / 60) * 100}%` }} />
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

const TICK_WIDTH = 32;

/** Where a label's middle lands when it slides left by its own position (0–1), so both ends stay inside. */
const middle = (at: number, label: number, chart: number) => at * (chart - label) + label / 2;
const slide = (at: number) => ({ left: `${at * 100}%`, transform: `translateX(-${at * 100}%)` });

/** Under the columns: an hour every three hours, and the current time where the dashed line is. */
export function DayTicks({ hours, now, nowAt, tz, width }: { hours: HourLoad[]; now: string; nowAt: number; tz: string; width: number }) {
  const shown = nowAt >= 0 && nowAt <= 1;
  const label = `Now ${formatTime(now, tz)}`;
  const nowWidth = label.length * 6.5 + 20; // px, estimated from the words
  const nowMiddle = middle(nowAt, nowWidth, width);
  return (
    <p className="nums relative mt-2 h-6 text-xs text-ink-muted">
      {hours.map((h, i) => {
        const at = i / hours.length;
        // An hour that would sit under the current time gives way to it.
        const covered = shown && Math.abs(middle(at, TICK_WIDTH, width) - nowMiddle) < (nowWidth + TICK_WIDTH) / 2;
        return i % 3 === 0 && !covered ? (
          <span key={h.start} aria-hidden="true" className="absolute top-1 whitespace-nowrap" style={slide(at)}>
            {formatTime(h.start, tz)}
          </span>
        ) : null;
      })}
      {shown ? (
        <span className="absolute top-0 rounded-full bg-hero px-2.5 py-1 font-bold whitespace-nowrap text-hero-ink" style={slide(nowAt)}>
          {label}
        </span>
      ) : null}
    </p>
  );
}
