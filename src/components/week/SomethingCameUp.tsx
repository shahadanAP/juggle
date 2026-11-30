import { useId, useImperativeHandle, useRef, useState, type FormEvent, type ReactNode, type Ref } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../../lib/appState';
import { formatDate, formatTimeRange, todayIso } from '../../lib/format';
import type { ChangeEvent, ISODate, PlannerInput, RebalanceResult } from '../../types';
import { Button, ErrorState, Icon, Select, TextInput, Toggle } from '../ui';
import {
  CHANGE_KINDS,
  NEW_JOB,
  buildChange,
  emptyValues,
  newRosterRow,
  validate,
  valuesFromChange,
  type ChangeKind,
  type Errors,
  type EventValues,
  type FormValues,
  type RemoveValues,
  type RosterValues,
  type ShiftValues,
} from './changeForms';
import { rememberChange } from './rebalanceChanges';
import { Sheet } from './Sheet';
import { daysOfWeek, jobLabels, jobOffCampus, tzOf } from './weekModel';
import { describeChange, rebalanceErrorMessage } from './weekText';

// ---------- the sheet ----------

export interface ChangeSheetProps {
  input: PlannerInput;
  /** The week being viewed: used for default dates and the roster. */
  weekStart: ISODate;
  /** The week whose roster "Confirm shifts" opens, when it isn't `weekStart`. */
  rosterWeek?: ISODate;
  /** A change to edit: opens straight into its form, prefilled. */
  initialChange?: ChangeEvent | null;
  /** Open straight into an empty form of this kind. */
  initialKind?: ChangeKind | null;
  /** Where focus goes on close if the opener is gone. */
  returnFocusTo?: () => HTMLElement | null;
  /** Apply the change. Return an error message to keep the sheet open with the values, or null when done. */
  onSubmit: (change: ChangeEvent) => string | null;
  onClose: () => void;
}

