import { useEffect, useState } from 'react';

const QUERY = '(min-width: 1024px)';
const match = (query: string) => (typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(query).matches : false);

/**
 * True on wide screens (Tailwind `lg`, 1024 px and up), where the whole week shows at once. Pass
 * another media query for a different break, e.g. `(min-width: 640px)` for `sm`.
 */
export function useWide(query: string = QUERY): boolean {
  const [wide, setWide] = useState(() => match(query));
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const list = window.matchMedia(query);
    const update = () => setWide(list.matches);
    update();
    list.addEventListener?.('change', update);
    return () => list.removeEventListener?.('change', update);
  }, [query]);
  return wide;
}
