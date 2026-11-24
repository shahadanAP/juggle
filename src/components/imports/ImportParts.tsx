import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../../lib/appState';
import { Banner, Button, ButtonLink, Card, Icon, PageHeader } from '../ui';
import { diffLines, unchangedLine, type DiffTag } from '../week/weekText';
import type { Failure } from './failure';
import type { PlanChange } from './planChange';

/** Back link + page title for one import screen. */
export function ImportHeader({ title, lead }: { title: string; lead: string }) {
  return (
    <div>
      <Link to="/import" className="-ml-2 mb-1 inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2 text-sm font-bold text-brand-800 hover:bg-brand-50">
        <Icon name="arrow-left" size={16} />
        Add to your plan
      </Link>
      <PageHeader title={title} lead={lead} className="mb-0!" />
    </div>
  );
}

/** A message under a control or a form: "!" and text, announced when it appears. */
export function FormError({ id, children }: { id?: string; children: ReactNode }) {
  if (!children) return null;
  return (
    <p id={id} role="alert" className="flex items-start gap-1.5 text-sm font-bold text-over">
      <span aria-hidden="true">!</span>
      <span>{children}</span>
    </p>
  );
}

/** Something couldn't be read: a calm message and the manual path. */
export function FailureBanner({ failure, actionLabel, onManual }: { failure: Failure | null; actionLabel: string; onManual: () => void }) {
  if (!failure) return null;
  return (
    <Banner
      tone="warning"
      title={failure.title}
      action={
        <Button size="sm" variant="secondary" onClick={onManual}>
          {actionLabel}
        </Button>
      }
    >
      {failure.message}
    </Banner>
  );
}

