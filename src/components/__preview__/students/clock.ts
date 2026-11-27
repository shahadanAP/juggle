// PREVIEW ONLY: moves this page's clock to a chosen moment (Calgary time); it keeps ticking from there.
import { DateTime } from 'luxon';

export function shiftClock(at: string) {
  const RealDate = Date;
  const offset = DateTime.fromISO(at, { zone: 'America/Edmonton' }).toMillis() - RealDate.now();
  window.Date = class extends RealDate {
    constructor(...args: unknown[]) {
      super(...((args.length ? args : [RealDate.now() + offset]) as [number]));
    }
    static now() {
      return RealDate.now() + offset;
    }
  } as DateConstructor;
}
