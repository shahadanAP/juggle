import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react';
import { Icon } from './Icon';

const CONTROL =
  'block w-full min-h-11 rounded-control border bg-paper-raised px-3.5 text-base text-ink placeholder:text-ink-muted ' +
  'transition-colors hover:border-ink-muted focus:outline-none focus-visible:border-brand-700 disabled:opacity-60';

export interface FieldIds {
  id: string;
  /** Pass to the control as aria-describedby (hint and error ids), or undefined. */
  describedBy: string | undefined;
  invalid: boolean;
}

export interface FieldProps {
  label: ReactNode;
  /** Help text under the label. */
  hint?: ReactNode;
  /** Inline error (or a `validateInput` issue message). Marks the control invalid. */
  error?: ReactNode;
  /** Use a specific id (otherwise generated). */
  id?: string;
  /** Visually hide the label (it stays available to screen readers). */
  hideLabel?: boolean;
  className?: string;
  children: (ids: FieldIds) => ReactNode;
}

/**
 * Label + control + hint + error, wired with ids for accessibility. Use it to wrap any custom control:
 * <Field label="Weight" error={err}>{(f) => <input id={f.id} aria-describedby={f.describedBy} aria-invalid={f.invalid} />}</Field>
 */
export function Field({ label, hint, error, id, hideLabel, className = '', children }: FieldProps) {
  const auto = useId();
  const fieldId = id ?? `f${auto}`;
  const hintId = hint ? `${fieldId}-hint` : undefined;
  const errorId = error ? `${fieldId}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;
  return (
    <div className={`space-y-1.5 ${className}`}>
      <label htmlFor={fieldId} className={hideLabel ? 'sr-only' : 'block text-sm font-medium text-ink'}>
        {label}
      </label>
      {hint ? (
        <p id={hintId} className="text-sm text-ink-muted">
          {hint}
        </p>
      ) : null}
      {children({ id: fieldId, describedBy, invalid: !!error })}
      {error ? (
        <p id={errorId} className="flex items-start gap-1.5 text-sm font-medium text-over">
          <Icon name="alert" size={16} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </p>
      ) : null}
    </div>
  );
}

type TextInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> & {
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  id?: string;
  hideLabel?: boolean;
  containerClassName?: string;
};

/** A labelled text input (any `type`: text, email, number, date, time…) with hint and inline error. */
export function TextInput({ label, hint, error, id, hideLabel, containerClassName, className = '', ...rest }: TextInputProps) {
  return (
    <Field label={label} hint={hint} error={error} id={id} hideLabel={hideLabel} className={containerClassName}>
      {(f) => (
        <input
          id={f.id}
          aria-describedby={f.describedBy}
          aria-invalid={f.invalid || undefined}
          className={`${CONTROL} ${f.invalid ? 'border-over' : 'border-line-strong'} ${className}`}
          {...rest}
        />
      )}
    </Field>
  );
}

type SelectProps = Omit<SelectHTMLAttributes<HTMLSelectElement>, 'id'> & {
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  id?: string;
  hideLabel?: boolean;
  containerClassName?: string;
  options: { value: string; label: string; disabled?: boolean }[];
};

/** A labelled native select (best on phones) with hint and inline error. */
export function Select({ label, hint, error, id, hideLabel, containerClassName, className = '', options, ...rest }: SelectProps) {
  return (
    <Field label={label} hint={hint} error={error} id={id} hideLabel={hideLabel} className={containerClassName}>
      {(f) => (
        <select
          id={f.id}
          aria-describedby={f.describedBy}
          aria-invalid={f.invalid || undefined}
          className={`${CONTROL} appearance-none bg-[url("data:image/svg+xml,%3Csvg%20xmlns='http://www.w3.org/2000/svg'%20width='16'%20height='16'%20fill='none'%20stroke='%234b5565'%20stroke-width='2'%20viewBox='0%200%2024%2024'%3E%3Cpath%20d='M6%209l6%206%206-6'/%3E%3C/svg%3E")] bg-[length:16px] bg-[right_0.9rem_center] bg-no-repeat pr-10 ${f.invalid ? 'border-over' : 'border-line-strong'} ${className}`}
          {...rest}
        >
          {options.map((o) => (
            <option key={o.value} value={o.value} disabled={o.disabled}>
              {o.label}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

export interface ToggleProps {
  label: ReactNode;
  /** Extra explanation under the label (e.g. "Planning aid, not legal advice."). */
  description?: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  id?: string;
  className?: string;
}

/** An on/off switch (role="switch") with a visible label; the whole row is a 44 px+ target. */
export function Toggle({ label, description, checked, onChange, disabled, id, className = '' }: ToggleProps) {
  const auto = useId();
  const toggleId = id ?? `t${auto}`;
  const descId = description ? `${toggleId}-desc` : undefined;
  return (
    <div className={`flex min-h-11 items-start justify-between gap-4 ${className}`}>
      <div className="min-w-0 pt-2">
        <label htmlFor={toggleId} className="block text-base font-medium text-ink">
          {label}
        </label>
        {description ? (
          <p id={descId} className="text-sm text-ink-muted">
            {description}
          </p>
        ) : null}
      </div>
      <button
        id={toggleId}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-describedby={descId}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className="inline-flex h-11 shrink-0 items-center rounded-full px-1 disabled:opacity-60"
      >
        <span
          aria-hidden="true"
          className={`relative inline-flex h-7 w-12 items-center rounded-full border transition-colors duration-150 ${
            checked ? 'border-brand-700 bg-brand-700' : 'border-line-strong bg-paper-sunk'
          }`}
        >
          <span
            className={`absolute h-5 w-5 rounded-full bg-white shadow-card transition-transform duration-200 ease-out ${
              checked ? 'translate-x-[1.45rem]' : 'translate-x-1'
            }`}
          />
        </span>
        <span className="sr-only">{checked ? 'On' : 'Off'}</span>
      </button>
    </div>
  );
}
