import { createPortal } from 'react-dom';
import { formatTimeRange } from '../../lib/format';

/**
 * While dragging a block or a new activity onto the grid: a translucent preview of where it will
 * land in the target day column, and a small tooltip with the start/end time that follows the
 * pointer — both portalled to <body> so they float above everything regardless of which day column
 * they're over.
 */
export function DropGhost({
  x,
  y,
  start,
  end,
  tz,
  label,
  ok,
  reason,
  shadow,
}: {
  /** The pointer's current viewport position, for the tooltip. */
  x: number;
  y: number;
  start: string;
  end: string;
  tz: string;
  /** What's being placed, shown above the time ("Moving to Thu Oct 22" / the activity's title). */
  label?: string;
  ok: boolean;
  reason?: string;
  /** Where the block itself would land: the target day column's own viewport rect and the
   * candidate's vertical span within it. Omitted when no day is resolved yet. */
  shadow?: { left: number; width: number; top: number; height: number };
}) {
  return createPortal(
    <>
      {shadow ? (
        <div
          aria-hidden="true"
          className={`pointer-events-none fixed z-[350] rounded-[6px] border-2 border-dashed transition-[top,left] duration-150 ease-out ${
            ok ? 'border-brand-600 bg-brand-200/50' : 'border-over bg-over-bg/60'
          }`}
          style={{ left: shadow.left, width: shadow.width, top: shadow.top, height: shadow.height }}
        />
      ) : null}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed z-[500]"
        style={{ left: x, top: y, transform: 'translate(-50%, -130%)' }}
      >
        <div className={`rounded-control px-3 py-1.5 text-center whitespace-nowrap shadow-float ${ok ? 'bg-brand-700 text-white' : 'bg-over text-white'}`}>
          {label ? <p className="text-xs font-semibold opacity-90">{label}</p> : null}
          <p className="nums text-sm font-bold">{ok ? formatTimeRange(start, end, tz) : (reason ?? "Can't drop here")}</p>
        </div>
        <div aria-hidden="true" className={`mx-auto h-2 w-2 rotate-45 ${ok ? 'bg-brand-700' : 'bg-over'}`} style={{ marginTop: -5 }} />
      </div>
    </>,
    document.body,
  );
}
