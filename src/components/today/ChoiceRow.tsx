import { useId, type ReactNode } from 'react';
import { Icon, type IconName } from '../ui';

/** How a chosen answer is coloured. Always shown with its icon and word, never colour alone. */
export type ChoiceTone = 'ok' | 'tight' | 'neutral';

export interface ChoiceRowProps<T extends string> {
  /** What the answer is about (the group's accessible name). */
  legend: ReactNode;
  options: { value: T; label: string; icon?: IconName; tone?: ChoiceTone }[];
  value: T | undefined;
  onChange: (value: T) => void;
  error?: string;
}

const CHOSEN: Record<ChoiceTone, string> = {
  ok: 'border-ok bg-ok-bg text-ok',
  tight: 'border-tight bg-tight-bg text-tight',
  neutral: 'border-ink-soft bg-paper-sunk text-ink',
};

/**
 * One question with a compact segmented row of answers (radio buttons underneath, so arrow keys
 * and screen readers work as usual). The chosen chip fills in and gets a tick badge, so the choice
 * shows by shape as well as colour.
 */
export function ChoiceRow<T extends string>({ legend, options, value, onChange, error }: ChoiceRowProps<T>) {
  const name = useId();
  const errorId = `${name}-error`;
  return (
    <fieldset className="min-w-0" aria-describedby={error ? errorId : undefined}>
      <legend className="mb-2 w-full text-sm text-ink">{legend}</legend>
      <div className="grid grid-cols-3 gap-1 rounded-[14px] bg-paper-sunk p-1">
        {options.map((o) => {
          const on = value === o.value;
          return (
            <label
              key={o.value}
              className={`pressable relative flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border-2 px-1.5 py-1.5 text-center text-sm leading-tight font-semibold has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand-700 ${
                on
                  ? `${CHOSEN[o.tone ?? 'neutral']} shadow-card`
                  : `border-transparent text-ink-soft hover:bg-paper-raised hover:text-ink ${error ? 'ring-1 ring-over-line' : ''}`
              }`}
            >
              <input
                type="radio"
                name={name}
                value={o.value}
                checked={on}
                aria-invalid={error ? true : undefined}
                onChange={() => onChange(o.value)}
                className="sr-only"
              />
              {o.icon ? <Icon name={o.icon} size={17} className="shrink-0" /> : null}
              <span>{o.label}</span>
              {on ? (
                <span
                  aria-hidden="true"
                  className="absolute -top-2 -right-2 inline-flex h-5 w-5 items-center justify-center rounded-full bg-brand-700 text-white shadow-card"
                >
                  <Icon name="check" size={12} strokeWidth={3} />
                </span>
              ) : null}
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
