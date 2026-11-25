import { formatPercent } from '../../lib/format';
import type { LoadStatus } from '../../types';

/** The track shows 0–125% of free time; the line at 80% of the width marks 100% (all free time). */
export const BAR_MAX = 1.25;
const LINE_PCT = (1 / BAR_MAX) * 100;

/** Hatching on the part that doesn't fit, so it reads without colour too. */
const OVERFLOW_HATCH = 'repeating-linear-gradient(135deg, rgb(255 255 255 / 0.4) 0 2px, transparent 2px 6px)';

/**
 * Load bar, drawn like a pen line on planner paper: the work that fits is neutral ink up to the
 * free-time line, and only the part past the line (more than fits) takes the one accent, hatched.
 * Visually capped at 125%; a chevron at the end shows it goes further. The text equivalent is the
 * accessible name, and the % and hours are always printed next to it too.
 *
 * `status` is kept for the data attribute (status itself is shown by StatusBadge, icon + word).
 * `muted` draws a past week lighter. `labelLine` prints "Free time" above the line (once per list).
 */
export function LoadBar({
  load,
  status,
  muted = false,
  labelLine = false,
  className = '',
}: {
  load: number;
  status: LoadStatus;
  muted?: boolean;
  labelLine?: boolean;
  className?: string;
}) {
  const safe = Number.isFinite(load) && load > 0 ? load : 0;
  const within = (Math.min(safe, 1) / BAR_MAX) * 100;
  const over = safe > 1 ? ((Math.min(safe, BAR_MAX) - 1) / BAR_MAX) * 100 : 0;
  const beyond = safe > BAR_MAX;
  const label =
    safe > 1
      ? `${formatPercent(safe)} of free time: ${formatPercent(safe - 1)} more than fits`
      : `${formatPercent(safe)} of free time`;

  return (
    <div role="img" aria-label={label} data-status={status} className={`relative h-2.5 ${className}`}>
      <div className="absolute inset-0 overflow-hidden rounded-full bg-paper-sunk">
        <div
          className={`absolute inset-y-0 left-0 ${muted ? 'bg-ink-muted/35' : 'bg-ink-soft/75'} ${over > 0 ? 'rounded-l-full' : 'rounded-full'}`}
          style={{ width: `${within}%` }}
        />
        {over > 0 ? (
          <div
            data-testid="load-overflow"
            className={`absolute inset-y-0 border-l-2 border-paper-raised ${muted ? 'bg-over/55' : 'bg-over'}`}
            style={{
              left: `${LINE_PCT}%`,
              width: `${over}%`,
              backgroundImage: OVERFLOW_HATCH,
              borderTopRightRadius: beyond ? 0 : 999,
              borderBottomRightRadius: beyond ? 0 : 999,
            }}
          />
        ) : null}
      </div>
      {/* The free-time line: everything left of it fits in your free hours. */}
      <div aria-hidden="true" className="absolute -top-1 -bottom-1 w-0.5 rounded-full bg-ink" style={{ left: `calc(${LINE_PCT}% - 1px)` }} />
      {labelLine ? (
        <span
          aria-hidden="true"
          className="absolute bottom-full mb-1.5 -translate-x-1/2 text-xs whitespace-nowrap text-ink-muted"
          style={{ left: `${LINE_PCT}%` }}
        >
          Free time
        </span>
      ) : null}
      {beyond ? (
        <svg aria-hidden="true" viewBox="0 0 8 12" className="absolute top-1/2 -right-2.5 h-3 w-2 -translate-y-1/2 text-over">
          <path d="M1 1l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      ) : null}
    </div>
  );
}
