import { useId, useState, type FormEvent } from 'react';
import type { Band, Cutoffs } from '../../logic/gradePlan';
import type { Course } from '../../types';
import { Button, Icon } from '../ui';

const BANDS: Band[] = ['A', 'B', 'C'];

/** A cut-off as typed, or null when it isn't a percentage from 1 to 100. */
function parseCutoff(text: string): number | null {
  const n = Number(text.trim().replace(/%$/, '').replace(',', '.'));
  return text.trim() !== '' && Number.isFinite(n) && n >= 1 && n <= 100 ? n : null;
}

/** "What are you aiming for?": pick a letter, and correct its percentage if the course outline differs. */
export function TargetPicker({
  course,
  cutoffs,
  paused,
  onSave,
  onCancel,
}: {
  course: Course;
  cutoffs: Cutoffs;
  paused: boolean;
  onSave: (band: Band, cutoffs: Cutoffs) => void;
  /** Present when a target is already saved and is being changed. */
  onCancel?: () => void;
}) {
  const name = useId();
  const [band, setBand] = useState<Band>(course.targetBand);
  const [text, setText] = useState<Record<Band, string>>({ A: String(cutoffs.A), B: String(cutoffs.B), C: String(cutoffs.C) });
  const [error, setError] = useState<string | null>(null);

  function submit(e: FormEvent) {
    e.preventDefault();
    const [a, b, c] = BANDS.map((x) => parseCutoff(text[x]));
    if (a === null || b === null || c === null) return setError('Each cut-off needs a percentage from 1 to 100.');
    if (!(a > b && b > c)) return setError('A needs to be higher than B, and B higher than C.');
    setError(null);
    onSave(band, { A: a, B: b, C: c });
  }

  return (
    <form onSubmit={submit} noValidate className="mx-auto max-w-2xl text-center">
      <fieldset aria-describedby={`${name}-hint`}>
        <legend className="w-full font-display text-2xl font-extrabold tracking-[-0.02em] text-ink">
          What are you aiming for<span className="sr-only"> in {course.code}</span>?
        </legend>
        <p id={`${name}-hint`} className="mt-1 text-sm text-ink-soft">
          Check the percentages against your {course.code} outline.
        </p>
        <div className="mt-4 grid grid-cols-3 gap-2 sm:gap-3">
          {BANDS.map((b) => {
            const on = b === band;
            return (
              <div key={b} className={`rounded-card border-2 p-2 sm:p-3 ${on ? 'border-brand-700 bg-brand-50' : 'border-line bg-paper-raised'}`}>
                <label className="pressable relative block cursor-pointer rounded-control py-2 has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-brand-700">
                  <input type="radio" name={name} value={b} checked={on} onChange={() => setBand(b)} className="sr-only" />
                  <span className={`block font-display text-4xl leading-none font-extrabold ${on ? 'text-brand-700' : 'text-ink-soft'}`}>{b}</span>
                  <span className={`mt-1 inline-flex h-5 items-center gap-1 text-xs font-bold text-brand-700 ${on ? '' : 'invisible'}`}>
                    <Icon name="check" size={14} strokeWidth={3} /> Target
                  </span>
                </label>
                <label className="mt-1 flex items-center justify-center gap-1 text-sm text-ink-soft">
                  <span className="sr-only">Percentage for {b}</span>
                  from
                  <input
                    type="text"
                    inputMode="decimal"
                    maxLength={5}
                    value={text[b]}
                    onChange={(e) => {
                      setText((t) => ({ ...t, [b]: e.target.value }));
                      setError(null);
                    }}
                    className="nums min-h-11 w-14 rounded-control border-2 border-line-strong bg-paper-raised text-center font-semibold text-ink focus-visible:border-brand-700 focus:outline-none"
                  />
                  %
                </label>
              </div>
            );
          })}
        </div>
      </fieldset>
      {error ? (
        <p role="alert" className="mt-2 flex items-center justify-center gap-1.5 text-sm font-medium text-over">
          <Icon name="alert" size={16} />
          {error}
        </p>
      ) : null}
      <div className="mt-4 flex justify-center gap-2">
        <Button type="submit" disabled={paused} icon={<Icon name="check" size={16} />}>
          Save target
        </Button>
        {onCancel ? (
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        ) : null}
      </div>
    </form>
  );
}
