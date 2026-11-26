import { useEffect, useState } from 'react';
import { prefersReducedMotion, useInView } from './useInView';

/**
 * A number that counts up to `value` the first time it scrolls into view (about 0.9 s, easing out).
 * Screen readers and tests always get the final value; without IntersectionObserver it shows at once.
 */
export function CountUp({
  value,
  format = (n) => String(Math.round(n)),
  duration = 900,
  className = '',
}: {
  value: number;
  format?: (n: number) => string;
  duration?: number;
  className?: string;
}) {
  const [ref, inView] = useInView<HTMLSpanElement>();
  const animate = typeof IntersectionObserver !== 'undefined' && !prefersReducedMotion();
  const [shown, setShown] = useState(animate ? 0 : value);

  useEffect(() => {
    if (!animate) {
      setShown(value);
      return;
    }
    if (!inView) return;
    let frame = 0;
    const start = performance.now();
    const from = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setShown(from + (value - from) * eased);
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [animate, inView, value, duration]);

  return (
    <span ref={ref} className={`nums ${className}`}>
      <span aria-hidden="true">{format(shown)}</span>
      <span className="sr-only">{format(value)}</span>
    </span>
  );
}
