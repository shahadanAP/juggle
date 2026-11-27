import type { CSSProperties, ReactNode } from 'react';
import { ringOffset } from './dayPlan';

const BOX = 68;
const STROKE = 6;

/**
 * A ring that fills to `fraction`, on the indigo band: yellow on a faint white track. 56 px on a
 * phone, 68 px from `sm`. It fills in from empty when it first appears (instantly under reduced motion).
 */
export function ProgressRing({ fraction, label, children }: { fraction: number; label: string; children: ReactNode }) {
  const r = (BOX - STROKE) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div role="img" aria-label={label} className="relative grid size-14 shrink-0 place-items-center sm:size-[68px]">
      <svg aria-hidden="true" viewBox={`0 0 ${BOX} ${BOX}`} className="absolute inset-0 size-full -rotate-90">
        <circle cx={BOX / 2} cy={BOX / 2} r={r} fill="none" strokeWidth={STROKE} className="stroke-white/25" />
        {fraction > 0 ? (
          <circle
            cx={BOX / 2}
            cy={BOX / 2}
            r={r}
            fill="none"
            strokeWidth={STROKE}
            strokeLinecap="round"
            style={{ '--c': c, '--o': ringOffset(fraction, c) } as CSSProperties}
            className="stroke-highlight [stroke-dasharray:var(--c)] [stroke-dashoffset:var(--o)] transition-[stroke-dashoffset] duration-[900ms] ease-[var(--ease-out)] starting:[stroke-dashoffset:var(--c)] motion-reduce:transition-none"
          />
        ) : null}
      </svg>
      <span aria-hidden="true" className="relative text-center leading-none">{children}</span>
    </div>
  );
}
