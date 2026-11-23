import { formatPercent } from '../../lib/format';
import type { LoadStatus } from '../../types';

/** The track shows 0–125% of free time; the tick at 80% of the width marks 100% (all free time). */
export const BAR_MAX = 1.25;
const TICK_PCT = (1 / BAR_MAX) * 100;

const FILL: Record<LoadStatus, string> = { green: 'bg-ok', amber: 'bg-tight', red: 'bg-over' };

/**
 * Load bar: fill up to 100% of free time, then a hatched overflow segment past the tick.
 * Visually capped at 125%; a notch at the end shows it goes further. The text equivalent is the
 * accessible name, and the % and hours are always printed next to it too.
 */
export function LoadBar({ load, status, className = '' }: { load: number; status: LoadStatus; className?: string }) {
  const safe = Number.isFinite(load) && load > 0 ? load : 0;
  const within = (Math.min(safe, 1) / BAR_MAX) * 100;
  const over = safe > 1 ? ((Math.min(safe, BAR_MAX) - 1) / BAR_MAX) * 100 : 0;
  const beyond = safe > BAR_MAX;
  const label =
    safe > 1
      ? `${formatPercent(safe)} of free time: ${formatPercent(safe - 1)} more than fits`
      : `${formatPercent(safe)} of free time`;

  return (
    <div role="img" aria-label={label} className={`relative h-3 ${className}`}>
      <div className="absolute inset-0 overflow-hidden rounded-full bg-paper-sunk">
        <div
          className={`absolute inset-y-0 left-0 ${FILL[status]} ${over > 0 ? 'rounded-l-full' : 'rounded-full'}`}
          style={{ width: `${within}%` }}
        />
        {over > 0 ? (
          <div
            data-testid="load-overflow"
            className="absolute inset-y-0 border-l-2 border-paper-raised bg-over"
            style={{
              left: `${TICK_PCT}%`,
              width: `${over}%`,
              backgroundImage:
                'repeating-linear-gradient(135deg, rgb(255 255 255 / 0.38) 0 3px, transparent 3px 7px)',
              borderTopRightRadius: beyond ? 0 : 999,
              borderBottomRightRadius: beyond ? 0 : 999,
            }}
          />
        ) : null}
      </div>
      {/* 100% tick: all your free time. */}
      <div aria-hidden="true" className="absolute -top-1 -bottom-1 w-0.5 rounded-full bg-ink/55" style={{ left: `calc(${TICK_PCT}% - 1px)` }} />
      {beyond ? (
        <svg aria-hidden="true" viewBox="0 0 8 12" className="absolute top-1/2 -right-2 h-3 w-2 -translate-y-1/2 text-over">
          <path d="M1 1l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      ) : null}
    </div>
  );
}
