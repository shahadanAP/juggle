import type { ReactNode } from 'react';
import { Icon, type IconName } from '../ui';

/** A big card that answers a question with one tap: an icon, a few words, and a line of detail. */
export function ChoiceCard({
  icon,
  title,
  description,
  selected = false,
  badge,
  disabled = false,
  onClick,
}: {
  icon: IconName;
  title: string;
  description?: ReactNode;
  /** For a card in a group where one is chosen. Leave out for a card that just goes somewhere. */
  selected?: boolean;
  /** A few words, like "Fastest". */
  badge?: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={selected}
      onClick={onClick}
      className={`pressable relative flex h-full w-full items-start gap-3 rounded-card border-2 p-4 text-left disabled:opacity-60 ${
        selected ? 'border-brand-700 bg-brand-50' : 'border-line bg-paper-raised hover:border-brand-600'
      }`}
    >
      <span aria-hidden="true" className={`grid size-10 shrink-0 place-items-center rounded-full ${selected ? 'bg-brand-700 text-white' : 'bg-brand-50 text-brand-700'}`}>
        <Icon name={selected ? 'check' : icon} size={20} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-display text-base font-extrabold text-ink">
          {title}
          {badge ? <span className="rounded-full bg-brand-100 px-2 py-0.5 text-[11px] font-bold text-brand-800">{badge}</span> : null}
        </span>
        {description ? <span className="mt-0.5 block text-sm text-ink-soft">{description}</span> : null}
      </span>
    </button>
  );
}
