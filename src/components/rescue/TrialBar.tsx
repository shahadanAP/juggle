import { formatHours } from '../../lib/format';
import { Icon } from '../ui';

/**
 * Shown after a change is put on the calendar, on every screen, until the student decides: the new
 * plan is a draft to look over, and going back restores exactly what was there before.
 */
export function TrialBar({ what, shortH, lostH, onKeep, onRevert }: { what: string[]; shortH: number; lostH: number; onKeep: () => void; onRevert: () => void }) {
  const cost = lostH >= 0.25 ? `${formatHours(lostH)} more work no longer fits before it’s due because of this. Go back to keep it.` : 'This change doesn’t leave any work without time.';
  const backlog = shortH > 0 ? ` ${formatHours(shortH)} in all still has no time; it’s listed as not planned.` : '';
  return (
    <div role="region" aria-label="New plan" className="fixed inset-x-3 top-16 z-440 mx-auto max-w-xl rounded-panel border border-brand-300 bg-paper-raised p-3 shadow-float sm:top-20 lg:top-auto lg:bottom-6">
      <div className="flex items-start gap-3">
        <Icon name="calendar" size={18} className="mt-0.5 shrink-0 text-brand-700" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-extrabold text-ink">This is the new plan. Keep it?</p>
          {what.length ? (
            <ul className="mt-1 space-y-0.5 text-xs text-ink-soft">
              {what.slice(0, 4).map((line) => (
                <li key={line} className="truncate">{line}</li>
              ))}
              {what.length > 4 ? <li>and {what.length - 4} more</li> : null}
            </ul>
          ) : null}
          <p className={`mt-1 text-xs font-semibold ${lostH >= 0.25 ? 'text-ink' : 'text-ink-muted'}`}>{cost}{backlog}</p>
        </div>
      </div>
      <div className="mt-2 flex justify-end gap-2">
        <button type="button" onClick={onRevert} className="min-h-10 rounded-full px-4 text-sm font-bold text-ink hover:bg-paper-sunk focus-visible:outline-2 focus-visible:outline-brand-700">Go back to before</button>
        <button type="button" onClick={onKeep} className="min-h-10 rounded-full bg-brand-700 px-4 text-sm font-bold text-white hover:bg-brand-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700">Keep it</button>
      </div>
    </div>
  );
}
