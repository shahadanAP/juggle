import { useId, type ReactNode } from 'react';
import { Icon } from '../ui';

export interface ChoiceRowProps<T extends string> {
  /** What the answer is about (the group's accessible name). */
  legend: ReactNode;
  options: { value: T; label: string }[];
  value: T | undefined;
  onChange: (value: T) => void;
  error?: string;
}

/** One question with a few side-by-side radio answers (44 px targets; the radio dot shows the choice, not just colour). */
export function ChoiceRow<T extends string>({ legend, options, value, onChange, error }: ChoiceRowProps<T>) {
  const name = useId();
  const errorId = `${name}-error`;
  return (
    <fieldset className="min-w-0" aria-describedby={error ? errorId : undefined}>
      <legend className="mb-1.5 w-full text-sm text-ink">{legend}</legend>
      <div className="grid grid-cols-3 gap-1.5">
        {options.map((o) => {
          const on = value === o.value;
          return (
            <label
              key={o.value}
              className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-control border px-2 text-sm leading-tight font-medium transition-colors sm:px-3 ${
                on ? 'border-brand-700 bg-brand-50 text-brand-900' : 'border-line-strong bg-paper-raised text-ink-soft hover:bg-paper-sunk'
              }`}
            >
              <input
                type="radio"
                name={name}
                value={o.value}
                checked={on}
                aria-invalid={error ? true : undefined}
                onChange={() => onChange(o.value)}
                className="h-4 w-4 shrink-0 accent-brand-700"
              />
              {o.label}
            </label>
          );
        })}
      </div>
      {error ? (
        <p id={errorId} className="mt-1.5 flex items-start gap-1.5 text-sm font-medium text-over">
          <Icon name="alert" size={16} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </p>
      ) : null}
    </fieldset>
  );
}
