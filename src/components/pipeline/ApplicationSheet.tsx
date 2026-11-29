import { useId, useState, type FormEvent } from 'react';
import { todayIso } from '../../lib/format';
import type { ApplicationTask, PipelineStage } from '../../types';
import { Banner, Button, Field, Icon, Select, TextInput } from '../ui';
import { Sheet } from '../week/Sheet';
import { STAGES, blankForm, formFromApp, validateForm, type AppForm, type AppFormErrors } from './pipelineModel';

/** Add or edit an application. `onSave` returns an error message to keep the sheet open, or null. */
export function ApplicationSheet({
  app,
  tz,
  onSave,
  onDelete,
  onClose,
  returnFocusTo,
}: {
  /** The application to edit, or null to add one. */
  app: ApplicationTask | null;
  tz: string;
  onSave: (form: AppForm) => string | null;
  onDelete?: () => void;
  onClose: () => void;
  returnFocusTo?: () => HTMLElement | null;
}) {
  const formId = useId();
  const [form, setForm] = useState<AppForm>(() => (app ? formFromApp(app, tz) : blankForm(todayIso(tz))));
  const [errors, setErrors] = useState<AppFormErrors>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const set = (patch: Partial<AppForm>) => setForm((f) => ({ ...f, ...patch }));

  function submit(e: FormEvent) {
    e.preventDefault();
    const errs = validateForm(form, todayIso(tz), app);
    setErrors(errs);
    if (Object.keys(errs).length > 0) {
      requestAnimationFrame(() => {
        document.querySelector<HTMLElement>('[data-application-form] [aria-invalid="true"]')?.focus();
      });
      return;
    }
    setSaveError(onSave(form));
  }

  const researching = form.stage === 'researching';

  return (
    <Sheet
      title={app ? 'Edit application' : 'Add an application'}
      description={app ? undefined : 'Juggle plans time for it before the deadline.'}
      onClose={onClose}
      returnFocusTo={returnFocusTo}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          {onDelete ? (
            <Button variant="ghost" className="text-over!" onClick={onDelete} icon={<Icon name="trash" size={18} />}>
              Delete
            </Button>
          ) : (
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
          )}
          <Button type="submit" form={formId}>
            {app ? 'Save changes' : 'Add application'}
          </Button>
        </div>
      }
    >
      <form id={formId} onSubmit={submit} noValidate data-application-form className="space-y-4 pb-2">
        {saveError ? <Banner tone="error">{saveError}</Banner> : null}
        <TextInput
          label="Company"
          placeholder="e.g. ATB Financial"
          autoComplete="off"
          maxLength={120}
          value={form.company}
          error={errors.company}
          onChange={(e) => set({ company: e.target.value })}
        />
        <TextInput
          label="Role"
          placeholder="e.g. Summer analyst"
          autoComplete="off"
          maxLength={120}
          value={form.role}
          error={errors.role}
          onChange={(e) => set({ role: e.target.value })}
        />
        {!app ? (
          <Select
            label="Stage"
            value={form.stage}
            options={STAGES.map((s) => ({ value: s.value, label: s.label }))}
            onChange={(e) => set({ stage: e.target.value as PipelineStage })}
          />
        ) : null}
        <TextInput
          label="Deadline"
          type="date"
          hint="Rolling or open until filled? Three weeks out is a good guess."
          value={form.deadline}
          error={errors.deadline}
          onChange={(e) => set({ deadline: e.target.value })}
        />
        {researching ? (
          <TextInput
            label="Apply by (optional)"
            type="date"
            hint="Many postings fill early. Juggle plans the work before this day and reminds you on it."
            value={form.applyBy}
            error={errors.applyBy}
            onChange={(e) => set({ applyBy: e.target.value })}
          />
        ) : null}
        {researching ? (
          <TextInput
            label="Hours to prepare"
            type="number"
            inputMode="decimal"
            min={0.5}
            max={40}
            step={0.5}
            hint="A tailored application usually takes about 2.5 h."
            value={form.hours}
            error={errors.hours}
            onChange={(e) => set({ hours: e.target.value })}
          />
        ) : (
          <TextInput
            label="Date applied (optional)"
            type="date"
            max={todayIso(tz)}
            value={form.appliedOn}
            error={errors.appliedOn}
            onChange={(e) => set({ appliedOn: e.target.value })}
          />
        )}
        <TextInput
          label="Posting link (optional)"
          type="url"
          inputMode="url"
          placeholder="https://"
          value={form.url}
          error={errors.url}
          onChange={(e) => set({ url: e.target.value })}
        />
        <Field label="Notes (optional)">
          {(f) => (
            <textarea
              id={f.id}
              rows={4}
              maxLength={2000}
              value={form.notes}
              onChange={(e) => set({ notes: e.target.value })}
              className="block w-full rounded-control border border-line-strong bg-paper-raised px-3.5 py-2.5 text-base text-ink transition-colors hover:border-ink-muted focus:outline-none focus-visible:border-brand-700"
            />
          )}
        </Field>
      </form>
    </Sheet>
  );
}
