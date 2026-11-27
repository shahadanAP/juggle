import { useEffect, useState } from 'react';

const QUERY = '(min-width: 1024px)';
const match = () => (typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(QUERY).matches : false);

/** True on wide screens (Tailwind `lg`, 1024 px and up), where the whole week shows at once. */
export function useWide(): boolean {
  const [wide, setWide] = useState(match);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const list = window.matchMedia(QUERY);
    const update = () => setWide(list.matches);
    update();
    list.addEventListener?.('change', update);
    return () => list.removeEventListener?.('change', update);
  }, []);
  return wide;
}
