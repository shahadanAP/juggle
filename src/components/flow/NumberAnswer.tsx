import { useId } from 'react';

/** A big number with − and + beside it, for "how many hours?" and "what mark?". */
export function NumberAnswer({
  label,
  value,
  unit,
  step,
  max,
  error,
  placeholder,
  disabled,
  onChange,
}: {
  /** The field's accessible name. */
  label: string;
  value: string;
  unit: string;
  step: number;
  max: number;
  error?: string | null;
  placeholder?: string;
  disabled?: boolean;
  onChange: (text: string) => void;
}) {
  const id = useId();
  const nudge = (by: number) => {
    const n = Number(value.trim().replace(',', '.'));
    const from = value.trim() !== '' && Number.isFinite(n) ? n : 0;
    onChange(String(Math.min(max, Math.max(0, Math.round((from + by) * 100) / 100))));
  };
  const button = 'pressable grid size-12 shrink-0 place-items-center rounded-full border-2 border-line bg-paper-raised text-2xl font-bold text-ink hover:border-brand-600 disabled:opacity-40';
  return (
    <div>
      <div className="flex items-center justify-center gap-3">
        <button type="button" aria-label={`Less: ${label}`} disabled={disabled} onClick={() => nudge(-step)} className={button}>
          −
        </button>
        <span className="flex items-baseline gap-1">
          <input
            type="text"
            inputMode="decimal"
            autoComplete="off"
            maxLength={7}
            aria-label={label}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-error` : undefined}
            placeholder={placeholder}
            disabled={disabled}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className={`nums h-16 w-28 rounded-card border-2 bg-paper-raised text-center font-display text-3xl font-extrabold text-ink placeholder:text-ink-muted/60 focus:outline-none focus-visible:border-brand-700 ${error ? 'border-over' : 'border-line-strong'}`}
          />
          <span aria-hidden="true" className="text-lg text-ink-soft">
            {unit}
          </span>
        </span>
        <button type="button" aria-label={`More: ${label}`} disabled={disabled} onClick={() => nudge(step)} className={button}>
          +
        </button>
      </div>
      {error ? (
        <p id={`${id}-error`} role="alert" className="mt-2 text-sm font-medium text-over">
          {error}
        </p>
      ) : null}
    </div>
  );
}
