import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { Icon } from '../ui';

/** `data-date` attribute used everywhere a day column reports its own position; the delete zone
 * carries the matching `data-delete-zone` so a drag can tell "over a day" from "over neither". */
export const DELETE_ZONE_SELECTOR = '[data-delete-zone]';

/**
 * A fixed drop target at the foot of the screen, shown only while a block is being dragged: drop a
 * block here to remove it from the plan. Turns red and grows slightly once the pointer is actually
 * over it, so the "this will delete it" moment is unmistakable, not just implied.
 */
export function DeleteZone({ active, armed }: { active: boolean; armed: boolean }) {
  if (!active) return null;
  return createPortal(
    <motion.div
      data-delete-zone
      aria-hidden="true"
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0, scale: armed ? 1.08 : 1 }}
      exit={{ opacity: 0, y: 24 }}
      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
      className={`pointer-events-none fixed inset-x-0 bottom-6 z-[400] mx-auto flex w-fit items-center gap-2 rounded-full border-2 border-dashed px-5 py-3 shadow-float transition-colors ${
        armed ? 'border-over bg-over text-white' : 'border-over-line bg-over-bg text-over'
      }`}
    >
      <Icon name="trash" size={18} />
      <span className="text-sm font-bold">{armed ? 'Release to remove' : 'Drop here to remove'}</span>
    </motion.div>,
    document.body,
  );
}
