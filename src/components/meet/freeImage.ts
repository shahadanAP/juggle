import { DateTime } from 'luxon';
import type { FreeShare } from '../../logic/meetup';

/**
 * Draws one person's free week as a calendar image, made to be dropped into a group chat: seven
 * day columns, hours down the side, free time as bright green blocks with their times written in,
 * and everything else plain grey. Nothing about what fills the busy time is drawn, so classes,
 * shifts and personal time all look the same.
 */
export const IMAGE = { width: 1200, fromHour: 8, toHour: 22, hourPx: 46, head: 150, dayHead: 56, gutter: 74, foot: 58, pad: 36 };

const COLOURS = {
  paper: '#ffffff',
  ink: '#16151f',
  muted: '#6b6a7a',
  line: '#e7e6ee',
  busy: '#f3f3f7',
  free: '#c9f2d8',
  freeEdge: '#16a34a',
  freeInk: '#0b5d2c',
  brand: '#4338ca',
};

const clock = (min: number) => {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${h % 12 === 0 ? 12 : h % 12}${m ? `:${String(m).padStart(2, '0')}` : ''}${h < 12 ? 'am' : 'pm'}`;
};

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

export function imageHeight(): number {
  return IMAGE.head + IMAGE.dayHead + (IMAGE.toHour - IMAGE.fromHour) * IMAGE.hourPx + IMAGE.foot;
}

/** Total free hours in the week, for the summary line. */
export function freeHours(share: FreeShare): number {
  return share.days.reduce((sum, day) => sum + day.reduce((s, [a, b]) => s + (b - a) / 60, 0), 0);
}

export function drawFreeWeek(canvas: HTMLCanvasElement, share: FreeShare, scale = 2): void {
  const W = IMAGE.width;
  const H = imageHeight();
  canvas.width = W * scale;
  canvas.height = H * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.scale(scale, scale);
  const font = (weight: number, size: number) => `${weight} ${size}px ui-sans-serif, -apple-system, "Segoe UI", Roboto, sans-serif`;

  ctx.fillStyle = COLOURS.paper;
  ctx.fillRect(0, 0, W, H);

  // Header: whose week, which week, how to read it.
  const monday = DateTime.fromISO(share.weekStart);
  const name = share.name.trim() || 'My';
  ctx.fillStyle = COLOURS.brand;
  roundRect(ctx, IMAGE.pad, 34, 10, 72, 5);
  ctx.fill();
  ctx.fillStyle = COLOURS.ink;
  ctx.font = font(800, 40);
  ctx.fillText(`${name}${name === 'My' ? '' : '’s'} free time`, IMAGE.pad + 26, 72);
  ctx.fillStyle = COLOURS.muted;
  ctx.font = font(500, 20);
  const hrs = Math.round(freeHours(share));
  ctx.fillText(
    `Week of ${monday.toFormat('LLL d')}–${monday.plus({ days: 6 }).toFormat('LLL d')} · ${hrs} free hours · times in ${share.tz.replace(/_/g, ' ')}`,
    IMAGE.pad + 26,
    104,
  );
  // Key, top right.
  const keyX = W - IMAGE.pad - 250;
  ctx.fillStyle = COLOURS.free;
  roundRect(ctx, keyX, 52, 26, 26, 6);
  ctx.fill();
  ctx.strokeStyle = COLOURS.freeEdge;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = COLOURS.ink;
  ctx.font = font(700, 18);
  ctx.fillText('Free', keyX + 36, 71);
  ctx.fillStyle = COLOURS.busy;
  roundRect(ctx, keyX + 100, 52, 26, 26, 6);
  ctx.fill();
  ctx.fillStyle = COLOURS.ink;
  ctx.fillText('Not free', keyX + 136, 71);

  // Grid.
  const top = IMAGE.head + IMAGE.dayHead;
  const left = IMAGE.pad + IMAGE.gutter;
  const colW = (W - left - IMAGE.pad) / 7;
  const hours = IMAGE.toHour - IMAGE.fromHour;
  const y = (min: number) => top + ((min - IMAGE.fromHour * 60) / 60) * IMAGE.hourPx;

  for (let d = 0; d < 7; d++) {
    const x = left + d * colW;
    const day = monday.plus({ days: d });
    const weekend = d >= 5;
    ctx.fillStyle = weekend ? COLOURS.muted : COLOURS.ink;
    ctx.font = font(700, 15);
    ctx.fillText(day.toFormat('ccc').toUpperCase(), x + 12, IMAGE.head + 22);
    ctx.font = font(800, 24);
    ctx.fillStyle = COLOURS.ink;
    ctx.fillText(day.toFormat('d'), x + 12, IMAGE.head + 48);
    // Busy background for the whole column, then free blocks on top.
    ctx.fillStyle = COLOURS.busy;
    roundRect(ctx, x + 4, top, colW - 8, hours * IMAGE.hourPx, 10);
    ctx.fill();
  }
  // Hour lines and labels.
  ctx.strokeStyle = COLOURS.line;
  ctx.lineWidth = 1;
  for (let h = 0; h <= hours; h++) {
    const yy = top + h * IMAGE.hourPx;
    ctx.beginPath();
    ctx.moveTo(left, yy + 0.5);
    ctx.lineTo(W - IMAGE.pad, yy + 0.5);
    ctx.stroke();
    if (h < hours || h === hours) {
      ctx.fillStyle = COLOURS.muted;
      ctx.font = font(600, 14);
      const label = clock((IMAGE.fromHour + h) * 60);
      ctx.fillText(label, IMAGE.pad, yy + 5);
    }
  }
  // Free windows.
  share.days.forEach((windows, d) => {
    const x = left + d * colW + 6;
    const w = colW - 12;
    for (const [a, b] of windows) {
      const from = Math.max(a, IMAGE.fromHour * 60);
      const to = Math.min(b, IMAGE.toHour * 60);
      if (to <= from) continue;
      const y0 = y(from) + 2;
      const h = y(to) - y(from) - 4;
      ctx.fillStyle = COLOURS.free;
      roundRect(ctx, x, y0, w, h, 9);
      ctx.fill();
      ctx.fillStyle = COLOURS.freeEdge;
      roundRect(ctx, x, y0, 5, h, 3);
      ctx.fill();
      if (h >= 26) {
        ctx.fillStyle = COLOURS.freeInk;
        ctx.font = font(800, 16);
        ctx.fillText(h >= 48 ? 'Free' : `${clock(from)}–${clock(to)}`, x + 14, y0 + 21);
        if (h >= 48) {
          ctx.font = font(600, 14);
          ctx.fillText(`${clock(from)}–${clock(to)}`, x + 14, y0 + 40);
        }
      }
    }
  });

  // Footer.
  ctx.fillStyle = COLOURS.muted;
  ctx.font = font(500, 15);
  ctx.fillText('Only free time is shown. Made with Juggle.', IMAGE.pad, H - 24);
}

/** The image as a PNG file, for download or sharing. */
export function freeWeekPng(share: FreeShare): Promise<Blob | null> {
  const canvas = document.createElement('canvas');
  drawFreeWeek(canvas, share);
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/png'));
}