/** A two or three-way switch (e.g. Paste text / Use a link). */
export function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex gap-1 rounded-xl bg-paper-sunk p-1" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          disabled={disabled}
          onClick={() => onChange(o.value)}
          className={`min-h-11 flex-1 rounded-lg px-3 text-sm font-bold transition-colors ${
            value === o.value ? 'bg-paper-raised text-ink shadow-[0_1px_2px_rgb(29_36_34/0.12)]' : 'text-ink-soft hover:text-ink'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** A file picker styled like the syllabus one. */
export function FileField({
  id,
  label,
  hint,
  accept,
  disabled,
  error,
  onPick,
}: {
  id: string;
  label: string;
  hint: string;
  accept: string;
  disabled?: boolean;
  error?: string | null;
  onPick: (file: File) => void;
}) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-bold text-ink">
        {label}
      </label>
      <p id={`${id}-hint`} className="text-sm text-ink-muted">
        {hint}
      </p>
      <input
        id={id}
        type="file"
        accept={accept}
        disabled={disabled}
        aria-describedby={error ? `${id}-hint ${id}-error` : `${id}-hint`}
        aria-invalid={error ? true : undefined}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onPick(file);
        }}
        className="mt-1.5 block w-full rounded-xl border border-dashed border-line-strong bg-paper-raised p-2 text-sm text-ink-soft file:mr-3 file:min-h-11 file:rounded-lg file:border-0 file:bg-brand-50 file:px-4 file:font-bold file:text-brand-800"
      />
      {error ? (
        <div className="mt-1.5">
          <FormError id={`${id}-error`}>{error}</FormError>
        </div>
      ) : null}
    </div>
  );
}

/** The "Check" strip on a row that needs a look (icon + word, never colour alone). */
export function CheckStrip({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
      <p className="flex items-start gap-1.5 text-sm text-ink">
        <Icon name="alert" size={16} className="mt-0.5 shrink-0 text-tight" />
        <span>
          <span className="font-bold text-tight">Check</span> <span className="text-ink-soft">{children}</span>
        </span>
      </p>
      {action}
    </div>
  );
}

/** Notes from the reader, as a list. */
export function ReaderNotes({ warnings }: { warnings: string[] }) {
  if (warnings.length === 0) return null;
  return (
    <Banner tone="warning" title="Notes from the reader">
      <ul className="list-disc space-y-0.5 pl-4">
        {warnings.map((w, i) => (
          <li key={i}>{w}</li>
        ))}
      </ul>
    </Banner>
  );
}

/** Shown while a rebalance from somewhere else still needs Accept or Undo, so Undo stays exact. */
export function PendingChangeBanner() {
  const { state } = useApp();
  if (!state?.lastRebalance) return null;
  return (
    <Banner
      tone="info"
      title="A change is waiting for you"
      action={
        <ButtonLink to="/week" size="sm" variant="secondary">
          Review it
        </ButtonLink>
      }
    >
      Accept or undo your last change on This week before confirming here. That keeps Undo exact.
    </Banner>
  );
}

const TAG_STYLE: Record<DiffTag, string> = {
  MOVED: 'border-tight-line bg-tight-bg text-tight',
  ADDED: 'border-ok-line bg-ok-bg text-ok',
  REMOVED: 'border-over-line bg-over-bg text-over',
  UNCHANGED: 'border-line-strong bg-paper-sunk text-ink-soft',
};
const SHOW_FIRST = 6;

/** After Confirm: what was added, exactly what moved, and Undo. */
export function AddedPanel({
  title,
  summary,
  change,
  canUndo,
  onUndo,
  onAgain,
  againLabel,
}: {
  title: string;
  summary: ReactNode;
  change: PlanChange;
  canUndo: boolean;
  onUndo: () => void;
  onAgain: () => void;
  againLabel: string;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [showAll, setShowAll] = useState(false);
  useEffect(() => {
    heading.current?.focus();
  }, []);

  const lines = diffLines({ schedule: change.after.schedule, diff: change.diff }, change.after.input);
  const rows: { tag: DiffTag; key: string; text: string }[] = [
    ...(showAll ? lines : lines.slice(0, SHOW_FIRST)),
    { tag: 'UNCHANGED', key: 'unchanged', text: unchangedLine(change.after.input) },
  ];

  return (
    <Card className="animate-rise">
      <div className="mb-3 flex items-start gap-3">
        <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-ok-bg text-ok">
          <Icon name="check-circle" size={18} />
        </span>
        <div className="min-w-0">
          <h2 ref={heading} tabIndex={-1} className="font-display text-lg leading-snug font-semibold text-ink focus:outline-none">
            {title}
          </h2>
          <div className="mt-0.5 text-sm text-ink-soft">{summary}</div>
        </div>
      </div>
      <ul className="space-y-1.5" aria-label="What changed in your plan">
        {rows.map((l) => (
          <li key={l.key} className="flex items-start gap-2.5 text-sm">
            <span className={`mt-px inline-flex w-[5.75rem] shrink-0 justify-center rounded border px-1.5 py-0.5 text-[0.7rem] font-bold tracking-wide ${TAG_STYLE[l.tag]}`}>
              {l.tag}
            </span>{' '}
            <span className="min-w-0 pt-0.5 text-ink">{l.text}</span>
          </li>
        ))}
      </ul>
      {lines.length > SHOW_FIRST ? (
        <Button variant="ghost" size="sm" className="mt-1" aria-expanded={showAll} onClick={() => setShowAll((v) => !v)}>
          {showAll ? 'Show fewer' : `Show all ${lines.length} changes`}
        </Button>
      ) : null}
      <div className="mt-4 flex flex-wrap gap-2">
        <ButtonLink to="/week">See my week</ButtonLink>
        <Button variant="secondary" onClick={onAgain}>
          {againLabel}
        </Button>
        <Button variant="ghost" onClick={onUndo} disabled={!canUndo} icon={<Icon name="arrow-left" size={18} />}>
          Undo
        </Button>
      </div>
      {!canUndo ? <p className="mt-2 text-sm text-ink-muted">Your plan has changed since, so Undo isn&apos;t available here.</p> : null}
    </Card>
  );
}
