import { useState, type FormEvent } from 'react';
import type { Band, Cutoffs } from '../../logic/gradePlan';
import type { Course } from '../../types';
import { Button, Icon } from '../ui';

const BANDS: Band[] = ['A', 'B', 'C'];

/** A cut-off as typed, or null when it isn't a percentage from 1 to 100. */
function parseCutoff(text: string): number | null {
  const n = Number(text.trim().replace(/%$/, '').replace(',', '.'));
  return text.trim() !== '' && Number.isFinite(n) && n >= 1 && n <= 100 ? n : null;
}

/** "What are you aiming for?" One tap saves; the percentages can be corrected for the course outline. */
export function TargetStrip({
  course,
  cutoffs,
  current,
  paused,
  onSave,
  onCancel,
}: {
  course: Course;
  cutoffs: Cutoffs;
  /** The saved letter; absent before a target is chosen, so nothing looks picked. */
  current?: Band;
  paused: boolean;
  onSave: (band: Band, cutoffs: Cutoffs) => void;
  onCancel?: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [band, setBand] = useState<Band>(course.targetBand);
  const [text, setText] = useState<Record<Band, string>>({ A: String(cutoffs.A), B: String(cutoffs.B), C: String(cutoffs.C) });
  const [error, setError] = useState<string | null>(null);

  function submit(e: FormEvent) {
    e.preventDefault();
    const [a, b, c] = BANDS.map((x) => parseCutoff(text[x]));
    if (a === null || b === null || c === null) return setError('Each cut-off needs a percentage from 1 to 100.');
    if (!(a > b && b > c)) return setError('A needs to be higher than B, and B higher than C.');
    onSave(band, { A: a, B: b, C: c });
  }

  return (
    <form onSubmit={submit} noValidate className="rounded-card bg-brand-50 px-3 py-2">
      <div role="group" aria-label={`What are you aiming for in ${course.code}?`} className="flex flex-wrap items-center justify-center gap-2">
        <p aria-hidden="true" className="basis-full text-center font-display text-base font-extrabold text-ink sm:mr-1 sm:basis-auto">
          What are you aiming for?
        </p>
        {BANDS.map((b) => {
          const on = editing ? band === b : current === b;
          return editing ? (
            <label key={b} className={`flex items-center gap-1 rounded-control border-2 bg-paper-raised px-2 ${on ? 'border-brand-700' : 'border-line'}`}>
              <button type="button" aria-pressed={on} onClick={() => setBand(b)} className="min-h-10 px-1 font-extrabold text-ink">
                {b}
              </button>
              <input
                type="text"
                inputMode="decimal"
                maxLength={5}
                aria-label={`Percentage for ${b}`}
                value={text[b]}
                onChange={(e) => {
                  setText((t) => ({ ...t, [b]: e.target.value }));
                  setError(null);
                }}
                className="nums min-h-10 w-12 bg-transparent text-center text-base font-semibold text-ink"
              />
              <span aria-hidden="true" className="text-sm text-ink-soft">
                %
              </span>
            </label>
          ) : (
            <button
              key={b}
              type="button"
              disabled={paused}
              aria-pressed={on}
              onClick={() => onSave(b, cutoffs)}
              className={`nums pressable inline-flex min-h-11 items-center gap-1 rounded-control border-2 px-3 font-bold disabled:opacity-60 ${on ? 'border-brand-700 bg-brand-700 text-white' : 'border-line bg-paper-raised text-ink hover:border-brand-600'}`}
            >
              {on ? <Icon name="check" size={14} strokeWidth={3} /> : null}
              {b} {cutoffs[b]}%+
            </button>
          );
        })}
        {editing ? (
          <Button type="submit" size="sm" disabled={paused}>
            Save target
          </Button>
        ) : (
          <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>
            Edit percentages
          </Button>
        )}
        {onCancel ? (
          <Button size="sm" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="mt-1 text-center text-sm font-medium text-over">
          {error}
        </p>
      ) : null}
    </form>
  );
}
