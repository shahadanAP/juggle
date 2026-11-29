import { useEffect, useRef } from 'react';

const SNAP = 15;

/**
 * The bottom edge of a card in Rearrange mode: drag it to make the card shorter or longer, in
 * 15-minute steps (never shorter than 15 minutes). Arrow keys do the same one step at a time.
 * Listens natively and stops the event there, so the card's own drag never starts from the edge.
 */
export function ResizeHandle({
  hourPx,
  minutes,
  label,
  onPreview,
  onCommit,
}: {
  hourPx: number;
  /** The card's length now. */
  minutes: number;
  label: string;
  onPreview: (deltaMinutes: number | null) => void;
  onCommit: (deltaMinutes: number) => void;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const latest = useRef({ hourPx, minutes, onPreview, onCommit });
  latest.current = { hourPx, minutes, onPreview, onCommit };

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const down = (e: PointerEvent) => {
      e.stopPropagation();
      e.preventDefault();
      const y0 = e.clientY;
      let delta = 0;
      const move = (ev: PointerEvent) => {
        const { hourPx: h, minutes: m, onPreview: preview } = latest.current;
        const raw = ((ev.clientY - y0) / h) * 60;
        delta = Math.max(SNAP - m, Math.round(raw / SNAP) * SNAP);
        preview(delta);
      };
      const up = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        latest.current.onPreview(null);
        if (delta !== 0) latest.current.onCommit(delta);
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
    };
    el.addEventListener('pointerdown', down);
    return () => el.removeEventListener('pointerdown', down);
  }, []);

  return (
    <span
      ref={ref}
      role="button"
      tabIndex={0}
      aria-label={`${label}: drag to change how long it is (arrow keys work too)`}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
        e.preventDefault();
        if (e.key === 'ArrowUp' && minutes <= SNAP) return;
        onCommit(e.key === 'ArrowUp' ? -SNAP : SNAP);
      }}
      className="group/resize absolute inset-x-0 -bottom-1 z-30 flex h-3 cursor-ns-resize items-center justify-center outline-none"
    >
      <span className="h-1 w-8 rounded-full bg-current opacity-30 transition-opacity group-hover/resize:opacity-80 group-focus-visible/resize:opacity-100" />
    </span>
  );
}
