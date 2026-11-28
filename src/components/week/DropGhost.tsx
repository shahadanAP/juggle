import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { formatTimeRange } from '../../lib/format';

const SPRING = { type: 'spring', stiffness: 420, damping: 32, mass: 0.6 } as const;

/**
 * While dragging a block or a new activity onto the grid: a translucent preview of where it will
 * land in the target day column, and a small tooltip with the start/end time that follows the
 * pointer — both portalled to <body> so they float above everything regardless of which day column
 * they're over, and both spring-animated to their new position so they glide rather than jump.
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
    <AnimatePresence>
      {shadow ? (
        <motion.div
          key="shadow"
          aria-hidden="true"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, left: shadow.left, width: shadow.width, top: shadow.top, height: shadow.height }}
          exit={{ opacity: 0 }}
          transition={SPRING}
          className={`pointer-events-none fixed z-[350] rounded-[6px] border-2 border-dashed ${ok ? 'border-brand-600 bg-brand-200/50' : 'border-over bg-over-bg/60'}`}
        />
      ) : null}
      <motion.div
        key="tooltip"
        aria-hidden="true"
        initial={{ left: x, top: y }}
        animate={{ left: x, top: y }}
        transition={SPRING}
        className="pointer-events-none fixed z-[500]"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.9 }}
          transition={{ duration: 0.12 }}
          className="-translate-x-1/2 -translate-y-[130%]"
        >
          <div className={`rounded-control px-3 py-1.5 text-center whitespace-nowrap shadow-float ${ok ? 'bg-brand-700 text-white' : 'bg-over text-white'}`}>
            {label ? <p className="text-xs font-semibold opacity-90">{label}</p> : null}
            <p className="nums text-sm font-bold">{ok ? formatTimeRange(start, end, tz) : (reason ?? "Can't drop here")}</p>
          </div>
          <div aria-hidden="true" className={`mx-auto h-2 w-2 rotate-45 ${ok ? 'bg-brand-700' : 'bg-over'}`} style={{ marginTop: -5 }} />
        </motion.div>
      </motion.div>
    </AnimatePresence>,
    document.body,
  );
}
