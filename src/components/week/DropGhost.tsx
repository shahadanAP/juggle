import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { formatTimeRange } from '../../lib/format';
import { CATEGORY, type Category } from './category';

const SPRING = { type: 'spring', stiffness: 420, damping: 32, mass: 0.6 } as const;
/** The tooltip is pinned at the viewport origin and moved with a transform (x/y), so following the
 * pointer never triggers layout; it lands exactly where left/top would have put it. */
const ORIGIN = { left: 0, top: 0 } as const;

/**
 * While dragging a block or a new activity onto the grid: a translucent preview of where it will
 * land in the target day column, and a small tooltip with the start/end time that follows the
 * pointer — both portalled to <body> so they float above everything regardless of which day column
 * they're over, and both spring-animated to their new position so they glide rather than jump.
 *
 * The tooltip reads as one of Juggle's own cards (paper surface, a colored left stripe matching the
 * item's own category, the app's display type) rather than a flat solid-color pill — color still
 * carries the valid/invalid signal, but through a stripe and an icon tint, the same vocabulary the
 * timetable's own blocks already use, not a shape unique to this one tooltip.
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
  category,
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
  /** The dragged item's own category, for the tooltip's accent stripe when the drop is valid. */
  category: Category;
  /** Where the block itself would land: the target day column's own viewport rect and the
   * candidate's vertical span within it. Omitted when no day is resolved yet. */
  shadow?: { left: number; width: number; top: number; height: number };
}) {
  const stripe = ok ? CATEGORY[category].line : 'bg-over';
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
          className={`pointer-events-none fixed z-[350] rounded-card border-2 border-dashed ${ok ? 'border-brand-600 bg-brand-100/60' : 'border-over bg-over-bg/70'}`}
        />
      ) : null}
      <motion.div
        key="tooltip"
        aria-hidden="true"
        initial={{ x, y }}
        animate={{ x, y }}
        transition={SPRING}
        style={ORIGIN}
        className="pointer-events-none fixed z-[500]"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.9, y: 4 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.9, y: 4 }}
          transition={{ duration: 0.14, ease: 'easeOut' }}
          className="-translate-x-1/2 -translate-y-[140%]"
        >
          <div className={`flex items-stretch overflow-hidden rounded-card border border-line bg-paper-raised shadow-float ${ok ? '' : 'border-over-line'}`}>
            <span aria-hidden="true" className={`w-1 shrink-0 ${stripe}`} />
            <div className="px-3 py-2 text-left whitespace-nowrap">
              {label ? <p className="meta text-ink-muted">{label}</p> : null}
              <p className={`nums font-display text-sm leading-tight font-bold ${ok ? 'text-ink' : 'text-over'}`}>
                {ok ? formatTimeRange(start, end, tz) : (reason ?? "Can't drop here")}
              </p>
            </div>
          </div>
          <div aria-hidden="true" className={`mx-auto size-2 translate-y-[-1px] rotate-45 border-r border-b border-line bg-paper-raised ${ok ? '' : 'border-over-line'}`} />
        </motion.div>
      </motion.div>
    </AnimatePresence>,
    document.body,
  );
}
