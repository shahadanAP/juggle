import { useEffect, useId, useRef, useState } from 'react';
import { formatDate } from '../../lib/format';
import type { Deliverable } from '../../types';
import { Icon } from '../ui';
import { parseMark, pct, pctNeeded } from './gradeText';

export interface ComponentCardProps {
  deliverable: Deliverable;
  tz: string;
  saved: number | null;
  paused: boolean;
  onSave: (value: number | null) => void;
  /** The mark needed on every open item for the target; null when it can't be worked out. */
  need: number | null;
  /** The least this item needs if every other open item scores 100. */
  floor: number;
  whatIf: boolean;
  tried: number | undefined;
  onTry: (value: number | undefined) => void;
}

/** One graded item: its weight, the mark once it is back, and until then what it needs. */
export function ComponentCard({ deliverable: d, tz, saved, paused, onSave, need, floor, whatIf, tried, onTry }: ComponentCardProps) {
  const id = useId();
  const savedText = saved === null ? '' : String(saved);
  const [text, setText] = useState(savedText);
  const [seen, setSeen] = useState(savedText);
  const [error, setError] = useState<string | null>(null);

  // Undo (or another change) updated the saved mark: show it.
  if (seen !== savedText) {
    setSeen(savedText);
    setText(savedText);
    setError(null);
  }

  function commit() {
    const r = parseMark(text);
    if (!r.ok) return setError(r.message);
    setError(null);
    if (r.value !== saved) onSave(r.value);
    else setText(savedText);
  }

  // Leaving the course or the page with a typed mark still in the field: save it.
  const pending = useRef<() => void>(() => {});
  useEffect(() => {
    pending.current = () => {
      const r = parseMark(text);
      if (!paused && r.ok && r.value !== saved) onSave(r.value);
    };
  });
  useEffect(() => () => pending.current(), []);

  const trying = whatIf && saved === null;
  const slider = tried ?? Math.round(Math.min(100, Math.max(0, need ?? 0)));

  return (
    <li className={`flex min-w-0 flex-col rounded-card border-2 p-2.5 ${saved !== null ? 'border-brand-200 bg-brand-50' : tried !== undefined && whatIf ? 'border-dashed border-brand-600 bg-paper-raised' : 'border-line bg-paper-raised'}`}>
      <label htmlFor={trying ? `${id}-try` : id} className="block">
        <span className="block truncate text-sm font-semibold text-ink" title={d.title}>
          {d.title}
        </span>
        <span className="nums block truncate text-xs text-ink-muted">
          {pct(d.weightPct)}
          <span className="sr-only"> of grade</span>
          {d.due ? ` · ${formatDate(d.due, tz, { weekday: false })}` : d.status === 'TBA' ? ' · date TBA' : ''}
        </span>
      </label>

      {trying ? (
        <div className="mt-2 flex min-h-11 items-center gap-2">
          <input
            id={`${id}-try`}
            type="range"
            min={0}
            max={100}
            value={slider}
            aria-valuetext={tried === undefined ? 'Not tried' : `${tried}%`}
            onChange={(e) => onTry(Number(e.target.value))}
            className="h-11 min-w-0 flex-1 accent-brand-700"
          />
          <span className="nums w-11 text-right text-sm font-bold text-ink">{tried === undefined ? '–' : `${tried}%`}</span>
        </div>
      ) : (
        <div className="mt-2 flex items-center gap-1">
          <input
            id={id}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            placeholder="Mark"
            value={text}
            disabled={paused}
            maxLength={7}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-error` : `${id}-note`}
            onChange={(e) => {
              setText(e.target.value);
              setError(null);
            }}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commit();
            }}
            className={`nums block min-h-11 w-full min-w-0 rounded-control border-2 bg-paper-raised px-3 text-base font-semibold text-ink placeholder:font-normal placeholder:text-ink-muted focus:outline-none focus-visible:border-brand-700 disabled:opacity-60 ${error ? 'border-over' : 'border-line-strong'}`}
          />
          <span aria-hidden="true" className="text-ink-soft">
            %
          </span>
          {saved !== null || text !== '' ? (
            <button
              type="button"
              onClick={() => {
                setText('');
                setError(null);
                if (saved !== null) onSave(null);
              }}
              disabled={paused}
              aria-label={`Clear mark for ${d.title}`}
              className="grid size-11 shrink-0 place-items-center rounded-control text-ink-muted hover:bg-paper-sunk hover:text-ink disabled:opacity-30"
            >
              <Icon name="x" size={18} />
            </button>
          ) : null}
        </div>
      )}

      <div id={`${id}-note`} className="mt-1 min-h-8 text-xs leading-snug">
        {error ? (
          <p id={`${id}-error`} role="alert" className="font-medium text-over">
            {error}
          </p>
        ) : saved !== null ? (
          <p className="nums flex items-center gap-1 font-semibold text-brand-800">
            <Icon name="check-circle" size={14} />
            {pct((saved * d.weightPct) / 100)} of {pct(d.weightPct)} earned
          </p>
        ) : tried !== undefined && whatIf ? (
          <p className="flex items-center justify-between gap-2 text-ink-soft">
            What if, not saved
            <button type="button" onClick={() => onTry(undefined)} className="min-h-9 font-semibold text-brand-700 underline">
              Remove<span className="sr-only"> what-if for {d.title}</span>
            </button>
          </p>
        ) : need !== null ? (
          <>
            <p className="nums text-sm font-bold text-ink">{need <= 0 ? 'Target already secured' : need > 100 ? 'Would need over 100%' : `Need ${pctNeeded(need)}`}</p>
            {whatIf && floor > 0 && floor <= 100 && need <= 100 ? <p className="nums text-ink-muted">At least {pctNeeded(floor)} if others are 100%</p> : null}
          </>
        ) : null}
      </div>
    </li>
  );
}
