// The call as a small sound wave, like the level meter in a music mixer: it moves with whoever is
// talking, violet for Juggle and teal for the student, and ripples gently while it listens.
import { useEffect, useRef } from 'react';
import { onVoiceFrame } from './voiceLevel';

const BAR = 3;
const GAP = 3;
const JUGGLE = ['#818cf8', '#c084fc', '#f0abfc'];
const STUDENT = ['#2dd4bf', '#38bdf8', '#818cf8'];

export function Waveform({ className }: { className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext('2d');
    if (!el || !ctx) return;
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    return onVoiceFrame((f) => {
      const ratio = window.devicePixelRatio || 1;
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (!w || !h) return;
      if (el.width !== Math.round(w * ratio) || el.height !== Math.round(h * ratio)) {
        el.width = Math.round(w * ratio);
        el.height = Math.round(h * ratio);
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const level = Math.max(f.out, f.in);
      const juggle = f.who > 0.5;
      const colours = ctx.createLinearGradient(0, 0, w, 0);
      (juggle ? JUGGLE : STUDENT).forEach((c, i) => colours.addColorStop(i / 2, c));
      ctx.fillStyle = colours;
      const count = Math.floor((w + GAP) / (BAR + GAP));
      const start = (w - count * (BAR + GAP) + GAP) / 2;
      const t = still?.matches ? 0 : f.t;
      for (let i = 0; i < count; i++) {
        // Tallest in the middle; Juggle's voice also shapes the bars by its pitch.
        const middle = Math.sin((Math.PI * (i + 0.5)) / count);
        const pitch = juggle ? 0.45 + 0.55 * f.bands[i % 4] : 1;
        const ripple = Math.abs(Math.sin(t * 8 + i * 0.8) * 0.65 + Math.sin(t * 3.3 - i * 0.35) * 0.35);
        const lift = 0.08 + 0.06 * (1 + Math.sin(t * 2.4 + i * 0.45)) + level * pitch * (0.35 + 0.9 * ripple);
        const tall = Math.max(BAR, h * Math.min(1, lift * (0.35 + 0.65 * middle)));
        ctx.beginPath();
        ctx.roundRect?.(start + i * (BAR + GAP), (h - tall) / 2, BAR, tall, BAR / 2);
        ctx.fill();
      }
    });
  }, []);

  return <canvas ref={canvas} aria-hidden="true" className={className} />;
}
