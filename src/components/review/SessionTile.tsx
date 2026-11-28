import { useId } from 'react';
import { formatDate, formatTimeRange } from '../../lib/format';
import type { PlanBlock } from '../../types';
import { Icon } from '../ui';
import { ANSWERS, type ReviewAnswer } from './reviewModel';

/** The tile's look for each answer; the word under the buttons says it too. */
const LOOK: Record<ReviewAnswer, string> = {
  done: 'border-brand-600 bg-brand-100',
  partial: 'border-brand-300 bg-brand-50',
  skipped: 'border-line-strong bg-paper-sunk',
};

/** One study session: when it was, and three buttons for what happened. Read-only once reviewed. */
export function SessionTile({
  block,
  tz,
  value,
  onChange,
}: {
  block: PlanBlock;
  tz: string;
  value: ReviewAnswer | undefined;
  /** Absent for a saved review. */
  onChange?: (value: ReviewAnswer) => void;
}) {
  const name = useId();
  const word = ANSWERS.find((a) => a.value === value)?.label ?? 'Not answered';
  return (
    <fieldset className={`min-w-0 rounded-card border-2 px-1.5 py-1 ${value ? LOOK[value] : 'border-dashed border-line-strong bg-paper-raised'}`}>
      <legend className="nums float-left w-full text-xs leading-snug text-ink">
        <span className="sr-only">{block.title}, </span>
        <span className="block font-bold">{formatDate(block.start, tz)}</span>
        <span className="block truncate text-ink-soft">{formatTimeRange(block.start, block.end, tz)}</span>
      </legend>
      {onChange ? (
        <div className="clear-both grid grid-cols-3 gap-1 pt-1">
          {ANSWERS.map((a) => (
            <label
              key={a.value}
              title={a.label}
              className={`pressable grid min-h-9 cursor-pointer place-items-center rounded-control border has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-brand-700 ${
                value === a.value ? 'border-brand-700 bg-brand-700 text-white' : 'border-line bg-paper-raised text-ink-soft hover:border-brand-600 hover:text-ink'
              }`}
            >
              <input type="radio" name={name} value={a.value} checked={value === a.value} onChange={() => onChange(a.value)} className="sr-only" />
              <Icon name={a.icon} size={16} strokeWidth={2.4} />
              <span className="sr-only">{a.label}</span>
            </label>
          ))}
        </div>
      ) : null}
      <p aria-hidden={onChange ? true : undefined} className={`clear-both pt-0.5 text-center text-xs font-semibold ${value ? 'text-ink' : 'text-ink-muted'}`}>
        {word}
      </p>
    </fieldset>
  );
}
