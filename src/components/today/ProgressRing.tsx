import type { CSSProperties, ReactNode } from 'react';

/** Stroke length to leave empty for a fraction of a ring with circumference `c`. */
export function ringOffset(fraction: number, c: number): number {
  return c * (1 - Math.min(1, Math.max(0, fraction)));
}

/**
 * A ring that fills to `fraction` (at empty, a dot marks where it starts, so it reads as a gauge), on the indigo band: yellow on a faint white track. It fills in
 * from empty when it first appears (instantly under reduced motion).
 */
export function ProgressRing({ fraction, label, children, size = 68 }: { fraction: number; label: string; children: ReactNode; size?: number }) {
  const stroke = 6;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div role="img" aria-label={label} className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg aria-hidden="true" width={size} height={size} className="absolute inset-0 -rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-white/25" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          style={{ '--c': c, '--o': ringOffset(Math.max(fraction, 0.012), c) } as CSSProperties}
          className={`stroke-highlight [stroke-dasharray:var(--c)] [stroke-dashoffset:var(--o)] transition-[stroke-dashoffset] duration-[900ms] ease-[var(--ease-out)] starting:[stroke-dashoffset:var(--c)] motion-reduce:transition-none`}
        />
      </svg>
      <span aria-hidden="true" className="relative text-center leading-none">{children}</span>
    </div>
  );
}
