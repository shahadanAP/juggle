import { useCallback, useEffect, useState } from 'react';

/** True when the user asked the system for less motion. Safe on the server and in tests. */
export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Becomes true the first time the element scrolls into view, and stays true.
 * Returns a callback ref, so an element that only renders later (after a `return null`) is still observed.
 * Any visible pixel counts (threshold 0), so very tall elements can't stay hidden.
 * Without IntersectionObserver (old browsers, tests) or with reduced motion it is true at once.
 */
export function useInView<T extends Element>(options: { rootMargin?: string } = {}) {
  const [el, setEl] = useState<T | null>(null);
  const [inView, setInView] = useState(() => typeof IntersectionObserver === 'undefined' || prefersReducedMotion());
  const { rootMargin = '0px 0px -8% 0px' } = options;
  const ref = useCallback((node: T | null) => setEl(node), []);

  useEffect(() => {
    if (inView || !el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInView(true);
          io.disconnect();
        }
      },
      { rootMargin, threshold: 0 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [el, inView, rootMargin]);

  return [ref, inView] as const;
}

/**
 * Reduced-motion preference as a hook that follows changes, and is safe where `matchMedia` is
 * missing (old browsers, tests), unlike Motion's own `useReducedMotion`.
 */
export function useReducedMotionSafe(): boolean {
  const [reduce, setReduce] = useState(prefersReducedMotion);
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => setReduce(mq.matches);
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);
  return reduce;
}
