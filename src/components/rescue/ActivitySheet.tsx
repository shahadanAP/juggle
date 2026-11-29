import { useState } from 'react';
import { ACTIVITY_CATEGORIES, activityProblem } from '../../logic';
import type { ISODateTime, PlannerInput } from '../../types';
import { Button, Icon, TextInput } from '../ui';
import { Sheet } from '../week/Sheet';
import { ACTIVITY, LEVELS, toActivity, type ActivityForm } from './rescueText';

const pill = (on: boolean) => `min-h-11 flex-1 rounded-card border-2 px-3 text-left transition-colors ${on ? 'border-brand-700 bg-brand-50' : 'border-line hover:border-brand-300'}`;

/** Add or change something that came up. */
export function ActivitySheet({ input, initial, existing, tz, now, onSave, onRemove, onClose }: { input: PlannerInput; initial: ActivityForm; existing: boolean; tz: string; now: ISODateTime; onSave: (form: ActivityForm) => void; onRemove: () => void; onClose: () => void }) {
  const [f, setF] = useState(initial);
  const set = (patch: Partial<ActivityForm>) => setF((cur) => ({ ...cur, ...patch }));
  const ready = !!(f.date && f.start && f.end);
  const activity = ready ? toActivity(f, tz) : null;
  const note = activity ? activityProblem(input, activity, now) : 'Pick a day and times.';
  // Clashes are settled on the page; only times that make no sense stop it being added.
  const blocked = !activity || activity.end <= activity.start || activity.end <= now;
  return (
    <Sheet
      title={existing ? 'Change activity' : 'What came up?'}
      onClose={onClose}
      footer={
        <div className="flex items-center justify-between gap-2">
          {existing ? <Button variant="secondary" onClick={onRemove} icon={<Icon name="trash" size={15} />}>Remove</Button> : <span />}
          <Button disabled={blocked} onClick={() => onSave(f)} icon={<Icon name="check" size={15} />}>{existing ? 'Save' : 'Add to the plan'}</Button>
        </div>
      }
    >
      <div className="space-y-4">
        <div role="group" aria-label="Category" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {ACTIVITY_CATEGORIES.map((c) => (
            <button key={c} type="button" aria-pressed={f.category === c} onClick={() => set({ category: c, title: !f.title || f.title === ACTIVITY[f.category].title ? ACTIVITY[c].title : f.title })} className={`flex min-h-16 flex-col items-center justify-center gap-1 rounded-card border-2 p-1 text-xs font-bold text-ink ${f.category === c ? 'border-brand-700 bg-brand-50' : 'border-line hover:border-brand-300'}`}>
              <Icon name={ACTIVITY[c].icon} size={18} className={f.category === c ? 'text-brand-700' : 'text-ink-muted'} />
              {ACTIVITY[c].label}
            </button>
          ))}
        </div>
        <TextInput label="Name" value={f.title} placeholder={ACTIVITY[f.category].label} onChange={(e) => set({ title: e.target.value })} />
        <div className="grid gap-3 sm:grid-cols-3">
          <TextInput label="Day" type="date" value={f.date} onChange={(e) => set({ date: e.target.value })} />
          <TextInput label="Starts" type="time" value={f.start} onChange={(e) => set({ start: e.target.value })} />
          <TextInput label="Ends" type="time" value={f.end} onChange={(e) => set({ end: e.target.value })} />
        </div>
        <div role="group" aria-label="How firm is it" className="flex gap-2">
          {LEVELS.map((l) => (
            <button key={l.level} type="button" aria-pressed={f.level === l.level} onClick={() => set({ level: l.level })} className={`${pill(f.level === l.level)} py-2`}>
              <span className="block text-sm font-extrabold text-ink">{l.label}</span>
              <span className="block text-xs text-ink-muted">{l.hint}</span>
            </button>
          ))}
        </div>
        {f.category === 'work' ? null : (
          <label className="flex min-h-10 items-center gap-3 text-sm font-semibold text-ink">
            <input type="checkbox" checked={f.inPerson} onChange={(e) => set({ inPerson: e.target.checked })} className="size-5 accent-brand-700" />
            In person, keep 30 min to get there and back
          </label>
        )}
        {note ? <p role="alert" className="rounded-card bg-highlight-soft px-3 py-2 text-sm font-bold text-ink">{note}</p> : null}
      </div>
    </Sheet>
  );
}
