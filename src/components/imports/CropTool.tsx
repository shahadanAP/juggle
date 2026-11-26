import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { CellInput } from '../onboarding/cells';
import { Banner, Button, ErrorState, Icon } from '../ui';
import {
  CORNERS,
  arrowStep,
  defaultRect,
  edgePercent,
  exportCrop,
  isWholePhoto,
  moveRect,
  resizeRect,
  withEdgePercent,
  type Corner,
  type CroppedImage,
  type Edge,
  type Rect,
  type Size,
} from './crop';

type Grip = 'move' | Corner;

interface Drag {
  pointerId: number;
  grip: Grip;
  x: number;
  y: number;
  from: Rect;
  /** Photo pixels per screen pixel when the drag started. */
  scale: number;
}

const ZOOMS = [1, 2, 3, 4];
const EDGES: { edge: Edge; label: string }[] = [
  { edge: 'left', label: 'From left %' },
  { edge: 'top', label: 'From top %' },
  { edge: 'width', label: 'Width %' },
  { edge: 'height', label: 'Height %' },
];
/** Handles sit just outside the corners, so thin rows stay easy to grab (44 px targets). */
const HANDLE_POS: Record<Corner, string> = {
  nw: 'left-0 top-0 -translate-x-[70%] -translate-y-[70%] cursor-nwse-resize',
  ne: 'right-0 top-0 translate-x-[70%] -translate-y-[70%] cursor-nesw-resize',
  sw: 'left-0 bottom-0 -translate-x-[70%] translate-y-[70%] cursor-nesw-resize',
  se: 'right-0 bottom-0 translate-x-[70%] translate-y-[70%] cursor-nwse-resize',
};

/**
 * Crop a roster photo to the student's own row, in the browser. Drag with a mouse or finger, use the
 * arrow keys on the crop or its corners, or type the numbers. Only the crop is exported.
 */
