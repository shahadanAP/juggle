import { useEffect, useState } from 'react';
import { prefersReducedMotion } from './useInView';

const PIECES = [
  { x: -46, y: -38, c: 'var(--color-highlight)', s: 9 },
  { x: 40, y: -44, c: 'var(--color-brand-600)', s: 8 },
  { x: -58, y: 4, c: 'var(--color-course-coral-fg)', s: 7 },
  { x: 58, y: -6, c: 'var(--color-highlight)', s: 7 },
  { x: -24, y: -58, c: 'var(--color-course-sky-fg)', s: 6 },
  { x: 22, y: -60, c: 'var(--color-course-teal-fg)', s: 6 },
  { x: -36, y: 30, c: 'var(--color-brand-600)', s: 5 },
  { x: 38, y: 28, c: 'var(--color-course-lilac-fg)', s: 5 },
];

/**
 * A small, one-off burst of juggling balls behind a success message. Bump `burst` (e.g. a counter)
 * to play it again. Decorative only, never blocks input, and skipped with reduced motion.
 * Use it for earned moments: finishing setup, a check-in, an accepted plan. Not for routine saves.
 */
export function Celebrate({ burst, className = '' }: { burst: number; className?: string }) {
  const [key, setKey] = useState(0);
  useEffect(() => {
    if (burst > 0 && !prefersReducedMotion()) setKey(burst);
  }, [burst]);
  if (key === 0) return null;
  return (
    <span key={key} aria-hidden="true" className={`pointer-events-none absolute inset-0 overflow-visible ${className}`}>
      {PIECES.map((p, i) => (
        <span
          key={i}
          className="celebrate-piece absolute top-1/2 left-1/2 rounded-full"
          style={
            {
              width: p.s,
              height: p.s,
              background: p.c,
              '--dx': `${p.x}px`,
              '--dy': `${p.y}px`,
              animationDelay: `${i * 18}ms`,
            } as React.CSSProperties
          }
        />
      ))}
    </span>
  );
}
