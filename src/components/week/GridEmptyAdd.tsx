import { useState, type MouseEvent } from 'react';
import { Icon } from '../ui';

const SLOT_MIN = 30;

/**
 * A dashed "+" ghost cell that follows the pointer over empty grid space (Rearrange mode, desktop
 * only — matches the reference's quick-add cell). Click opens the existing "add an event" form;
 * it isn't prefilled with the hovered time, since the sheet has no prefill path for one yet, but
 * it's a real, working shortcut to the same add-event flow the header's own button already opens.
 */
export function GridEmptyAdd({ hourPx, hours, onAdd }: { hourPx: number; hours: number; onAdd: () => void }) {
  const [hoverTop, setHoverTop] = useState<number | null>(null);
  const slotPx = (SLOT_MIN / 60) * hourPx;

  function onMove(e: MouseEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const y = e.clientY - rect.top;
    const slot = Math.floor(y / slotPx) * slotPx;
    setHoverTop(Math.max(0, Math.min(slot, hours * hourPx - slotPx)));
  }

  return (
    <div
      className="absolute inset-0 z-0"
      onMouseMove={onMove}
      onMouseLeave={() => setHoverTop(null)}
    >
      {hoverTop !== null ? (
        <button
          type="button"
          onClick={onAdd}
          aria-label="Add something at this time"
          style={{ top: hoverTop, height: slotPx }}
          className="absolute inset-x-0.5 grid place-items-center rounded-[6px] border-2 border-dashed border-brand-300 bg-brand-50/60 text-brand-600 transition-colors hover:border-brand-500 hover:bg-brand-100/70 hover:text-brand-700"
        >
          <Icon name="plus" size={14} />
        </button>
      ) : null}
    </div>
  );
}
