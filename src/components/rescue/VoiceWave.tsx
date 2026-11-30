// The voice wave: a soft, slow glow along the foot of the screen while a call is on, like light under
// water. It breathes when nobody is talking, swells with the voice, takes its shape from the voice's
// pitch bands, and turns from Juggle's violet to the student's teal as they take turns.
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { callActive, onCallChange, onVoiceFrame, type VoiceFrame } from './voiceLevel';

/** Drawn small and blurred large: the blur hides the pixels and keeps it cheap. */
const SCALE = 1 / 3;
const HEIGHT = 280;
const JUGGLE = ['#6366f1', '#a78bfa', '#38bdf8', '#f0abfc'];
const STUDENT = ['#14b8a6', '#38bdf8', '#34d399', '#818cf8'];

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mixColour = (a: string, b: string, k: number) => {
  const [x, y] = [rgb(a), rgb(b)];
  return x.map((v, i) => Math.round(v + (y[i] - v) * k));
};

export function VoiceWave() {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext('2d');
    if (!el || !ctx) return;
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    let shown = 0;
    let stop: (() => void) | null = null;
    let drift = 0;
    let quiet = 0;

    const size = () => {
      el.width = Math.max(1, Math.round(window.innerWidth * SCALE));
      el.height = Math.round(HEIGHT * SCALE);
    };

    const draw = (f: VoiceFrame) => {
      const level = Math.max(f.out, f.in * 0.9);
      quiet = f.active && level < 0.08 ? quiet + f.dt : 0;
      const visible = f.active && quiet < 5;
      shown += ((visible ? 1 : 0) - shown) * (1 - Math.exp(-f.dt / (visible ? 0.45 : 0.22)));
      // Time runs a little faster while someone talks, so the light seems to stir with the voice.
      if (!still.matches) drift += f.dt * (0.35 + level * 0.9);
      const { width: w, height: h } = el;
      ctx.clearRect(0, 0, w, h);
      el.style.opacity = String(quiet >= 5 ? 0 : shown * (0.55 + 0.45 * level));
      // Keep listening during the call, but leave no haze on the page after five quiet seconds.
      if (quiet >= 5) return;
      if (shown < 0.01 && !f.active) {
        stop?.();
        stop = null;
        return;
      }
      ctx.globalCompositeOperation = 'lighter';
      for (let layer = 0; layer < 4; layer++) {
        const band = f.who > 0.5 ? f.bands[layer] : f.in;
        // Rest: a low, slow breath. Speech: up to most of the height, shaped by its band.
        const breath = 0.16 + 0.05 * Math.sin(drift * 0.8 + layer * 1.7);
        const lift = breath + level * (0.35 + 0.45 * band);
        const centre = 0.5 + 0.32 * Math.sin(drift * (0.17 + layer * 0.06) + layer * 2.1);
        const spread = 0.22 + 0.1 * Math.sin(drift * 0.23 + layer);
        const [r, g, b] = mixColour(STUDENT[layer], JUGGLE[layer], f.who);
        const top = h * (1 - Math.min(0.95, lift));
        const fill = ctx.createLinearGradient(0, top, 0, h);
        fill.addColorStop(0, `rgba(${r},${g},${b},0)`);
        fill.addColorStop(0.45, `rgba(${r},${g},${b},${0.32 + 0.2 * level})`);
        fill.addColorStop(1, `rgba(${r},${g},${b},${0.75})`);
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.moveTo(0, h);
        const steps = 28;
        let prev = [0, h];
        for (let i = 0; i <= steps; i++) {
          const x = i / steps;
          // A soft hill that wanders, with two slow ripples on it.
          const hill = Math.exp(-((x - centre) ** 2) / (2 * spread * spread));
          const ripple = 0.55 + 0.25 * Math.sin(x * 7 + drift * (1.1 + layer * 0.3) + layer) + 0.2 * Math.sin(x * 13 - drift * 0.9 + layer * 2);
          const y = h - h * Math.min(0.95, lift) * (0.25 + 0.75 * hill) * ripple;
          const px = x * w;
          // Through the midpoints, so the edge stays smooth.
          ctx.quadraticCurveTo(prev[0], prev[1], (prev[0] + px) / 2, (prev[1] + y) / 2);
          prev = [px, y];
        }
        ctx.lineTo(w, prev[1]);
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
    };

    const start = () => {
      if (!stop) stop = onVoiceFrame(draw);
    };
    size();
    window.addEventListener('resize', size);
    const off = onCallChange((on) => on && start());
    if (callActive()) start();
    return () => {
      window.removeEventListener('resize', size);
      off();
      stop?.();
    };
  }, []);

  return createPortal(
    <canvas
      ref={canvas}
      aria-hidden="true"
      className="pointer-events-none fixed inset-x-0 z-[455] w-full opacity-0 blur-[26px] saturate-[1.15]"
      // Its lower edge sits below the screen, so the blur never shows a fading bottom.
      style={{ height: HEIGHT, bottom: -70, transform: 'translateZ(0)' }}
    />,
    document.body,
  );
}
