/**
 * Small form pieces for onboarding's editable rows. On phones each row is a stacked card with
 * visible labels; from `lg` up (`compact`) the labels move to a header row and the row reads as a table line.
 */
import { useId, type InputHTMLAttributes, type ReactNode } from 'react';
import { Icon } from '../ui';
import type { Issue } from './issues';
import { controlClass } from './styles';

const NOTE_STYLE: Record<Issue['severity'], { word: string; cls: string; icon: 'alert' | 'info' }> = {
  error: { word: 'Fix', cls: 'text-over', icon: 'alert' },
  warning: { word: 'Check', cls: 'text-tight', icon: 'alert' },
  info: { word: 'Note', cls: 'text-info', icon: 'info' },
};

/** Validation messages as a list: an icon and a word (Fix / Check / Note), never colour alone. */
export function IssueNotes({ issues, id, className = '' }: { issues: Issue[]; id?: string; className?: string }) {
  if (issues.length === 0) return null;
  return (
    <ul id={id} className={`space-y-1 ${className}`}>
      {issues.map((issue, i) => {
        const s = NOTE_STYLE[issue.severity];
        return (
          <li key={`${issue.field}-${i}`} className={`flex items-start gap-1.5 text-sm ${s.cls}`}>
            <Icon name={s.icon} size={16} className="mt-0.5 shrink-0" />
            <span>
              <span className="font-semibold">{s.word}:</span> <span className="text-ink-soft">{issue.message}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export interface CellIds {
  id: string;
  describedBy: string | undefined;
  invalid: boolean;
}

export interface CellProps {
  label: string;
  error?: string;
  notes?: Issue[];
  /** Hide the label visually from `lg` up (a header row shows it instead). */
  compact?: boolean;
  className?: string;
  /** A fixed id for the control (otherwise generated). */
  id?: string;
  children: (ids: CellIds) => ReactNode;
}

/** Label + control + inline error and notes, wired for screen readers. */
export function Cell({ label, error, notes = [], compact = false, className = '', id: fixedId, children }: CellProps) {
  const auto = useId();
  const id = fixedId ?? `c${auto}`;
  const errorId = error ? `${id}-error` : undefined;
  const notesId = notes.length ? `${id}-notes` : undefined;
  return (
    <div className={`min-w-0 ${className}`}>
      <label htmlFor={id} className={`mb-1.5 block text-sm font-medium text-ink ${compact ? 'lg:sr-only' : ''}`}>
        {label}
      </label>
      {children({ id, describedBy: [errorId, notesId].filter(Boolean).join(' ') || undefined, invalid: !!error })}
      {error ? (
        <p id={errorId} className="mt-1.5 flex items-start gap-1.5 text-sm font-medium text-over">
          <Icon name="alert" size={16} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </p>
      ) : null}
      <IssueNotes issues={notes} id={notesId} className="mt-1.5" />
    </div>
  );
}

type CellInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'id' | 'className'> & {
  id?: string;
  label: string;
  error?: string;
  notes?: Issue[];
  compact?: boolean;
  className?: string;
};

export function CellInput({ id, label, error, notes, compact, className, ...rest }: CellInputProps) {
  return (
    <Cell id={id} label={label} error={error} notes={notes} compact={compact} className={className}>
      {(f) => <input id={f.id} aria-describedby={f.describedBy} aria-invalid={f.invalid || undefined} className={controlClass(f.invalid)} {...rest} />}
    </Cell>
  );
}

export function CellSelect({
  label,
  error,
  notes,
  compact,
  className,
  value,
  onChange,
  options,
  disabled,
}: {
  label: string;
  error?: string;
  notes?: Issue[];
  compact?: boolean;
  className?: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  disabled?: boolean;
}) {
  return (
    <Cell label={label} error={error} notes={notes} compact={compact} className={className}>
      {(f) => (
        <select
          id={f.id}
          aria-describedby={f.describedBy}
          aria-invalid={f.invalid || undefined}
          className={`${controlClass(f.invalid)} pr-8`}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
        >
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      )}
    </Cell>
  );
}

/** A checkbox with its label; the whole row is a 44 px target. */
export function CheckRow({
  label,
  checked,
  onChange,
  className = '',
  hint,
}: {
  label: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  className?: string;
  hint?: ReactNode;
}) {
  const auto = useId();
  return (
    <div className={className}>
      <label htmlFor={`k${auto}`} className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm font-medium text-ink">
        <input
          id={`k${auto}`}
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          className="h-5 w-5 shrink-0 accent-brand-700"
        />
        <span>{label}</span>
      </label>
      {hint ? <p className="-mt-1 pl-7.5 text-xs text-ink-muted">{hint}</p> : null}
    </div>
  );
}

/** A 44 px icon-only button with an accessible name. */
export function IconButton({
  label,
  onClick,
  children,
  disabled,
  id,
  tone = 'plain',
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
  disabled?: boolean;
  id?: string;
  tone?: 'plain' | 'danger';
}) {
  return (
    <button
      id={id}
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-control border border-line-strong bg-paper-raised transition-[background-color,transform] duration-150 ease-out active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40 disabled:active:scale-100 ${
        tone === 'danger' ? 'text-over hover:bg-over-bg' : 'text-ink-soft hover:bg-paper-sunk'
      }`}
    >
      {children}
    </button>
  );
}

/** Up / down chevrons (the UI kit has no vertical arrows). */
export function Chevron({ direction }: { direction: 'up' | 'down' }) {
  return (
    <svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={direction === 'up' ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'} />
    </svg>
  );
}

/** A section heading inside a step. */
export function SectionTitle({ children, description }: { children: ReactNode; description?: ReactNode }) {
  return (
    <div className="mb-3">
      <h3 className="font-display text-xl leading-snug font-extrabold tracking-tight text-ink sm:text-2xl">{children}</h3>
      {description ? <p className="mt-1 text-sm text-ink-soft">{description}</p> : null}
    </div>
  );
}