export function CropTool({
  src,
  initialRect = null,
  onCropped,
  onUnreadable,
}: {
  src: string;
  /** The last crop of this photo, when coming back to adjust it. */
  initialRect?: Rect | null;
  onCropped: (image: CroppedImage, rect: Rect) => void;
  onUnreadable: () => void;
}) {
  const img = useRef<HTMLImageElement>(null);
  const drag = useRef<Drag | null>(null);
  const [size, setSize] = useState<Size | null>(null);
  const [rect, setRect] = useState<Rect | null>(initialRect);
  const [zoom, setZoom] = useState(1);
  const [failed, setFailed] = useState(false);

  function loaded() {
    const el = img.current;
    const next = el ? { w: el.naturalWidth, h: el.naturalHeight } : null;
    if (!next || next.w < 1 || next.h < 1) {
      onUnreadable();
      return;
    }
    setSize(next);
    setRect((r) => r ?? defaultRect(next));
  }

  function down(e: PointerEvent<HTMLElement>, grip: Grip) {
    if (!rect || !size || drag.current || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const shown = img.current?.getBoundingClientRect().width ?? 0;
    drag.current = { pointerId: e.pointerId, grip, x: e.clientX, y: e.clientY, from: rect, scale: shown > 0 ? size.w / shown : 1 };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  }

  function move(e: PointerEvent<HTMLElement>) {
    const d = drag.current;
    if (!d || !size || d.pointerId !== e.pointerId) return;
    const dx = (e.clientX - d.x) * d.scale;
    const dy = (e.clientY - d.y) * d.scale;
    setRect(d.grip === 'move' ? moveRect(d.from, dx, dy, size) : resizeRect(d.from, d.grip, dx, dy, size));
  }

  function up(e: PointerEvent<HTMLElement>) {
    if (drag.current?.pointerId === e.pointerId) drag.current = null;
  }

  function key(e: KeyboardEvent<HTMLElement>, grip: Grip) {
    if (!rect || !size) return;
    const step = arrowStep(e.key, e.shiftKey, size);
    if (!step) return;
    e.preventDefault();
    setRect(grip === 'move' ? moveRect(rect, ...step, size) : resizeRect(rect, grip, ...step, size));
  }

  const gripProps = (grip: Grip) => ({
    onPointerDown: (e: PointerEvent<HTMLElement>) => down(e, grip),
    onPointerMove: move,
    onPointerUp: up,
    onPointerCancel: up,
    onLostPointerCapture: up,
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => key(e, grip),
  });

  function cropNow() {
    if (!img.current || !rect) return;
    setFailed(false);
    try {
      onCropped(exportCrop(img.current, rect), rect);
    } catch {
      setFailed(true);
    }
  }

  const pos =
    rect && size
      ? { left: `${(rect.x / size.w) * 100}%`, top: `${(rect.y / size.h) * 100}%`, width: `${(rect.w / size.w) * 100}%`, height: `${(rect.h / size.h) * 100}%` }
      : undefined;

  return (
    <div className="space-y-4">
      <div>
        <h3 className="font-semibold text-ink">Crop to your own row</h3>
        <p className="mt-1 text-sm text-ink-soft">
          Keep your row and the days above it if you can. Coworkers&apos; rows stay on your device.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Zoom">
        <span className="text-sm font-medium text-ink" aria-hidden="true">
          Zoom
        </span>
        {ZOOMS.map((z) => (
          <button
            key={z}
            type="button"
            aria-pressed={zoom === z}
            aria-label={`Zoom ${z} times`}
            onClick={() => setZoom(z)}
            className={`nums min-h-11 min-w-11 rounded-control border px-2 text-sm font-medium transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.97] ${
              zoom === z ? 'border-brand-700 bg-brand-700 text-white' : 'border-line-strong bg-paper-raised text-ink-soft hover:bg-paper-sunk'
            }`}
          >
            {z}×
          </button>
        ))}
      </div>

      <div className="max-h-[60dvh] overflow-auto rounded-card border border-line-strong bg-paper-sunk p-9">
        <div className="relative" style={{ width: `${zoom * 100}%` }}>
          <img
            ref={img}
            src={src}
            alt="Your roster photo"
            draggable={false}
            onLoad={loaded}
            onError={onUnreadable}
            className="block h-auto w-full select-none"
          />
          {pos ? (
            <>
              <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
                {/* Not a decorative shadow: a 9999px spread dims everything outside the crop. */}
                <div className="absolute shadow-[0_0_0_9999px_rgb(17_24_39/0.55)]" style={pos} />
              </div>
              <div className="absolute" style={pos}>
                <button
                  type="button"
                  aria-label="Crop area. Arrow keys move it, Shift moves it further."
                  className="absolute inset-0 cursor-move touch-none border-2 border-white outline-2 outline-brand-700"
                  {...gripProps('move')}
                />
                {CORNERS.map(({ corner, label }) => (
                  <button
                    key={corner}
                    type="button"
                    aria-label={`Resize from the ${label} corner with the arrow keys`}
                    className={`absolute flex h-11 w-11 touch-none items-center justify-center ${HANDLE_POS[corner]}`}
                    {...gripProps(corner)}
                  >
                    <span aria-hidden="true" className="h-5 w-5 rounded-full border-2 border-white bg-brand-700 shadow-card" />
                  </button>
                ))}
              </div>
            </>
          ) : null}
        </div>
      </div>

      {rect && size ? (
        <>
          <fieldset>
            <legend className="text-sm font-medium text-ink">Or set the crop with numbers</legend>
            <div className="mt-1.5 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {EDGES.map(({ edge, label }) => (
                <PercentInput key={edge} label={label} value={edgePercent(rect, edge, size)} onCommit={(n) => setRect(withEdgePercent(rect, edge, n, size))} />
              ))}
            </div>
          </fieldset>
          {isWholePhoto(rect, size) ? (
            <Banner tone="warning" title="This is almost the whole photo">
              It may include coworkers&apos; names and shifts. Crop to your own row if you can.
            </Banner>
          ) : null}
          {failed ? (
            <ErrorState
              title="The crop didn't work in this browser"
              message="Try a smaller crop or a screenshot of the roster, or type your shifts in instead."
              onRetry={cropNow}
            />
          ) : null}
          <Button onClick={cropNow} icon={<Icon name="check" size={18} />}>
            Use this crop
          </Button>
        </>
      ) : (
        <p className="text-sm text-ink-soft" role="status">
          Opening your photo…
        </p>
      )}
    </div>
  );
}

/** A percentage the student can type freely; applied as soon as it is a number. */
function PercentInput({ label, value, onCommit }: { label: string; value: number; onCommit: (n: number) => void }) {
  const [text, setText] = useState<string | null>(null);
  return (
    <CellInput
      label={label}
      type="number"
      inputMode="decimal"
      min={0}
      max={100}
      step={1}
      value={text ?? String(value)}
      onChange={(e) => {
        setText(e.target.value);
        if (e.target.value.trim() !== '' && Number.isFinite(Number(e.target.value))) onCommit(Number(e.target.value));
      }}
      onBlur={() => setText(null)}
    />
  );
}
