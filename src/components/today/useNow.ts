import { useEffect, useState } from 'react';
import { nowIso } from '../../lib/format';
import type { ISODateTime } from '../../types';

/** The current instant, refreshed every minute and when the tab comes back, so a card left open stays right. */
export function useNow(): ISODateTime {
  const [now, setNow] = useState(nowIso);
  useEffect(() => {
    const tick = () => setNow(nowIso());
    const timer = setInterval(tick, 60_000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);
  return now;
}
