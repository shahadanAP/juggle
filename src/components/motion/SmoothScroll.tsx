import Lenis from 'lenis';
import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { prefersReducedMotion } from './useInView';

let instance: Lenis | null = null;

/** True while a sheet or dialog has locked the page (the page itself must not scroll then). */
function pageLocked(): boolean {
  return document.body.style.overflow === 'hidden' || document.querySelector('[aria-modal="true"]') !== null;
}

/** Scrolls the page, smoothly when Lenis runs (and the visitor hasn't asked for less motion). */
export function scrollToTarget(target: HTMLElement | number, opts: { offset?: number; immediate?: boolean } = {}) {
  const offset = opts.offset ?? -88;
  if (instance) {
    instance.scrollTo(target, { offset, immediate: opts.immediate, duration: 1.1 });
    return;
  }
  const y = typeof target === 'number' ? target : target.getBoundingClientRect().top + window.scrollY + offset;
  window.scrollTo({ top: y, behavior: opts.immediate || prefersReducedMotion() ? 'auto' : 'smooth' });
}

/**
 * Smooth, weighted wheel scrolling for the whole app (Lenis). Touch scrolling stays native, so
 * phones keep their own physics. It's off under reduced motion, steps aside while a sheet is
 * open, and lets nested scroll areas (sheets, the pipeline board) scroll on their own.
 *
 * Also owns "where the page sits after navigating": the top for a new screen, or the #anchor.
 */
export function SmoothScroll() {
  const { pathname, hash } = useLocation();
  const first = useRef(true);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function' || prefersReducedMotion() || typeof requestAnimationFrame !== 'function') return;
    const lenis = new Lenis({
      lerp: 0.11,
      wheelMultiplier: 0.95,
      autoRaf: true,
      anchors: { offset: -88 },
      allowNestedScroll: true,
      stopInertiaOnNavigate: true,
      prevent: (node) => node.closest?.('[role="dialog"], [data-lenis-prevent]') != null,
      virtualScroll: () => !pageLocked(),
    });
    instance = lenis;
    return () => {
      lenis.destroy();
      if (instance === lenis) instance = null;
    };
  }, []);

  useEffect(() => {
    const isFirst = first.current;
    first.current = false;
    if (!hash) {
      if (!isFirst) scrollToTarget(0, { immediate: true, offset: 0 });
      return;
    }
    // Wait a frame or two for the screen (and lazy pieces) to render, then glide to the anchor.
    let tries = 0;
    let timer = 0;
    const seek = () => {
      const el = document.getElementById(decodeURIComponent(hash.slice(1)));
      if (el) scrollToTarget(el);
      else if (tries++ < 20) timer = window.setTimeout(seek, 60);
    };
    timer = window.setTimeout(seek, 60);
    return () => window.clearTimeout(timer);
  }, [pathname, hash]);

  return null;
}
