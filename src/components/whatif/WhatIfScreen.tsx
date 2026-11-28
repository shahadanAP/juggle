import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useApp } from '../../lib/appState';
import { buildPlanSchedule, isNotImplemented, whatIf } from '../../lib/engine';
import { formatDate, formatTimeRange, formatWeekLabel, nowIso, todayIso } from '../../lib/format';
import { track } from '../../lib/store';
import type { ChangeEvent, ISODate, PlannerInput, RebalanceResult, UserState, WhatIfResult } from '../../types';
import { Banner, Button, ButtonLink, Card, EmptyState, ErrorState, Icon, PageHeader, Select, TextInput, Toggle, type IconName } from '../ui';
import { EventForm, JobPicker, RemoveForm } from '../week/SomethingCameUp';
import { DiffList } from '../week/DiffList';
import { buildChange, emptyValues, validate, type Errors, type FormValues } from '../week/changeForms';
import { changeFor, rememberChange } from '../week/rebalanceChanges';
import { daysOfWeek, tzOf, weekHasConfirmedShifts, weekNumberOf } from '../week/weekModel';
import { describeChange, diffLines, rebalanceErrorMessage, unchangedLine } from '../week/weekText';
import { CompareRadar } from './CompareRadar';
import {
  clashes,
  comparisonLines,
  countsWork,
  dueChange,
  dueValues,
  emptyWork,
  movableDeliverables,
  pairWeeks,
  parseShiftHours,
  shiftTimes,
  suggestSlot,
  upcomingWeeks,
  validateDue,
  validateWork,
  workChanges,
  type DueOption,
  type DueValues,
  type WorkValues,
} from './whatIfModel';

type Kind = 'work' | 'add_event' | 'remove_event' | 'due';

/** Each kind of change wears its own sticky-note colour (the same ones as Something came up). */
const KINDS: { kind: Kind; title: string; text: string; icon: IconName; tile: string; ink: string }[] = [
  { kind: 'work', title: 'Extra work hours', text: 'See a week with more shifts in it.', icon: 'briefcase', tile: 'bg-course-teal', ink: 'text-course-teal-fg' },
  { kind: 'add_event', title: 'Add an event', text: 'An interview, a trip, anything that takes time.', icon: 'plus', tile: 'bg-course-sky', ink: 'text-course-sky-fg' },
  { kind: 'remove_event', title: 'Remove an event', text: 'See a week without something.', icon: 'trash', tile: 'bg-course-coral', ink: 'text-course-coral-fg' },
  { kind: 'due', title: 'Move a due date', text: 'An extension, or an exam on another day.', icon: 'calendar', tile: 'bg-course-lilac', ink: 'text-course-lilac-fg' },
];

type Form =
  | { kind: 'work'; values: WorkValues }
  | { kind: 'due'; values: DueValues }
  | Extract<FormValues, { kind: 'add_event' | 'remove_event' }>;

interface Preview {
  change: ChangeEvent;
  result: WhatIfResult;
  summary: string;
}

const HEADER = (
  <PageHeader
    kicker="What if"
    icon="compare"
    title="Try a change first"
    lead="Pick a change and compare your weeks before and after. Your real plan stays as it is."
  />
);

