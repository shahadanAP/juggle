import { lazy, useState, type ComponentType } from 'react';

/** A component whose code loads on demand, and can be fetched early with `preload()`. */
export interface Preloadable<P extends object> {
  (props: P): React.JSX.Element;
  preload: () => Promise<void>;
}

/**
 * Like React.lazy, but once the code has been fetched (ahead of time, see `preload`) the component
 * draws straight away, exactly as if it had been imported normally: no Suspense fallback, not even
 * for a frame. Until then it behaves like React.lazy and shows the nearest Suspense fallback.
 */
export function preloadable<P extends object>(load: () => Promise<ComponentType<P>>): Preloadable<P> {
  let loaded: ComponentType<P> | null = null;
  let pending: Promise<void> | null = null;
  const preload = () =>
    (pending ??= load().then(
      (component) => {
        loaded = component;
      },
      (error: unknown) => {
        // A failed early fetch (offline, say) is tried again when the component is really needed.
        pending = null;
        throw error;
      },
    ));
  const Lazy = lazy(() => preload().then(() => ({ default: loaded as ComponentType<P> })));

  function Preloaded(props: P) {
    // Chosen once per mount, so the element never swaps from the lazy wrapper to the loaded
    // component (that would remount it and lose its state).
    const [Component] = useState<ComponentType<P>>(() => loaded ?? Lazy);
    return <Component {...props} />;
  }
  return Object.assign(Preloaded, { preload });
}

/** Runs `task` when the browser has nothing better to do (or after `timeout` ms at the latest). */
export function whenIdle(task: () => void, timeout = 2000): () => void {
  if (typeof window.requestIdleCallback === 'function') {
    const id = window.requestIdleCallback(task, { timeout });
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(task, Math.min(timeout, 1200));
  return () => window.clearTimeout(id);
}