/** The "Something came up" panel: pick what changed, fill a short form, replan. */
export function ChangeSheet({ input, weekStart, rosterWeek, initialChange, initialKind, onSubmit, onClose, returnFocusTo }: ChangeSheetProps) {
  const tz = tzOf(input);
  const emptyFor = (kind: ChangeKind) => emptyValues(kind, input, kind === 'confirm_week_shifts' ? (rosterWeek ?? weekStart) : weekStart, todayIso(tz));
  const formId = useId();
  const [form, setForm] = useState<FormValues | null>(() => {
    if (initialChange) return valuesFromChange(initialChange, input);
    if (initialKind) return emptyFor(initialKind);
    return null;
  });
  const [errors, setErrors] = useState<Errors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const editing = !!initialChange;

  function choose(kind: ChangeKind) {
    setForm(emptyFor(kind));
    setErrors({});
    setSubmitError(null);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!form) return;
    const errs = validate(form, input);
    setErrors(errs);
    if (Object.keys(errs).length > 0) {
      // Move focus to the first invalid control.
      requestAnimationFrame(() => {
        document.querySelector<HTMLElement>(`[data-change-form] [aria-invalid="true"]`)?.focus();
      });
      return;
    }
    setSubmitError(onSubmit(buildChange(form, input)));
  }

  const kindInfo = form ? CHANGE_KINDS.find((k) => k.kind === form.kind) : null;
  const canSubmit = !(form?.kind === 'remove_event' && input.oneOffEvents.length === 0);

  return (
    <Sheet
      title={kindInfo ? (editing ? `Edit: ${kindInfo.title.toLowerCase()}` : kindInfo.title) : 'Something came up'}
      description={form ? 'Juggle replans the next 3 weeks and shows you exactly what moved.' : 'What changed? Pick one.'}
      onClose={onClose}
      returnFocusTo={returnFocusTo}
      footer={
        form ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            {editing ? (
              <Button variant="ghost" onClick={onClose}>
                Cancel
              </Button>
            ) : (
              <Button variant="ghost" onClick={() => setForm(null)} icon={<Icon name="arrow-left" size={18} />}>
                Back
              </Button>
            )}
            <Button type="submit" form={formId} disabled={!canSubmit} icon={<Icon name="refresh" size={18} />}>
              Replan my week
            </Button>
          </div>
        ) : null
      }
    >
      {form === null ? (
        <ul className="grid gap-2 pb-2 sm:grid-cols-2">
          {CHANGE_KINDS.map((k) => (
            <li key={k.kind}>
              <button
                type="button"
                onClick={() => choose(k.kind)}
                className={`pressable flex min-h-20 w-full items-start gap-3 rounded-card border-2 border-transparent px-4 py-3.5 text-left hover:border-brand-700 ${KIND_TONE[k.kind].tile}`}
              >
                <span
                  aria-hidden="true"
                  className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-paper-raised shadow-card ${KIND_TONE[k.kind].ink}`}
                >
                  <Icon name={KIND_ICON[k.kind]} size={20} />
                </span>
                <span className="min-w-0">
                  <span className="block font-display text-[17px] font-semibold text-ink">{k.title}</span>
                  <span className="block text-sm text-ink-soft">{k.text}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <form id={formId} onSubmit={submit} noValidate data-change-form className="space-y-4 pb-2">
          {submitError ? <ErrorState title="Your plan didn't change" message={submitError} /> : null}
          {form.kind === 'add_event' ? (
            <EventForm values={form.values} errors={errors} onChange={(values) => setForm({ kind: 'add_event', values })} />
          ) : null}
          {form.kind === 'remove_event' ? (
            <RemoveForm input={input} values={form.values} errors={errors} onChange={(values) => setForm({ kind: 'remove_event', values })} />
          ) : null}
          {form.kind === 'add_shift' ? (
            <ShiftForm input={input} values={form.values} errors={errors} onChange={(values) => setForm({ kind: 'add_shift', values })} />
          ) : null}
          {form.kind === 'confirm_week_shifts' ? (
            <RosterForm
              input={input}
              values={form.values}
              errors={errors}
              onChange={(values) => setForm({ kind: 'confirm_week_shifts', values })}
            />
          ) : null}
        </form>
      )}
    </Sheet>
  );
}

/** Each kind of change gets its own sticky-note colour, so the four choices read apart at a glance. */
const KIND_TONE: Record<ChangeKind, { tile: string; ink: string }> = {
  add_event: { tile: 'bg-course-sky', ink: 'text-course-sky-fg' },
  remove_event: { tile: 'bg-course-coral', ink: 'text-course-coral-fg' },
  add_shift: { tile: 'bg-course-teal', ink: 'text-course-teal-fg' },
  confirm_week_shifts: { tile: 'bg-course-lilac', ink: 'text-course-lilac-fg' },
};

const KIND_ICON: Record<ChangeKind, 'plus' | 'trash' | 'briefcase' | 'check-circle'> = {
  add_event: 'plus',
  remove_event: 'trash',
  add_shift: 'briefcase',
  confirm_week_shifts: 'check-circle',
};

export function TimeRow({
  values,
  errors,
  prefix = '',
  onChange,
  dateOptions,
}: {
  values: { date: string; start: string; end: string };
  errors: Errors;
  prefix?: string;
  onChange: (patch: Partial<{ date: string; start: string; end: string }>) => void;
  dateOptions?: { value: string; label: string }[];
}) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-[1.3fr_1fr_1fr]">
      {dateOptions ? (
        <Select
          label="Day"
          containerClassName="col-span-2 sm:col-span-1"
          value={values.date}
          options={dateOptions}
          error={errors[`${prefix}date`]}
          onChange={(e) => onChange({ date: e.target.value })}
        />
      ) : (
        <TextInput
          label="Date"
          type="date"
          containerClassName="col-span-2 sm:col-span-1"
          value={values.date}
          error={errors[`${prefix}date`]}
          onChange={(e) => onChange({ date: e.target.value })}
        />
      )}
      <TextInput
        label="Start"
        type="time"
        value={values.start}
        error={errors[`${prefix}start`]}
        onChange={(e) => onChange({ start: e.target.value })}
      />
      <TextInput label="End" type="time" value={values.end} error={errors[`${prefix}end`]} onChange={(e) => onChange({ end: e.target.value })} />
    </div>
  );
}

export function EventForm({ values, errors, onChange }: { values: EventValues; errors: Errors; onChange: (v: EventValues) => void }) {
  return (
    <>
      <TextInput
        label="What is it?"
        placeholder="e.g. RBC interview"
        value={values.title}
        error={errors.title}
        autoComplete="off"
        onChange={(e) => onChange({ ...values, title: e.target.value })}
      />
      <TimeRow values={values} errors={errors} onChange={(p) => onChange({ ...values, ...p })} />
    </>
  );
}

export function RemoveForm({
  input,
  values,
  errors,
  onChange,
}: {
  input: PlannerInput;
  values: RemoveValues;
  errors: Errors;
  onChange: (v: RemoveValues) => void;
}) {
  const tz = tzOf(input);
  const name = useId();
  const events = [...input.oneOffEvents].filter((e) => Date.parse(e.end) > Date.now()).sort((a, b) => a.start.localeCompare(b.start));
  if (events.length === 0) {
    return <p className="rounded-control bg-paper-sunk px-4 py-3 text-ink-soft">There are no upcoming events to remove.</p>;
  }
  return (
    <fieldset aria-describedby={errors.eventId ? `${name}-error` : undefined}>
      <legend className="mb-2 text-sm font-medium text-ink">Which event is cancelled?</legend>
      <div className="space-y-2">
        {events.map((ev) => (
          <label
            key={ev.id}
            className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-control border px-3.5 py-2.5 transition-colors ${
              values.eventId === ev.id ? 'border-brand-700 bg-brand-50' : 'border-line-strong bg-paper-raised hover:bg-paper-sunk'
            }`}
          >
            <input
              type="radio"
              name={name}
              value={ev.id}
              checked={values.eventId === ev.id}
              aria-invalid={errors.eventId ? true : undefined}
              onChange={() => onChange({ eventId: ev.id })}
              className="mt-1 h-4 w-4 accent-brand-700"
            />
            <span className="min-w-0">
              <span className="block font-medium text-ink">{ev.title}</span>
              <span className="block text-sm text-ink-soft">
                {formatDate(ev.start, tz)}, {formatTimeRange(ev.start, ev.end, tz)}
              </span>
            </span>
          </label>
        ))}
      </div>
      {errors.eventId ? (
        <p id={`${name}-error`} className="mt-1.5 flex items-start gap-1.5 text-sm font-medium text-over">
          <Icon name="alert" size={16} className="mt-0.5 shrink-0" />
          <span>{errors.eventId}</span>
        </p>
      ) : null}
    </fieldset>
  );
}

