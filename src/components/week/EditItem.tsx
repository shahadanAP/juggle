import { DateTime } from 'luxon';
import { useState } from 'react';
import { formatTimeRange } from '../../lib/format';
import { SLEEP_PROBLEM } from '../../logic';
import { Button, Icon, TextInput } from '../ui';
import { CATEGORY, categoryOf } from './category';
import { LOCKED, scopeOf, validateEdit, valuesOf, type EditValues } from './editItemModel';
import { Sheet } from './Sheet';
import type { WeekItem } from './weekModel';

type Step = 'locked' | 'unlock' | 'form' | 'review';

const WHY: Record<string, string> = {
  class: 'Classes come from your course schedule. Juggle plans all your study time around them, so moving one replans the weeks ahead.',
  shift: 'Shifts come from your roster. Moving one here confirms that week’s roster with the new time and replans around it.',
  protected: 'This is time you protected. Juggle never plans over it, so changing it replans the weeks ahead.',
};

/**
 * Edit any item on the calendar. Your own study blocks and events open straight on the form.
 * Classes, shifts and protected time are locked: unlock, confirm what it changes, edit, then
 * review the before and after before anything is saved.
 */
export function EditItem({
  item,
  tz,
  onSave,
  onRemove,
  onDragInstead,
  initial,
  onClose,
  check,
}: {
  item: WeekItem;
  /** After unlocking: move it by dragging on the calendar instead of typing times (desktop). */
  onDragInstead?: () => void;
  /** Reopened after a drag: go straight to the review with the dropped time. */
  initial?: EditValues;
  tz: string;
  onSave: (values: EditValues) => void;
  /** Only for the student's own events. */
  onRemove?: () => void;
  onClose: () => void;
  /** Why these times break a calendar rule, or null: nothing that does can be saved. */
  check?: (values: EditValues) => string | null;
}) {
  const locked = LOCKED.has(item.kind);
  const [step, setStep] = useState<Step>(initial ? (locked ? 'review' : 'form') : locked ? 'locked' : 'form');
  const [understood, setUnderstood] = useState(!!initial);
  const [v, setV] = useState<EditValues>(() => initial ?? valuesOf(item, tz));
  const [errors, setErrors] = useState<ReturnType<typeof validateEdit>>({});
  const [refused, setRefused] = useState<string | null>(null);
  const look = CATEGORY[categoryOf(item)];
  const scope = scopeOf(item, tz);
  const titled = item.kind === 'event' || item.kind === 'protected';
  const set = (patch: Partial<EditValues>) => {
    setRefused(null);
    setV((cur) => ({ ...cur, ...patch }));
  };
  const when = (vals: EditValues) => {
    const s = DateTime.fromISO(`${vals.date}T${vals.start}`, { zone: tz });
    const e = DateTime.fromISO(`${vals.date}T${vals.end}`, { zone: tz });
    return `${s.toFormat('ccc LLL d', { locale: 'en-US' })} · ${formatTimeRange(s.toUTC().toISO()!, e.toUTC().toISO()!, tz)}`;
  };
  const before = valuesOf(item, tz);
  const steps = locked ? ['Unlock', 'Edit', 'Review'] : ['Edit'];
  const stepIndex = step === 'locked' || step === 'unlock' ? 0 : step === 'form' ? (locked ? 1 : 0) : 2;

  function next() {
    const e = validateEdit(item, v);
    setErrors(e);
    if (Object.keys(e).length) return;
    const why = check?.(v) ?? null;
    // Sleep can be overruled: told once, and the next press saves it.
    const agreed = why === SLEEP_PROBLEM && refused === SLEEP_PROBLEM;
    setRefused(why);
    if (why && !agreed) return;
    if (locked) setStep('review');
    else onSave(v);
  }

  const footer =
    step === 'locked' ? (
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>Keep it</Button>
        <Button onClick={() => setStep('unlock')} icon={<Icon name="lock" size={15} />}>Unlock to edit</Button>
      </div>
    ) : step === 'unlock' ? (
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={() => setStep('locked')}>Back</Button>
        {onDragInstead ? (
          <Button variant="secondary" disabled={!understood} onClick={onDragInstead} icon={<Icon name="compare" size={15} />}>Drag on calendar</Button>
        ) : null}
        <Button disabled={!understood} onClick={() => setStep('form')}>{onDragInstead ? 'Type new times' : 'Continue'}</Button>
      </div>
    ) : step === 'form' ? (
      <div className="flex items-center justify-between gap-2">
        {onRemove ? <Button variant="secondary" onClick={onRemove} icon={<Icon name="trash" size={15} />}>Remove</Button> : <span />}
        <div className="flex gap-2">
          <Button variant="secondary" onClick={locked ? () => setStep('unlock') : onClose}>{locked ? 'Back' : 'Cancel'}</Button>
          <Button onClick={next}>{refused === SLEEP_PROBLEM ? 'Save anyway' : locked ? 'Review change' : 'Save'}</Button>
        </div>
      </div>
    ) : (
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={() => setStep('form')}>Back</Button>
        <Button onClick={() => onSave(v)} icon={<Icon name="check" size={15} />}>Confirm and save</Button>
      </div>
    );

  return (
    <Sheet title={`Edit ${item.title}`} description={locked ? `Fixed ${item.kind === 'protected' ? 'protected time' : item.kind}` : undefined} onClose={onClose} footer={footer}>
      {steps.length > 1 ? (
        <ol aria-label="Steps" className="mb-4 flex items-center gap-2 text-xs font-semibold">
          {steps.map((s, i) => (
            <li key={s} className="flex items-center gap-2">
              <span className={`grid size-5 place-items-center rounded-full text-[11px] ${i < stepIndex ? 'bg-ok text-white' : i === stepIndex ? 'bg-brand-700 text-white' : 'bg-paper-sunk text-ink-muted'}`}>
                {i < stepIndex ? <Icon name="check" size={11} /> : i + 1}
              </span>
              <span className={i === stepIndex ? 'text-ink' : 'text-ink-muted'}>{s}</span>
              {i < steps.length - 1 ? <span aria-hidden="true" className="h-px w-6 bg-line-strong" /> : null}
            </li>
          ))}
        </ol>
      ) : null}

      <div className={`mb-4 rounded-[4px] border-l-[3px] px-3 py-2 ${look.block}`}>
        <p className="nums text-xs font-medium">{when(before)}</p>
        <p className="text-sm font-semibold">{item.title}</p>
      </div>

      {step === 'locked' ? (
        <div className="flex gap-3 rounded-card bg-paper-sunk p-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-ink text-white"><Icon name="lock" size={16} /></span>
          <div>
            <p className="font-semibold text-ink">This is locked</p>
            <p className="mt-0.5 text-sm text-ink-soft">{WHY[item.kind]}</p>
          </div>
        </div>
      ) : step === 'unlock' ? (
        <label className="flex cursor-pointer items-start gap-3 rounded-card border border-tight-line bg-tight-bg p-3">
          <input type="checkbox" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} className="mt-1 size-4 accent-brand-700" />
          <span className="text-sm text-ink">
            I understand this changes <strong>{scope}</strong>, and Juggle will replan my study time around it.
          </span>
        </label>
      ) : step === 'form' ? (
        <div className="space-y-3">
          {titled ? <TextInput label="Name" value={v.title} error={errors.title} onChange={(e) => set({ title: e.target.value })} /> : null}
          <div className="grid gap-3 sm:grid-cols-3">
            <TextInput label={item.kind === 'class' || item.kind === 'protected' ? 'Day (sets the weekday)' : 'Date'} type="date" value={v.date} error={errors.date} onChange={(e) => set({ date: e.target.value })} />
            <TextInput label="Starts" type="time" value={v.start} error={errors.start} onChange={(e) => set({ start: e.target.value })} />
            <TextInput label="Ends" type="time" value={v.end} error={errors.end} onChange={(e) => set({ end: e.target.value })} />
          </div>
          {refused ? <p role="alert" className="rounded-card border border-over-line bg-over-bg px-3 py-2 text-sm font-semibold text-ink">{refused}</p> : null}
          <p className="text-sm text-ink-muted">Changes {scope}.</p>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-sm font-semibold text-ink">Check the change</p>
          <div className="grid gap-2 sm:grid-cols-[1fr_auto_1fr] sm:items-center">
            <div className="rounded-card border border-line bg-paper-sunk p-3">
              <p className="meta text-ink-muted">Before</p>
              <p className="nums text-sm text-ink line-through decoration-ink-muted/60">{when(before)}</p>
            </div>
            <Icon name="arrow-right" size={18} className="mx-auto text-ink-muted" />
            <div className="rounded-card border border-brand-300 bg-brand-50 p-3">
              <p className="meta text-brand-700">After</p>
              <p className="nums text-sm font-semibold text-ink">{when(v)}</p>
            </div>
          </div>
          <p className="text-sm text-ink-muted">This changes {scope}. You can undo it right after saving.</p>
        </div>
      )}
    </Sheet>
  );
}
