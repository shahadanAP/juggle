import { useEffect, useState } from 'react';

/** An element's width in px, kept up to date. `fallback` until it is measured (or where it can't be). */
export function useWidth(fallback: number): [(el: HTMLElement | null) => void, number] {
  const [el, setEl] = useState<HTMLElement | null>(null);
  const [width, setWidth] = useState(fallback);
  useEffect(() => {
    if (!el || typeof ResizeObserver === 'undefined') return;
    const watcher = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width > 0) setWidth(entry.contentRect.width);
    });
    watcher.observe(el);
    return () => watcher.disconnect();
  }, [el]);
  return [setEl, width];
}