/** What-if simulator (`/what-if`, FR-11). Nothing is saved unless the student applies the change. */
export function WhatIfScreen({ state, tabs }: { state: UserState; tabs?: ReactNode }) {
  const { applyRebalance, acceptRebalance, undoRebalance, canUndo } = useApp();
  const { input } = state;
  const tz = tzOf(input);
  const today = todayIso(tz);
  const weeks = upcomingWeeks(input, today);
  const [form, setForm] = useState<Form | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [preview, setPreview] = useState<Preview | null>(null);
  const [problem, setProblem] = useState<{ title: string; message: string } | null>(null);
  const [applied, setApplied] = useState<{ result: RebalanceResult; summary: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const formEl = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (preview) resultHeading.current?.focus();
  }, [preview]);

  if (weeks.length === 0) {
    return (
      <div>
        {HEADER}
        {tabs}
        <EmptyState
          icon="compare"
          title="No weeks ahead to compare"
          description="This term is behind you. What-if works again once you have a plan for the next one."
          action={<ButtonLink to="/retro">Look back on the term</ButtonLink>}
        />
      </div>
    );
  }

  // Applied, and still waiting for Keep / Undo (here or on This week).
  const waiting = applied !== null && state.lastRebalance?.result === applied.result;

  function choose(kind: Kind) {
    setErrors({});
    setPreview(null);
    setProblem(null);
    setNotice(null);
    if (kind === 'work') setForm({ kind, values: emptyWork(input, weeks[0], nowIso()) });
    else if (kind === 'due') setForm({ kind, values: dueValues(movableDeliverables(input, nowIso())[0]?.deliverable, tz) });
    else {
      const values = emptyValues(kind, input, weeks[0], today);
      if (values.kind === 'add_event' || values.kind === 'remove_event') setForm(values);
    }
  }

  /** Any edit clears the comparison, so it never shows a change that isn't in the form. */
  function edit(next: Form) {
    setForm(next);
    setPreview(null);
    setProblem(null);
  }

  function compare(e: FormEvent) {
    e.preventDefault();
    if (!form) return;
    const now = nowIso();
    const options = form.kind === 'due' ? movableDeliverables(input, now) : [];
    const errs =
      form.kind === 'work'
        ? validateWork(form.values, input, now)
        : form.kind === 'due'
          ? validateDue(form.values, options, tz, now)
          : validate(form, input);
    setErrors(errs);
    setPreview(null);
    setProblem(null);
    setNotice(null);
    if (Object.keys(errs).length > 0) {
      requestAnimationFrame(() => formEl.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    const changes =
      form.kind === 'work'
        ? workChanges(form.values, input)
        : form.kind === 'due'
          ? [dueChange(form.values, options, tz)].filter((c) => c !== null)
          : [buildChange(form, input)];
    try {
      const base = state.schedule ?? buildPlanSchedule(input, { from: now });
      let shown: Preview | null = null;
      for (const change of changes) {
        // Copies, so a preview can never touch the real plan.
        const result = whatIf(structuredClone(input), structuredClone(base), change, now);
        shown = { change, result, summary: describeWhatIf(change, input, form) };
        if (form.kind !== 'work' || countsWork(result.before, result.after, form.values.weekStart)) break;
      }
      setPreview(shown);
      void track('whatif_compared', { kind: form.kind });
    } catch (err) {
      setProblem({
        title: "The comparison didn't run",
        message: isNotImplemented(err)
          ? "What-if isn't available in this version yet. Your plan hasn't changed."
          : "Juggle couldn't work out this change. Your plan hasn't changed, so you can adjust it and try again.",
      });
    }
  }

  function apply() {
    if (!preview) return;
    try {
      const result = applyRebalance(preview.change);
      const summary = describeChange(preview.change, input);
      rememberChange(result, preview.change, summary);
      setApplied({ result, summary });
      setPreview(null);
      setForm(null);
      setProblem(null);
      setNotice(null);
      void track('whatif_applied', { kind: preview.change.type });
    } catch (err) {
      setProblem({ title: "Your plan didn't change", message: rebalanceErrorMessage(err) });
    }
  }

  const lines = preview ? diffLines({ schedule: state.schedule ?? { blocks: [], unplaced: [], options: [] }, diff: preview.result.diff }, input) : [];

  return (
    <div className="space-y-6">
      {HEADER}
      {tabs}

      {waiting && applied ? (
        <AppliedCard
          input={input}
          result={applied.result}
          summary={changeFor(applied.result)?.summary ?? applied.summary}
          canUndo={canUndo}
          onKeep={() => {
            acceptRebalance();
            setApplied(null);
            setNotice('Plan updated.');
          }}
          onUndo={() => {
            undoRebalance();
            setApplied(null);
            setNotice('Back to your previous plan.');
          }}
        />
      ) : (
        <Banner tone="info">
          <span className="font-medium">Nothing here is saved.</span> Your plan changes only if you tap Apply, and you can undo that too.
        </Banner>
      )}
      {notice ? (
        <Banner tone="success" onDismiss={() => setNotice(null)}>
          {notice}
        </Banner>
      ) : null}

      <section aria-labelledby="whatif-pick">
        <h2 id="whatif-pick" className="mb-3 font-display text-xl font-semibold text-ink">
          What would change?
        </h2>
        <ul className="grid gap-2 sm:grid-cols-2">
          {KINDS.map((k) => {
            const on = form?.kind === k.kind;
            return (
              <li key={k.kind}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => choose(k.kind)}
                  className={`pressable flex min-h-20 w-full items-center gap-3 rounded-card border-2 px-4 py-3.5 text-left ${k.tile} ${
                    on ? 'border-brand-700 shadow-card' : 'border-transparent hover:border-brand-700'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-paper-raised shadow-card ${k.ink}`}
                  >
                    <Icon name={k.icon} size={20} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-display text-[17px] font-semibold text-ink">{k.title}</span>
                    <span className="block text-sm text-ink-soft">{k.text}</span>
                  </span>
                  {on ? (
                    <span aria-hidden="true" className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-700 text-white">
                      <Icon name="check" size={14} strokeWidth={3} />
                    </span>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      {form ? (
        <Card title={KINDS.find((k) => k.kind === form.kind)?.title}>
          <form ref={formEl} onSubmit={compare} noValidate className="space-y-4">
            {form.kind === 'work' ? (
              <WorkForm input={input} weeks={weeks} values={form.values} errors={errors} onChange={(values) => edit({ kind: 'work', values })} />
            ) : null}
            {form.kind === 'add_event' ? (
              <EventForm values={form.values} errors={errors} onChange={(values) => edit({ kind: 'add_event', values })} />
            ) : null}
            {form.kind === 'remove_event' ? (
              <RemoveForm input={input} values={form.values} errors={errors} onChange={(values) => edit({ kind: 'remove_event', values })} />
            ) : null}
            {form.kind === 'due' ? (
              <DueForm input={input} values={form.values} errors={errors} onChange={(values) => edit({ kind: 'due', values })} />
            ) : null}
            <Button
              type="submit"
              icon={<Icon name="compare" size={18} />}
              disabled={
                (form.kind === 'remove_event' && input.oneOffEvents.length === 0) ||
                (form.kind === 'due' && movableDeliverables(input, nowIso()).length === 0)
              }
            >
              Compare
            </Button>
          </form>
        </Card>
      ) : null}

      {problem ? <ErrorState title={problem.title} message={problem.message} /> : null}

      {preview ? (
        <section aria-labelledby="whatif-result" className="rounded-panel border-2 border-brand-700 bg-paper-raised p-4 shadow-float sm:p-6">
          <h2 ref={resultHeading} id="whatif-result" tabIndex={-1} className="font-display text-2xl font-bold tracking-[-0.01em] text-ink focus:outline-none">
            Before and after
          </h2>
          <p className="mt-1 text-sm text-ink-soft">{preview.summary} Not saved.</p>
          <ul className="mt-3 mb-4 space-y-1" aria-label="In short">
            {comparisonLines(pairWeeks(preview.result.before, preview.result.after)).map((l) => (
              <li key={l} className="nums flex items-start gap-2 font-semibold text-ink">
                <Icon name="arrow-right" size={16} className="mt-1 shrink-0 text-brand-700" />
                <span>{l}</span>
              </li>
            ))}
          </ul>
          <CompareRadar before={preview.result.before} after={preview.result.after} />

          <h3 className="mt-6 mb-2 text-sm font-semibold text-ink">What would move in your plan</h3>
          {preview.result.diff.protectedTouched ? (
            <Banner tone="error" title="Protected time would change" className="mb-3">
              This shouldn&apos;t happen, so this change can&apos;t be applied. Please let us know.
            </Banner>
          ) : null}
          <DiffList lines={lines} unchanged={preview.result.diff.protectedTouched ? null : unchangedLine(input)} courses={input.courses} />

          {preview.change.type === 'confirm_week_shifts' ? (
            <p className="mt-3 text-sm text-ink-soft">
              That week&apos;s roster isn&apos;t in yet. Applying lists your usual shifts plus this one for the week; you can change them
              when the real roster arrives.
            </p>
          ) : null}
          {state.lastRebalance ? (
            <p className="mt-3 text-sm text-ink-soft">A plan change is waiting for your OK on This week. Applying this one keeps it.</p>
          ) : null}
          <div className="mt-4 flex flex-wrap gap-2">
            <Button onClick={apply} disabled={preview.result.diff.protectedTouched} icon={<Icon name="check" size={18} />}>
              Apply to my plan
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setPreview(null);
                setForm(null);
                setNotice(null);
              }}
            >
              Discard
            </Button>
          </div>
        </section>
      ) : null}
    </div>
  );
}

/** "Applied" reads as past tense; a preview is hypothetical. */
function describeWhatIf(change: ChangeEvent, input: PlannerInput, form: Form): string {
  const tz = tzOf(input);
  const done = describeChange(change, input);
  if (form.kind === 'work') {
    const at = shiftTimes(form.values.date, form.values.start, parseShiftHours(form.values.hours) ?? 0, tz);
    return at
      ? `If you work ${form.values.hours} h more in week ${weekNumberOf(input, form.values.weekStart)}: ${formatDate(at.start, tz)}, ${formatTimeRange(at.start, at.end, tz)}.`
      : done;
  }
  if (change.type === 'edit_deliverable' && change.deliverable.due) {
    return `If ${change.deliverable.title} moves to ${formatDate(change.deliverable.due, tz)}.`;
  }
  if (change.type === 'add_event') return `If you add ${change.event.title}, ${formatDate(change.event.start, tz)}.`;
  if (change.type === 'remove_event') {
    const ev = input.oneOffEvents.find((x) => x.id === change.eventId);
    return `If you remove ${ev?.title ?? 'this event'}.`;
  }
  return done;
}

// ---------- forms ----------

function WorkForm({
  input,
  weeks,
  values,
  errors,
  onChange,
}: {
  input: PlannerInput;
  weeks: ISODate[];
  values: WorkValues;
  errors: Errors;
  onChange: (v: WorkValues) => void;
}) {
  const tz = tzOf(input);
  /** Once the student picks a day or time, their choice stays. */
  const [ownTime, setOwnTime] = useState(false);
  const hours = parseShiftHours(values.hours);
  const at = hours !== null ? shiftTimes(values.date, values.start, hours, tz) : null;
  const overlap = at ? clashes(input, values.weekStart, at) : [];

  function place(next: WorkValues): WorkValues {
    const h = parseShiftHours(next.hours);
    return ownTime || h === null ? next : { ...next, ...suggestSlot(input, next.weekStart, h, nowIso()) };
  }

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
        <Select
          label="Week"
          value={values.weekStart}
          options={weeks.map((w) => ({ value: w, label: formatWeekLabel(weekNumberOf(input, w), w) }))}
          onChange={(e) => {
            const weekStart = e.target.value;
            const dayIndex = Math.max(0, daysOfWeek(values.weekStart).indexOf(values.date));
            onChange(place({ ...values, weekStart, date: daysOfWeek(weekStart)[dayIndex] }));
          }}
        />
        <TextInput
          label="Extra hours"
          type="number"
          inputMode="decimal"
          min={0.5}
          max={16}
          step={0.5}
          value={values.hours}
          error={errors.hours}
          onChange={(e) => onChange(place({ ...values, hours: e.target.value }))}
        />
      </div>
      <JobPicker
        input={input}
        value={values.jobLabel}
        newJob={values.newJob}
        errors={errors}
        onChange={(p) => onChange({ ...values, ...p })}
      />
      <Toggle
        label="Off-campus job"
        description="Off-campus hours count toward the 24 h weekly limit for international students."
        checked={values.offCampus}
        onChange={(offCampus) => onChange({ ...values, offCampus })}
      />
      <div className="grid grid-cols-2 gap-3">
        <Select
          label="Day"
          value={values.date}
          error={errors.date}
          options={daysOfWeek(values.weekStart).map((d) => ({ value: d, label: formatDate(d, tz) }))}
          onChange={(e) => {
            setOwnTime(true);
            onChange({ ...values, date: e.target.value });
          }}
        />
        <TextInput
          label="Start"
          type="time"
          value={values.start}
          error={errors.start}
          onChange={(e) => {
            setOwnTime(true);
            onChange({ ...values, start: e.target.value });
          }}
        />
      </div>
      {at ? (
        <p className="nums text-sm text-ink-soft">
          Counted as a shift on {formatDate(at.start, tz)}, {formatTimeRange(at.start, at.end, tz)}.
          {!ownTime && overlap.length === 0 ? ' Juggle picked a free time; change it if you like.' : ''}
        </p>
      ) : null}
      {overlap.length > 0 ? (
        <Banner tone="warning" title="This time overlaps something">
          It overlaps {overlap.join(', ')}. You can still compare, or pick another time.
        </Banner>
      ) : null}
      {!weekHasConfirmedShifts(input, values.weekStart) && input.shiftPatterns.length > 0 ? (
        <p className="text-sm text-ink-muted">That week uses your usual shifts as an estimate until the roster is in. These hours go on top.</p>
      ) : null}
    </>
  );
}

function DueForm({ input, values, errors, onChange }: { input: PlannerInput; values: DueValues; errors: Errors; onChange: (v: DueValues) => void }) {
  const tz = tzOf(input);
  const options: DueOption[] = movableDeliverables(input, nowIso());
  if (options.length === 0) {
    return <p className="rounded-control bg-paper-sunk px-4 py-3 text-ink-soft">No upcoming graded items to move.</p>;
  }
  const picked = options.find((o) => o.deliverable.id === values.deliverableId)?.deliverable;
  return (
    <>
      <Select
        label="What moves?"
        value={values.deliverableId}
        error={errors.deliverableId}
        options={options.map((o) => ({ value: o.deliverable.id, label: o.label }))}
        onChange={(e) => onChange(dueValues(options.find((o) => o.deliverable.id === e.target.value)?.deliverable, tz))}
      />
      <p className="text-sm text-ink-soft">
        {picked?.due ? `Due ${formatDate(picked.due, tz)} now.` : 'No date yet (TBA).'} Where would it move?
      </p>
      <div className="grid grid-cols-2 gap-3">
        <TextInput
          label="New date"
          type="date"
          value={values.date}
          error={errors.date}
          onChange={(e) => onChange({ ...values, date: e.target.value })}
        />
        <TextInput
          label="Time"
          type="time"
          value={values.time}
          error={errors.time}
          onChange={(e) => onChange({ ...values, time: e.target.value })}
        />
      </div>
    </>
  );
}

// ---------- after Apply ----------

function AppliedCard({
  input,
  result,
  summary,
  canUndo,
  onKeep,
  onUndo,
}: {
  input: PlannerInput;
  result: RebalanceResult;
  summary: string;
  canUndo: boolean;
  onKeep: () => void;
  onUndo: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, [result]);
  return (
    <section aria-labelledby="whatif-applied" className="rounded-card border border-ok-line bg-ok-bg/50 p-4 sm:p-5">
      <h2 ref={heading} id="whatif-applied" tabIndex={-1} className="flex items-center gap-2 text-lg font-semibold text-ink focus:outline-none">
        <Icon name="check-circle" className="shrink-0 text-ok" />
        Applied to your plan
      </h2>
      <p className="mt-1 mb-4 text-sm text-ink-soft">{summary}</p>
      <DiffList lines={diffLines(result, input)} unchanged={result.diff.protectedTouched ? null : unchangedLine(input)} courses={input.courses} />
      <div className="mt-4 flex flex-wrap gap-2">
        <Button size="sm" onClick={onKeep} icon={<Icon name="check" size={16} />}>
          Keep it
        </Button>
        <Button size="sm" variant="secondary" onClick={onUndo} disabled={!canUndo} icon={<Icon name="arrow-left" size={16} />}>
          Undo
        </Button>
        <ButtonLink to="/week" variant="ghost" size="sm" icon={<Icon name="calendar" size={16} />}>
          See This week
        </ButtonLink>
      </div>
    </section>
  );
}
