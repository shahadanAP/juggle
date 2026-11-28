import { useEffect, useState, type CSSProperties } from 'react';
import { formatLoad } from '../../lib/format';
import type { LoadStatus } from '../../types';

/** The track shows 0–125% of free time; the line at 80% of the width marks 100% (all free time). */
export const BAR_MAX = 1.25;
const LINE_PCT = (1 / BAR_MAX) * 100;
const OVER_MAX_PCT = 100 - LINE_PCT;

/** Hatching on the part that doesn't fit, so it reads without colour too. */
const OVERFLOW_HATCH = 'repeating-linear-gradient(135deg, rgb(255 255 255 / 0.45) 0 2px, transparent 2px 6px)';

/** Pen ink by status, so a tight week reads warmer than a roomy one. The badge still says it in words. */
const INK: Record<LoadStatus, string> = {
  green: 'bg-brand-600',
  amber: 'bg-brand-700',
  red: 'bg-brand-800',
};

/** Both fills scale from the left, so a new value (a What-if result, an applied fix) slides into place. */
const SLIDE: CSSProperties = { transformOrigin: 'left center', transition: 'transform 700ms var(--ease-out)' };

/**
 * Load bar, drawn like a pen stroke on planner paper: the work that fits is pen blue up to the
 * free-time line, and only the part past the line (more than fits) turns red, hatched.
 * Visually capped at 125%; a chevron at the end shows it goes further. The text equivalent is the
 * accessible name, and the % and hours are always printed next to it too.
 *
 * Inside a `<Reveal>` the stroke draws itself in from the left as the row appears. When `load`
 * changes it slides to the new length. `from` starts it at another value and slides to `load` once
 * mounted (What-if's After column grows from the Before value).
 *
 * `status` sets the ink and the data attribute (status itself is shown by StatusBadge, icon + word).
 * `muted` draws a past week lighter. `labelLine` prints "Free time" above the line (once per list).
 */
export function LoadBar({
  load,
  status,
  muted = false,
  labelLine = false,
  from,
  className = '',
}: {
  load: number;
  status: LoadStatus;
  muted?: boolean;
  labelLine?: boolean;
  /** Start the stroke at this load and slide to `load` after mounting. */
  from?: number;
  className?: string;
}) {
  const safe = clean(load);
  const [shown, setShown] = useState(() => (from === undefined ? safe : clean(from)));
  useEffect(() => {
    if (shown === safe) return;
    // Two frames, so the starting length is painted before it moves.
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => setShown(safe));
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
    };
  }, [safe, shown]);

  const within = Math.min(shown, 1) / BAR_MAX; // 0..0.8 of the track
  const over = shown > 1 ? (Math.min(shown, BAR_MAX) - 1) / BAR_MAX / (OVER_MAX_PCT / 100) : 0; // 0..1 of the overflow zone
  const beyond = safe > BAR_MAX;
  const label =
    safe > 1
      ? `${formatLoad(safe)} of free time: ${Math.max(1, Math.round((safe - 1) * 100))}% more than fits`
      : `${formatLoad(safe)} of free time`;

  return (
    <div role="img" aria-label={label} data-status={status} className={`relative h-3 ${className}`}>
      <div className="absolute inset-0 overflow-hidden rounded-full bg-paper-sunk shadow-[inset_0_1px_2px_rgb(17_24_39/0.06)]">
        <div className="fill-on-reveal absolute inset-0">
          <div
            className={`absolute inset-y-0 left-0 w-full ${muted ? 'bg-brand-200' : INK[status]}`}
            style={{ ...SLIDE, transform: `scaleX(${within})` }}
          />
          {safe > 1 || shown > 1 ? (
            <div
              data-testid={safe > 1 ? 'load-overflow' : undefined}
              className={`absolute inset-y-0 border-l-2 border-paper-raised ${muted ? 'bg-over/50' : 'bg-over'}`}
              style={{
                ...SLIDE,
                left: `${LINE_PCT}%`,
                width: `${OVER_MAX_PCT}%`,
                transform: `scaleX(${over})`,
                backgroundImage: OVERFLOW_HATCH,
              }}
            />
          ) : null}
        </div>
      </div>
      {/* The free-time line: everything left of it fits in your free hours. */}
      <div aria-hidden="true" className="absolute -top-1 -bottom-1 w-0.5 rounded-full bg-ink" style={{ left: `calc(${LINE_PCT}% - 1px)` }} />
      {labelLine ? (
        <span
          aria-hidden="true"
          className="absolute bottom-full mb-1.5 -translate-x-1/2 text-xs font-medium whitespace-nowrap text-ink-soft"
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

function clean(load: number): number {
  return Number.isFinite(load) && load > 0 ? load : 0;
}
