import { Button, Icon } from '../ui';

/**
 * The check-in, asked next to the sessions it is about: only when one has ended (or is ending) without an
 * answer. One quiet card; the answers themselves open in place.
 */
export function CheckInPrompt({ titles, again, onStart }: { titles: string[]; again: boolean; onStart: () => void }) {
  const [first] = titles;
  return (
    <div className="mb-6 flex flex-wrap items-center gap-3 rounded-card border border-brand-200 bg-brand-50 p-3.5">
      <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-paper-raised text-brand-700">
        <Icon name="check-circle" size={20} />
      </span>
      <p className="min-w-40 flex-1 text-sm text-ink">
        <span className="block font-bold">{titles.length === 1 ? 'How did it go?' : `${titles.length} sessions to check in`}</span>
        <span className="block truncate text-ink-soft">{titles.length === 1 ? first : titles.join(', ')}</span>
      </p>
      <Button size="sm" variant="secondary" onClick={onStart}>
        {again ? 'Check in the rest' : 'Check in'}
      </Button>
    </div>
  );
}
