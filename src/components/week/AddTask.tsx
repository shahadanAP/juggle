import { DateTime } from 'luxon';
import { useState } from 'react';
import type { ISODate, PlannerInput } from '../../types';
import { Button, Select, TextInput } from '../ui';
import { buildTask, defaultTitle, emptyTask, TASK_CATEGORIES, validateTask, type NewTask, type TaskCategory, type TaskErrors, type TaskValues } from './addTaskModel';
import { CATEGORY, DUE_STYLE } from './category';
import { Sheet } from './Sheet';

/** Swatch colour per category, matching the calendar's cards and the exam timeline. */
const SWATCH: Record<TaskCategory, string> = {
  exam: CATEGORY.exam.accent,
  assignment: DUE_STYLE.accent,
  project: DUE_STYLE.accent,
  quiz: DUE_STYLE.accent,
  custom: CATEGORY.event.accent,
};

/**
 * "Add" from any calendar view: pick what it is (exam, assignment, project, quiz or a custom
 * event), the course and the date. Deadlines get study time planned for them; a custom event
 * blocks its time.
 */
export function AddTask({ input, date, tz, onAdd, onClose }: { input: PlannerInput; date: ISODate; tz: string; onAdd: (task: NewTask) => void; onClose: () => void }) {
  const [v, setV] = useState<TaskValues>(() => emptyTask(input, date, input.courses.length ? 'assignment' : 'custom'));
  const [errors, setErrors] = useState<TaskErrors>({});
  const set = (patch: Partial<TaskValues>) => setV((cur) => ({ ...cur, ...patch }));
  const custom = v.category === 'custom';
  const noCourses = input.courses.length === 0;

  function submit() {
    const e = validateTask(v, input);
    setErrors(e);
    if (Object.keys(e).length > 0) return;
    onAdd(buildTask(v, tz, `added:${Date.now().toString(36)}`));
  }

  return (
    <Sheet
      title="Add to your calendar"
      description={DateTime.fromISO(v.date, { zone: tz }).toFormat('cccc, LLLL d', { locale: 'en-US' })}
      onClose={onClose}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={submit}>Add {custom ? 'event' : (v.title.trim() || defaultTitle(v)).toLowerCase()}</Button>
        </div>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <fieldset>
          <legend className="mb-2 text-sm font-semibold text-ink">What is it?</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {TASK_CATEGORIES.map((c) => {
              const on = v.category === c.id;
              const disabled = c.id !== 'custom' && noCourses;
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={on}
                  disabled={disabled}
                  title={disabled ? 'Add a course first' : c.hint}
                  onClick={() => set({ category: c.id })}
                  className={`flex min-h-11 flex-col items-start gap-1 rounded-control border px-3 py-2 text-left transition-all disabled:opacity-40 ${
                    on ? 'border-brand-700 bg-brand-50 shadow-[0_0_0_1px_var(--color-brand-700)]' : 'border-line bg-paper-raised hover:border-brand-300'
                  }`}
                >
                  <span aria-hidden="true" className={`size-2.5 rounded-full ${SWATCH[c.id]}`} />
                  <span className="text-sm font-semibold text-ink">{c.label}</span>
                </button>
              );
            })}
          </div>
        </fieldset>

        {v.category === 'exam' ? (
          <div role="group" aria-label="Exam type" className="inline-flex rounded-full bg-paper-sunk p-1">
            {(['midterm', 'final'] as const).map((k) => (
              <button key={k} type="button" aria-pressed={v.examKind === k} onClick={() => set({ examKind: k })} className={`min-h-8 rounded-full px-4 text-sm font-semibold transition-colors ${v.examKind === k ? 'bg-paper-raised text-ink shadow-sm' : 'text-ink-muted hover:text-ink'}`}>
                {k === 'midterm' ? 'Midterm' : 'Final'}
              </button>
            ))}
          </div>
        ) : null}

        <TextInput label="Name" placeholder={custom ? 'e.g. Interview at RBC' : defaultTitle(v)} value={v.title} error={errors.title} onChange={(e) => set({ title: e.target.value })} />

        {custom ? null : (
          <Select label="Course" value={v.courseId} error={errors.courseId} onChange={(e) => set({ courseId: e.target.value })} options={input.courses.map((c) => ({ value: c.id, label: `${c.code} · ${c.name}` }))} />
        )}

        <div className="grid gap-3 sm:grid-cols-3">
          <TextInput label="Date" type="date" value={v.date} error={errors.date} onChange={(e) => set({ date: e.target.value as ISODate })} />
          {custom ? (
            <>
              <TextInput label="Starts" type="time" value={v.start} error={errors.time} onChange={(e) => set({ start: e.target.value })} />
              <TextInput label="Ends" type="time" value={v.end} error={errors.end} onChange={(e) => set({ end: e.target.value })} />
            </>
          ) : (
            <>
              <TextInput label="Time" hint="Optional" type="time" value={v.time} error={errors.time} onChange={(e) => set({ time: e.target.value })} />
              <TextInput label="Weight %" hint="Optional" inputMode="decimal" value={v.weight} error={errors.weight} onChange={(e) => set({ weight: e.target.value })} />
            </>
          )}
        </div>
        <p className="text-sm text-ink-muted">
          {custom ? 'Juggle keeps this time free and moves study blocks around it.' : 'Juggle plans study time before it and shows it on every view.'}
        </p>
        <button type="submit" className="sr-only">Add</button>
      </form>
    </Sheet>
  );
}
