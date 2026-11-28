import { useEffect, useLayoutEffect, useState, type RefObject } from 'react';

const useMeasure = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/** Distance from the top of the page, ignoring transforms (a screen's entry animation moves it briefly). */
function pageTop(el: HTMLElement): number {
  let y = 0;
  for (let node: HTMLElement | null = el; node; node = node.offsetParent as HTMLElement | null) y += node.offsetTop;
  return y;
}

/**
 * The height left on the screen below `ref`, between `min` and `max`, so the week can be drawn to
 * fit without scrolling. Measured again when the window or the content above changes.
 */
export function useFitHeight(ref: RefObject<HTMLElement | null>, { gap, min, max }: { gap: number; min: number; max: number }): number {
  const [height, setHeight] = useState(min);
  useMeasure(() => {
    function measure() {
      const el = ref.current;
      if (el) setHeight(Math.max(min, Math.min(max, Math.floor(window.innerHeight - pageTop(el) - gap))));
    }
    measure();
    window.addEventListener('resize', measure);
    const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    watch?.observe(document.body);
    return () => {
      window.removeEventListener('resize', measure);
      watch?.disconnect();
    };
  }, [ref, gap, min, max]);
  return height;
}
