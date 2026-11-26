import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { PipelineStage } from '../../types';

/** How far the pointer moves before a press becomes a drag. */
const THRESHOLD_PX = 6;
const INTERACTIVE = 'a, button, select, input, textarea, label, summary';

export interface DragState {
  appId: string;
  label: string;
  /** The stage under the pointer, if any. */
  over: PipelineStage | null;
}

interface Session {
  appId: string;
  label: string;
  from: PipelineStage;
  pointerId: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
  active: boolean;
  over: PipelineStage | null;
  end: () => void;
}

/** The same ease-out curve as `--ease-out` in index.css. */
const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';
const SETTLE_MS = 240;
// `--shadow-float` and `--shadow-card` from index.css, spelled out because keyframes can't read variables everywhere.
const SHADOW_FLOAT = '0 8px 24px rgb(17 24 39 / 0.08), 0 1px 2px rgb(17 24 39 / 0.06)';
const SHADOW_CARD = '0 1px 2px rgb(17 24 39 / 0.05), 0 0 0 rgb(17 24 39 / 0)';

/**
 * After a pointer drop, the card glides from where the lifted copy was to its place in the list
 * (its new column, or back where it started). Skipped for reduced motion and for hidden columns.
 */
function settle(appId: string, from: DOMRect | null) {
  if (!from || typeof window.matchMedia !== 'function' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  requestAnimationFrame(() => {
    const card = [...document.querySelectorAll<HTMLElement>('[data-app-card]')].find((el) => el.dataset.appCard === appId);
    if (!card || typeof card.animate !== 'function') return;
    const to = card.getBoundingClientRect();
    if (to.width === 0 || to.height === 0) return;
    // The lifted copy is a small chip, not a full card, so glide from its centre to the card's centre.
    const dx = from.left + from.width / 2 - (to.left + to.width / 2);
    const dy = from.top + from.height / 2 - (to.top + to.height / 2);
    card.animate(
      [
        { transform: `translate(${dx}px, ${dy}px)`, boxShadow: SHADOW_FLOAT },
        { transform: 'none', boxShadow: SHADOW_CARD },
      ],
      { duration: SETTLE_MS, easing: EASE_OUT },
    );
  });
}

function stageAt(x: number, y: number): PipelineStage | null {
  const el = document.elementFromPoint?.(x, y)?.closest<HTMLElement>('[data-drop-stage]');
  return (el?.dataset.dropStage as PipelineStage | undefined) ?? null;
}

/**
 * Pointer-based card dragging that works with touch, pen and mouse.
 * - Touch and pen drag from the handle only (it has `touch-action: none`), so swiping anywhere else on
 *   a card still scrolls the page.
 * - Mouse drags from anywhere on the card that isn't a control.
 * Drop targets are elements with `data-drop-stage`. Escape cancels (with no animation: it's a key press).
 * The lifted copy follows the pointer; on release the card settles into place on the ease-out curve.
 * Dragging is a shortcut: every card also has a "Move to" select.
 */
export function useCardDrag(onDrop: (appId: string, stage: PipelineStage) => void) {
  const [drag, setDrag] = useState<DragState | null>(null);
  const ghost = useRef<HTMLDivElement | null>(null);
  const session = useRef<Session | null>(null);
  const drop = useRef(onDrop);
  useEffect(() => {
    drop.current = onDrop;
  });

  const placeGhost = useCallback(() => {
    const s = session.current;
    const el = ghost.current;
    if (!s || !el) return;
    const x = Math.max(8, Math.min(s.x + 12, window.innerWidth - el.offsetWidth - 8));
    el.style.transform = `translate(${x}px, ${s.y + 12}px)`;
  }, []);

  const ghostRef = useCallback(
    (el: HTMLDivElement | null) => {
      ghost.current = el;
      placeGhost();
    },
    [placeGhost],
  );

  // Leaving the page mid-drag: remove the listeners.
  useEffect(
    () => () => {
      session.current?.end();
      session.current = null;
    },
    [],
  );

  const begin = useCallback(
    (e: ReactPointerEvent<HTMLElement>, app: { id: string; stage: PipelineStage; label: string }, viaHandle: boolean) => {
      if (session.current || !e.isPrimary || e.button !== 0) return;
      if (!viaHandle) {
        if (e.pointerType !== 'mouse') return;
        if ((e.target as HTMLElement).closest(INTERACTIVE)) return;
      }

      const onMove = (ev: PointerEvent) => {
        const s = session.current;
        if (!s || ev.pointerId !== s.pointerId) return;
        s.x = ev.clientX;
        s.y = ev.clientY;
        if (!s.active) {
          if (Math.hypot(s.x - s.startX, s.y - s.startY) < THRESHOLD_PX) return;
          s.active = true;
          document.body.style.userSelect = 'none';
          document.body.style.cursor = 'grabbing';
          window.getSelection?.()?.removeAllRanges();
        }
        ev.preventDefault();
        const over = stageAt(s.x, s.y);
        if (over !== s.over) s.over = over;
        setDrag((cur) => (cur && cur.over === over ? cur : { appId: s.appId, label: s.label, over }));
        placeGhost();
      };
      const stop = () => {
        session.current?.end();
        session.current = null;
        setDrag(null);
      };
      const onUp = (ev: PointerEvent) => {
        const s = session.current;
        if (!s || ev.pointerId !== s.pointerId) return;
        const target = s.active ? stageAt(ev.clientX, ev.clientY) : null;
        const lifted = s.active ? (ghost.current?.getBoundingClientRect() ?? null) : null;
        stop();
        if (target && target !== s.from) drop.current(s.appId, target);
        settle(s.appId, lifted);
      };
      const onCancel = (ev: PointerEvent) => {
        if (ev.pointerId === session.current?.pointerId) stop();
      };
      const onKey = (ev: KeyboardEvent) => {
        if (ev.key === 'Escape') stop();
      };

      window.addEventListener('pointermove', onMove, { passive: false });
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onCancel);
      window.addEventListener('keydown', onKey);
      session.current = {
        appId: app.id,
        label: app.label,
        from: app.stage,
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        x: e.clientX,
        y: e.clientY,
        active: false,
        over: null,
        end: () => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          window.removeEventListener('pointercancel', onCancel);
          window.removeEventListener('keydown', onKey);
          document.body.style.userSelect = '';
          document.body.style.cursor = '';
        },
      };
    },
    [placeGhost],
  );

  return { drag, ghostRef, begin };
}
