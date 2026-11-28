import { Icon, type IconName } from '../ui';

export interface Answer<T> {
  value: T;
  label: string;
  icon?: IconName;
}

/** Big answers, one tap each. The chosen one is filled and ticked. */
export function AnswerButtons<T extends string | number>({
  label,
  options,
  value,
  onAnswer,
  compact = false,
}: {
  /** The group's accessible name: the question it answers. */
  label: string;
  options: readonly Answer<T>[];
  value: T | undefined;
  onAnswer: (value: T) => void;
  /** Settings-sized: one 44 px row instead of big answer tiles. */
  compact?: boolean;
}) {
  return (
    <div role="group" aria-label={label} className={`grid gap-2 sm:gap-3 ${options.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
      {options.map((o) => {
        const on = value === o.value;
        return (
          <button
            key={String(o.value)}
            type="button"
            aria-pressed={on}
            onClick={() => onAnswer(o.value)}
            className={`pressable relative flex flex-col items-center justify-center gap-1.5 rounded-card border-2 px-2 text-center leading-tight font-bold ${compact ? 'min-h-11 py-2 text-sm' : 'min-h-20 py-3 text-base'} ${
              on ? 'border-brand-700 bg-brand-700 text-white shadow-card' : 'border-line bg-paper-raised text-ink hover:border-brand-600 hover:bg-brand-50'
            }`}
          >
            {o.icon ? <Icon name={o.icon} size={24} strokeWidth={2.4} /> : null}
            {o.label}
            {on ? (
              <span aria-hidden="true" className={`absolute ${compact ? 'top-1/2 right-2 -translate-y-1/2' : 'top-1.5 right-1.5'}`}>
                <Icon name="check-circle" size={compact ? 14 : 16} />
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
