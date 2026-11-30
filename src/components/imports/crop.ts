/**
 * Crop geometry and export for roster photos. Rects are in the photo's own pixels.
 * The export is always a re-encoded JPEG of the crop only, small enough for the roster endpoint.
 */

export interface Size {
  w: number;
  h: number;
}

export interface Rect extends Size {
  x: number;
  y: number;
}

export type Corner = 'nw' | 'ne' | 'sw' | 'se';
export const CORNERS: { corner: Corner; label: string }[] = [
  { corner: 'nw', label: 'top left' },
  { corner: 'ne', label: 'top right' },
  { corner: 'sw', label: 'bottom left' },
  { corner: 'se', label: 'bottom right' },
];

/** The endpoint takes base64 under 3 MB; stay a little below. */
export const MAX_BASE64_CHARS = 2_900_000;
/** Plenty to read a row of text; the crop is never enlarged. */
const MAX_SIDE = 2200;

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(Math.max(n, lo), hi);
}

/** Smallest crop side: 2% of the photo, at least 8 px (and never more than the photo). */
function minSide(side: number): number {
  return Math.min(side, Math.max(8, side * 0.02));
}

/** The rect kept inside the photo and not too small. */
export function clampRect(r: Rect, size: Size): Rect {
  const w = clamp(r.w, minSide(size.w), size.w);
  const h = clamp(r.h, minSide(size.h), size.h);
  return { x: clamp(r.x, 0, size.w - w), y: clamp(r.y, 0, size.h - h), w, h };
}

/** A full-width band across the middle: the shape of one roster row. */
export function defaultRect(size: Size): Rect {
  return clampRect({ x: 0, y: size.h * 0.4, w: size.w, h: size.h * 0.2 }, size);
}

export function moveRect(r: Rect, dx: number, dy: number, size: Size): Rect {
  return clampRect({ ...r, x: r.x + dx, y: r.y + dy }, size);
}

/** Drags one corner; the opposite corner stays put. */
export function resizeRect(r: Rect, corner: Corner, dx: number, dy: number, size: Size): Rect {
  let left = r.x;
  let top = r.y;
  let right = r.x + r.w;
  let bottom = r.y + r.h;
  if (corner.endsWith('w')) left = clamp(left + dx, 0, right - minSide(size.w));
  else right = clamp(right + dx, left + minSide(size.w), size.w);
  if (corner.startsWith('n')) top = clamp(top + dy, 0, bottom - minSide(size.h));
  else bottom = clamp(bottom + dy, top + minSide(size.h), size.h);
  return clampRect({ x: left, y: top, w: right - left, h: bottom - top }, size);
}

export type Edge = 'left' | 'top' | 'width' | 'height';

/** A crop edge as a percentage of the photo, one decimal. */
export function edgePercent(r: Rect, edge: Edge, size: Size): number {
  const value = edge === 'left' ? r.x / size.w : edge === 'top' ? r.y / size.h : edge === 'width' ? r.w / size.w : r.h / size.h;
  return Math.round(value * 1000) / 10;
}

/** Sets one edge from a percentage (the numeric fields). */
export function withEdgePercent(r: Rect, edge: Edge, percent: number, size: Size): Rect {
  const p = clamp(percent, 0, 100) / 100;
  if (edge === 'left') return clampRect({ ...r, x: p * size.w }, size);
  if (edge === 'top') return clampRect({ ...r, y: p * size.h }, size);
  if (edge === 'width') return clampRect({ ...r, w: Math.min(p * size.w, size.w - r.x) }, size);
  return clampRect({ ...r, h: Math.min(p * size.h, size.h - r.y) }, size);
}

/** True when the crop is (almost) the whole photo, so coworkers' rows may be in it. */
export function isWholePhoto(r: Rect, size: Size): boolean {
  return (r.w * r.h) / (size.w * size.h) > 0.9;
}

/** Arrow-key steps as [dx, dy] in photo pixels, or null for other keys. Shift moves further. */
export function arrowStep(key: string, big: boolean, size: Size): [number, number] | null {
  const f = big ? 0.05 : 0.01;
  if (key === 'ArrowLeft') return [-size.w * f, 0];
  if (key === 'ArrowRight') return [size.w * f, 0];
  if (key === 'ArrowUp') return [0, -size.h * f];
  if (key === 'ArrowDown') return [0, size.h * f];
  return null;
}

// ---------- export ----------

export interface CroppedImage {
  /** For the preview: exactly the bytes that are sent. */
  dataUrl: string;
  base64: string;
  mimeType: 'image/jpeg';
  /** Size of the image itself. */
  bytes: number;
}

/** Tries smaller encodings until the base64 fits. `encode(scale, quality)` returns base64. */
export function encodeUnder(maxChars: number, encode: (scale: number, quality: number) => string): string | null {
  for (const scale of [1, 0.75, 0.5, 0.35, 0.25]) {
    for (const quality of [0.9, 0.75, 0.6]) {
      const base64 = encode(scale, quality);
      if (base64.length > 0 && base64.length <= maxChars) return base64;
    }
  }
  return null;
}

/** Draws only the crop to a canvas and returns it as a JPEG under the limit. Throws when the browser can't. */
export function exportCrop(img: HTMLImageElement, rect: Rect, maxChars = MAX_BASE64_CHARS): CroppedImage {
  const fit = Math.min(1, MAX_SIDE / Math.max(rect.w, rect.h));
  const prefix = 'data:image/jpeg;base64,';
  // One canvas, drawn once per scale: trying a lower quality only re-encodes, it doesn't redraw the photo.
  const canvas = document.createElement('canvas');
  let drawnAt: number | null = null;
  const base64 = encodeUnder(maxChars, (scale, quality) => {
    if (drawnAt !== scale) {
      canvas.width = Math.max(1, Math.round(rect.w * fit * scale));
      canvas.height = Math.max(1, Math.round(rect.h * fit * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('canvas unavailable');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, rect.x, rect.y, rect.w, rect.h, 0, 0, canvas.width, canvas.height);
      drawnAt = scale;
    }
    const url = canvas.toDataURL('image/jpeg', quality);
    return url.startsWith(prefix) ? url.slice(prefix.length) : '';
  });
  // Safari caps the memory all canvases may hold: hand this one back now rather than at garbage collection.
  canvas.width = 0;
  canvas.height = 0;
  if (!base64) throw new Error('crop export failed');
  return { dataUrl: prefix + base64, base64, mimeType: 'image/jpeg', bytes: Math.floor((base64.length * 3) / 4) };
}

/** 2 400 000 → "2.3 MB", 81 920 → "80 KB". */
export function formatBytes(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