export function JobPicker({
  input,
  value,
  newJob,
  errors,
  onChange,
}: {
  input: PlannerInput;
  value: string;
  newJob: string;
  errors: Errors;
  onChange: (patch: { jobLabel?: string; newJob?: string; offCampus?: boolean }) => void;
}) {
  const jobs = jobLabels(input);
  return (
    <>
      {jobs.length > 0 ? (
        <Select
          label="Job"
          value={value}
          error={errors.jobLabel && value !== NEW_JOB ? errors.jobLabel : undefined}
          options={[...jobs.map((j) => ({ value: j, label: j })), { value: NEW_JOB, label: 'Another job…' }]}
          onChange={(e) => {
            const v = e.target.value;
            onChange(v === NEW_JOB ? { jobLabel: v } : { jobLabel: v, offCampus: jobOffCampus(input, v) });
          }}
        />
      ) : null}
      {value === NEW_JOB || jobs.length === 0 ? (
        <TextInput
          label={jobs.length > 0 ? 'Job name' : 'Job'}
          placeholder="e.g. Library desk"
          value={newJob}
          error={errors.newJob}
          onChange={(e) => onChange({ jobLabel: NEW_JOB, newJob: e.target.value })}
        />
      ) : null}
    </>
  );
}

function ShiftForm({ input, values, errors, onChange }: { input: PlannerInput; values: ShiftValues; errors: Errors; onChange: (v: ShiftValues) => void }) {
  return (
    <>
      <JobPicker input={input} value={values.jobLabel} newJob={values.newJob} errors={errors} onChange={(p) => onChange({ ...values, ...p })} />
      <TimeRow values={values} errors={errors} onChange={(p) => onChange({ ...values, ...p })} />
      <Toggle
        label="Off-campus job"
        description="Off-campus hours count toward the 24 h weekly limit for international students."
        checked={values.offCampus}
        onChange={(offCampus) => onChange({ ...values, offCampus })}
      />
    </>
  );
}

