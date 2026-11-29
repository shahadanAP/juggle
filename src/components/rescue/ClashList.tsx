import type { Clash, ClashChoice } from '../../logic';
import { Button, Icon } from '../ui';
import { clashText } from './rescueText';

/** Each clash with the suggested way out. Nothing is given up until the student confirms it. */
export function ClashList({ clashes, tz, onChoose, onConfirmAll }: { clashes: Clash[]; tz: string; onChoose: (id: string, choice: ClashChoice | null) => void; onConfirmAll: () => void }) {
  const waiting = clashes.filter((c) => !c.choice).length;
  // Open while something needs an answer; folded away once it is all settled.
  return (
    <details key={waiting ? 'open' : 'done'} open={waiting > 0} aria-label="Clashes" className="rounded-panel border border-line bg-paper-raised px-4 py-2">
      <summary className="flex min-h-10 cursor-pointer items-center gap-2 text-base font-extrabold text-ink">
        {waiting ? `${waiting} clash${waiting === 1 ? '' : 'es'} to confirm` : `${clashes.length} clash${clashes.length === 1 ? '' : 'es'} settled`}
      </summary>
      {waiting > 1 ? <Button size="sm" variant="secondary" onClick={onConfirmAll}>Confirm all</Button> : null}
      <ul className="mt-2 divide-y divide-line">
        {clashes.map((c) => {
          const text = clashText(c, tz);
          return (
            <li key={c.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="min-w-0 text-sm">
                <span className="flex items-center gap-1.5 font-bold text-ink">
                  {c.choice ? <Icon name="check-circle" size={16} className="shrink-0 text-brand-700" /> : null}
                  {text.title}
                </span>
                <span className="block text-ink-muted">{text.detail}</span>
              </p>
              <div className="flex shrink-0 flex-wrap gap-2">
                {c.choice ? (
                  <Button size="sm" variant="ghost" onClick={() => onChoose(c.id, null)}>Change</Button>
                ) : (
                  <>
                    <Button size="sm" onClick={() => onChoose(c.id, 'accept')}>Confirm</Button>
                    {c.canSwap ? <Button size="sm" variant="secondary" onClick={() => onChoose(c.id, 'swap')}>{text.swap}</Button> : null}
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </details>
  );
}
