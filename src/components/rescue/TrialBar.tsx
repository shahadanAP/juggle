import { useApp } from '../../lib/appState';
import { formatHours } from '../../lib/format';
import { Icon } from '../ui';

/**
 * Shown after the student confirms changes and they go on the calendar: what changed, and an Undo
 * that restores exactly what was there before. It stays until dismissed.
 */
export function TrialBar({ what, shortH, lostH, onKeep, onRevert }: { what: string[]; shortH: number; lostH: number; onKeep: () => void; onRevert: () => void }) {
  const { mode, saveStatus, retrySave } = useApp();
  const unsaved = saveStatus === 'error';
  const cost = lostH >= 0.25 ? `${formatHours(lostH)} more work no longer fits before it’s due because of this.` : 'This change doesn’t leave any work without time.';
  const backlog = shortH > 0 ? ` ${formatHours(shortH)} in all still has no time; it’s listed as not planned.` : '';
  return (
    <div role="region" aria-label="New plan" className="fixed inset-x-3 top-16 z-440 mx-auto max-w-xl xl:right-[calc(0.75rem+var(--chat-dock,0px))] rounded-panel border border-brand-300 bg-paper-raised p-3 shadow-float sm:top-20 lg:top-auto lg:bottom-[calc(1.5rem+var(--call-space,0px))]">
      <div className="flex items-start gap-3">
        <Icon name="calendar" size={18} className="mt-0.5 shrink-0 text-brand-700" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-extrabold text-ink">{unsaved ? 'On this screen, but not saved yet' : mode === 'signedIn' && saveStatus === 'saved' ? 'Saved to your calendar' : 'On your calendar'}</p>
          {what.length ? (
            <ul className="mt-1 max-h-40 space-y-0.5 overflow-y-auto text-xs text-ink-soft" data-lenis-prevent>
              {/* In full: where something moved is at the end of its line. */}
              {what.slice(0, 7).map((line) => (
                <li key={line}>{line}</li>
              ))}
              {what.length > 7 ? <li>and {what.length - 7} more</li> : null}
            </ul>
          ) : null}
          <p className={`mt-1 text-xs font-semibold ${lostH >= 0.25 ? 'text-ink' : 'text-ink-muted'}`}>{cost}{backlog}</p>
        </div>
      </div>
      <div className="mt-2 flex justify-end gap-2">
        {unsaved ? <button type="button" onClick={retrySave} className="mr-auto min-h-10 rounded-full border border-line-strong px-4 text-sm font-bold text-ink hover:bg-paper-sunk focus-visible:outline-2 focus-visible:outline-brand-700">Try saving again</button> : null}
        <button type="button" onClick={onRevert} className="min-h-10 rounded-full px-4 text-sm font-bold text-ink hover:bg-paper-sunk focus-visible:outline-2 focus-visible:outline-brand-700">Undo</button>
        <button type="button" onClick={onKeep} className="min-h-10 rounded-full bg-brand-700 px-4 text-sm font-bold text-white hover:bg-brand-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700">Done</button>
      </div>
    </div>
  );
}
