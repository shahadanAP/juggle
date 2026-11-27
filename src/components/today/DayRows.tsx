import { formatTimeRange } from '../../lib/format';
import type { ActivityRow } from './dayLoadModel';
import { KIND_BG, KIND_NAME } from './dayLoadStyle';

/**
 * One labelled row per activity: its name, kind and times in words, and its bars on a shared time axis
 * running from `from` to `to` (epoch milliseconds). The dark line is now.
 */
export function DayRows({ rows, from, to, now, tz, label }: { rows: ActivityRow[]; from: number; to: number; now: string; tz: string; label: string }) {
  const pos = (at: number) => ((at - from) / (to - from)) * 100;
  const nowAt = pos(Date.parse(now));
  return (
    <ul aria-label={label} className="mt-3.5 space-y-3">
      {rows.map((row) => (
        <li key={row.key}>
          <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-[13px]">
            <span className="font-semibold text-ink">
              {row.name} <span className="font-normal text-ink-muted">· {KIND_NAME[row.kind]}</span>
            </span>
            <span className="nums text-ink-muted">{row.spans.map((s) => formatTimeRange(s.start, s.end, tz)).join(', ')}</span>
          </p>
          <div className="relative mt-1 h-3.5 rounded-[4px] bg-paper-sunk" aria-hidden="true">
            {row.spans.map((s) => (
              <span
                key={s.start}
                className={`absolute inset-y-0 rounded-[4px] ${KIND_BG[row.kind]}`}
                style={{ left: `${pos(Date.parse(s.start))}%`, width: `${pos(Date.parse(s.end)) - pos(Date.parse(s.start))}%` }}
              />
            ))}
            {nowAt > 0 && nowAt < 100 ? <span className="absolute -inset-y-0.5 w-0.5 rounded-full bg-ink" style={{ left: `${nowAt}%` }} /> : null}
          </div>
        </li>
      ))}
    </ul>
  );
}
