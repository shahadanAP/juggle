import { useEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import { Link } from 'react-router-dom';
import { explainStream } from '../../lib/api';
import { useApp } from '../../lib/appState';
import type { ChangeEvent, ExplainResponse } from '../../types';
import { Celebrate } from '../motion';
import { Banner, Button, ButtonLink, Card, Icon, PageHeader, type IconName } from '../ui';
import { DiffList } from '../week/DiffList';
import { diffLines, unchangedLine } from '../week/weekText';
import { FILE_INPUT, SEGMENTED, segmentClass } from '../onboarding/styles';
import type { Failure } from './failure';
import type { PlanChange } from './planChange';

/** Back link + page title for one import screen. */
export function ImportHeader({ title, lead, icon }: { title: string; lead: string; icon?: IconName }) {
  return (
    <div>
      <Link to="/import" className="-ml-2 mb-2 inline-flex min-h-11 items-center gap-1.5 rounded-control px-2 text-sm font-medium text-brand-800 transition-colors hover:bg-brand-50">
        <Icon name="arrow-left" size={16} />
        Add to your plan
      </Link>
      <PageHeader title={title} lead={lead} icon={icon} className="mb-0!" />
    </div>
  );
}

/**
 * The success moment after a confirm: a green tick that lands with a short burst of balls behind it,
 * a display heading that takes focus, and a line of detail. Reduced motion skips the burst.
 */
export function SuccessHeading({ title, children, headingRef }: { title: ReactNode; children?: ReactNode; headingRef?: Ref<HTMLHeadingElement> }) {
  return (
    <div className="mb-4 flex items-start gap-3.5">
      <span className="relative inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-ok-bg text-ok ring-4 ring-ok-bg/50">
        <Celebrate burst={1} />
        <Icon name="check-circle" size={26} />
      </span>
      <div className="min-w-0 pt-0.5">
        <h2 ref={headingRef} tabIndex={-1} className="font-display text-xl leading-snug font-bold text-ink focus:outline-none">
          {title}
        </h2>
        {children ? <div className="mt-1 text-sm text-ink-soft">{children}</div> : null}
      </div>
    </div>
  );
}

/** A message under a control or a form: an alert icon and text, announced when it appears. */
export function FormError({ id, children }: { id?: string; children: ReactNode }) {
  if (!children) return null;
  return (
    <p id={id} role="alert" className="flex items-start gap-1.5 text-sm font-medium text-over">
      <Icon name="alert" size={16} className="mt-0.5 shrink-0" />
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
    <div className={SEGMENTED} role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          disabled={disabled}
          onClick={() => onChange(o.value)}
          className={segmentClass(value === o.value)}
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
      <label htmlFor={id} className="block text-sm font-medium text-ink">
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
        className={FILE_INPUT}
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
          <span className="font-semibold text-tight">Check</span> <span className="text-ink-soft">{children}</span>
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

/**
 * The AI explanation of a plan change, streamed in like the Rebalance card's. `explainStream`
 * falls back to a plain template after 8 s or on any error, so this never stays empty.
 */
function WhyBox({ explain, change }: { explain: ChangeEvent; change: PlanChange }) {
  const [streamed, setStreamed] = useState('');
  const [done, setDone] = useState<ExplainResponse | null>(null);

  // Runs once per panel (the change never changes while it is shown).
  useEffect(() => {
    const controller = new AbortController();
    explainStream({ change: explain, diff: change.diff, goals: change.after.input.goals }, setStreamed, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) setDone(res);
      })
      .catch(() => {
        // Aborted (undo or leaving the page): nothing to show.
      });
    return () => controller.abort();
  }, [explain, change]);

  const text = done?.text ?? streamed;
  return (
    <div className="mb-4 rounded-control border-l-4 border-highlight bg-highlight-soft/40 px-3 py-2.5" aria-live="polite" aria-busy={!done || undefined}>
      <p className="mb-1 text-[13px] font-semibold text-ink-soft">Why</p>
      {text ? <p className="text-ink">{text}</p> : <p className="animate-shimmer text-ink-soft">Writing explanation…</p>}
      {done?.source === 'template' ? <p className="mt-1.5 text-xs text-ink-muted">Standard explanation</p> : null}
    </div>
  );
}

/** After Confirm: what was added, why the plan changed (when `explain` is given), exactly what moved, and Undo. */
export function AddedPanel({
  title,
  summary,
  change,
  explain,
  canUndo,
  onUndo,
  onAgain,
  againLabel,
  extraLink,
}: {
  title: string;
  summary: ReactNode;
  change: PlanChange;
  /** The change event to explain with AI; leave it out for no explanation. */
  explain?: ChangeEvent | null;
  canUndo: boolean;
  onUndo: () => void;
  onAgain: () => void;
  againLabel: string;
  /** Another place to go next, e.g. back to Applications. */
  extraLink?: { to: string; label: string };
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);

  const lines = diffLines({ schedule: change.after.schedule, diff: change.diff }, change.after.input);

  return (
    <Card className="border-t-4 border-t-ok">
      <SuccessHeading title={title} headingRef={heading}>
        {summary}
      </SuccessHeading>
      {explain ? <WhyBox explain={explain} change={change} /> : null}
      <DiffList lines={lines} unchanged={unchangedLine(change.after.input)} />
      <div className="mt-4 flex flex-wrap gap-2">
        <ButtonLink to="/week">See my week</ButtonLink>
        {extraLink ? (
          <ButtonLink to={extraLink.to} variant="secondary">
            {extraLink.label}
          </ButtonLink>
        ) : null}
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