function RosterForm({ input, values, errors, onChange }: { input: PlannerInput; values: RosterValues; errors: Errors; onChange: (v: RosterValues) => void }) {
  const tz = tzOf(input);
  const listId = useId();
  const dateOptions = daysOfWeek(values.weekStart).map((d) => ({ value: d, label: formatDate(d, tz) }));
  const setRow = (i: number, patch: Partial<RosterValues['rows'][number]>) =>
    onChange({ ...values, rows: values.rows.map((r, j) => (j === i ? { ...r, ...patch } : r)) });

  return (
    <div className="space-y-3">
      <p className="text-sm text-ink-soft">
        Week of {formatDate(values.weekStart, tz, { weekday: false })}. We filled in your usual shifts; change them to match the real roster.
        These replace the estimates for this week.
      </p>
      <Link
        to={`/import/roster?week=${values.weekStart}`}
        className="-mt-1 inline-flex min-h-11 items-center gap-2 text-sm font-medium text-brand-800 underline underline-offset-2"
      >
        <Icon name="camera" size={18} />
        Read it from a photo
      </Link>
      <datalist id={listId}>
        {jobLabels(input).map((j) => (
          <option key={j} value={j} />
        ))}
      </datalist>
      {values.rows.length === 0 ? (
        <p className="rounded-control bg-paper-sunk px-4 py-3 text-ink-soft">No shifts listed for this week.</p>
      ) : (
        <ol className="space-y-3">
          {values.rows.map((r, i) => (
            <li key={r.key} className="rounded-card border border-line bg-paper p-4">
              <fieldset>
                <legend className="sr-only">Shift {i + 1}</legend>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-ink" aria-hidden="true">
                    Shift {i + 1}
                  </p>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => onChange({ ...values, rows: values.rows.filter((_, j) => j !== i) })}
                    icon={<Icon name="trash" size={16} />}
                    aria-label={`Remove shift ${i + 1}`}
                  >
                    Remove
                  </Button>
                </div>
                <div className="space-y-3">
                  <TimeRow
                    values={r}
                    errors={errors}
                    prefix={`rows.${i}.`}
                    dateOptions={dateOptions}
                    onChange={(p) => setRow(i, p)}
                  />
                  <TextInput
                    label="Job"
                    list={listId}
                    value={r.jobLabel}
                    error={errors[`rows.${i}.jobLabel`]}
                    onChange={(e) => setRow(i, { jobLabel: e.target.value })}
                  />
                  <Toggle label="Off-campus" checked={r.offCampus} onChange={(offCampus) => setRow(i, { offCampus })} />
                </div>
              </fieldset>
            </li>
          ))}
        </ol>
      )}
      {errors.rows ? (
        <p role="alert" className="flex items-start gap-1.5 text-sm font-medium text-over">
          <Icon name="alert" size={16} className="mt-0.5 shrink-0" />
          <span>{errors.rows}</span>
        </p>
      ) : null}
      <Button
        variant="secondary"
        size="sm"
        icon={<Icon name="plus" size={16} />}
        onClick={() => onChange({ ...values, rows: [...values.rows, newRosterRow(input, values.weekStart)] })}
      >
        Add a shift
      </Button>
    </div>
  );
}

// ---------- the button + sheet, wired to the app ----------

export interface SomethingCameUpHandle {
  /** Open the panel; pass a change to reopen its form prefilled (Edit). */
  open(change?: ChangeEvent | null): void;
  /** Open straight into one kind of form (e.g. "Confirm this week's roster"). */
  openKind(kind: ChangeKind): void;
}

export interface SomethingCameUpProps {
  /** The week in view (defaults to the current week). */
  weekStart: ISODate;
  /** The week whose roster "Confirm shifts" opens, when it isn't `weekStart`. */
  rosterWeek?: ISODate;
  /** Called right after a successful rebalance, with the change and its result (the diff). */
  onApplied?: (change: ChangeEvent, result: RebalanceResult) => void;
  /** Lets a parent reopen the panel prefilled (Edit on the Rebalance card). */
  ref?: Ref<SomethingCameUpHandle>;
  /** Hide the trigger button (when the parent only opens it through `ref`). */
  hideButton?: boolean;
  buttonLabel?: ReactNode;
  className?: string;
}

/**
 * "Something came up": a button that opens the change panel, applies the change with
 * `applyRebalance`, and reports the result. Reusable on any screen with a plan.
 */
export function SomethingCameUp({ weekStart, rosterWeek, onApplied, ref, hideButton, buttonLabel = 'Something came up', className = '' }: SomethingCameUpProps) {
  const { state, applyRebalance } = useApp();
  const [open, setOpen] = useState<{ change: ChangeEvent | null; kind: ChangeKind | null; n: number } | null>(null);
  const wrap = useRef<HTMLSpanElement>(null);

  useImperativeHandle(
    ref,
    () => ({
      open(change) {
        setOpen((o) => ({ change: change ?? null, kind: null, n: (o?.n ?? 0) + 1 }));
      },
      openKind(kind) {
        setOpen((o) => ({ change: null, kind, n: (o?.n ?? 0) + 1 }));
      },
    }),
    [],
  );

  if (!state) return null;
  const input = state.input;

  function submit(change: ChangeEvent): string | null {
    try {
      // Described against the plan from before the change (e.g. the removed event's name).
      const summary = describeChange(change, input);
      const result = applyRebalance(change);
      rememberChange(result, change, summary);
      setOpen(null);
      onApplied?.(change, result);
      return null;
    } catch (err) {
      return rebalanceErrorMessage(err);
    }
  }

  return (
    <>
      {hideButton ? null : (
        <span ref={wrap} className="contents">
          <Button
            className={className}
            aria-haspopup="dialog"
            onClick={() => setOpen({ change: null, kind: null, n: (open?.n ?? 0) + 1 })}
            icon={<Icon name="plus" size={18} />}
          >
            {buttonLabel}
          </Button>
        </span>
      )}
      {open ? (
        <ChangeSheet
          key={open.n}
          input={state.input}
          weekStart={weekStart}
          rosterWeek={rosterWeek}
          initialChange={open.change}
          initialKind={open.kind}
          onSubmit={submit}
          onClose={() => setOpen(null)}
          returnFocusTo={() => wrap.current?.querySelector('button') ?? null}
        />
      ) : null}
    </>
  );
}
