import { formatHours } from '../../lib/format';
import { MAX_SHORT_NIGHTS, type Offer } from '../../logic';
import { addDays } from '../../logic/time';
import { Button } from '../ui';
import { offerText } from './rescueText';

function Row({ offer, tz, onToggle }: { offer: Offer; tz: string; onToggle: () => void }) {
  const text = offerText(offer, tz);
  return (
    <li>
      <label className="flex min-h-12 cursor-pointer items-center gap-3 py-2">
        <input type="checkbox" checked={offer.state === 'confirmed'} onChange={onToggle} className="size-5 shrink-0 accent-brand-700" />
        <span className="min-w-0 flex-1 text-sm">
          <span className="block font-bold text-ink">{text.title}</span>
          <span className="block text-ink-muted">{text.detail}</span>
        </span>
        <span className="nums shrink-0 text-sm font-bold text-ink-soft">{offer.addsH ? `+${formatHours(offer.addsH)}` : ''}</span>
      </label>
    </li>
  );
}

/**
 * Ways to get more study time. Suggested ones come first (plans, then free time, classes and sleep);
 * every other time can be chosen too. Only ticked ones are ever used.
 */
export function MakeRoom({ offers, shortH, shortIfSuggestedH, tz, onToggle, onUseSuggested }: { offers: Offer[]; shortH: number; shortIfSuggestedH: number; tz: string; onToggle: (id: string) => void; onUseSuggested: () => void }) {
  const main = offers.filter((o) => o.state !== 'other');
  const others = offers.filter((o) => o.state === 'other');
  const suggested = offers.some((o) => o.state === 'suggested');
  const used = offers.filter((o) => o.state === 'confirmed').length;
  const nights = new Set(offers.filter((o) => o.kind === 'sleep' && o.state === 'confirmed').map((o) => o.date));
  const tooMany = [...nights].some((d) => Array.from({ length: MAX_SHORT_NIGHTS }, (_, i) => addDays(d, i + 1)).every((next) => nights.has(next)));
  const list = (items: Offer[]) => (
    <ul className="divide-y divide-line">
      {items.map((o) => (
        <Row key={o.id} offer={o} tz={tz} onToggle={() => onToggle(o.id)} />
      ))}
    </ul>
  );
  return (
    <details open={tooMany || undefined} aria-label="Make room" className="rounded-panel border border-line bg-paper-raised px-4 py-2">
      <summary className="flex min-h-10 cursor-pointer items-center gap-2 text-base font-extrabold text-ink">
        Make room
        <span className="text-sm font-semibold text-ink-muted">{used ? `${used} extra time${used === 1 ? '' : 's'} in use` : suggested ? 'Ways to fit more in' : ''}</span>
      </summary>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-ink-muted">
          {suggested ? (shortIfSuggestedH ? `With everything suggested, ${formatHours(shortIfSuggestedH)} would still not fit.` : 'With everything suggested, it all fits.') : shortH ? 'Nothing more is suggested.' : 'Ticked times are used for study.'}
        </p>
        {suggested ? <Button size="sm" onClick={onUseSuggested}>Use all suggested</Button> : null}
      </div>
      {tooMany ? <p role="alert" className="mt-2 rounded-card bg-highlight-soft px-3 py-2 text-sm font-bold text-ink">More than {MAX_SHORT_NIGHTS} short nights in a row is hard to keep up.</p> : null}
      <div className="mt-1">{list(main)}</div>
      {others.length ? (
        <details className="border-t border-line pt-2">
          <summary className="min-h-10 cursor-pointer text-sm font-bold text-brand-800">Other times you could use ({others.length})</summary>
          {list(others)}
        </details>
      ) : null}
    </details>
  );
}
