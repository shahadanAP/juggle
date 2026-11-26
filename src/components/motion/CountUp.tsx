import { useEffect, useRef, useState } from 'react';
import { prefersReducedMotion, useInView } from './useInView';

/**
 * A number that counts up from 0 the first time it scrolls into view (about 0.9 s, easing out).
 * Later changes glide from the number on screen to the new one, so a value never drops back to 0.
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
  const current = useRef(shown);
  current.current = shown;

  useEffect(() => {
    if (!animate) {
      setShown(value);
      return;
    }
    if (!inView) return;
    const from = current.current;
    if (from === value) return;
    let frame = 0;
    const start = performance.now();
    const length = from === 0 ? duration : Math.min(duration, 500);
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / length);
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
