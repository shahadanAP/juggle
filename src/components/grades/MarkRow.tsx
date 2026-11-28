import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import { formatDate } from '../../lib/format';
import type { Deliverable } from '../../types';
import { Button } from '../ui';
import { parseMark, pct } from './gradeText';

const meta = (d: Deliverable, tz: string) => `${pct(d.weightPct)} · ${d.due ? formatDate(d.due, tz, { weekday: false }) : 'date TBA'}`;

/** One graded item as a row. Tap anywhere on it to type its mark. */
export function ItemRow({
  item,
  tz,
  need,
  state,
  disabled,
  focus,
  onOpen,
}: {
  item: Deliverable;
  tz: string;
  /** What it needs for the target, while it has no mark. */
  need: string | null;
  state: { word: string; look: 'mark' | 'add' | 'quiet' | 'tried' };
  disabled: boolean;
  /** Take focus back after the row's field closes. */
  focus: boolean;
  onOpen: () => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (focus) button.current?.focus();
  }, [focus]);
  return (
    <button
      ref={button}
      type="button"
      disabled={disabled}
      onClick={onOpen}
      aria-label={`${item.title}, ${meta(item, tz)}${need ? `, needs ${need}` : ''}, ${state.word}`}
      className="flex min-h-12 w-full items-center gap-3 rounded-control px-2 py-1 text-left hover:bg-paper-sunk disabled:hover:bg-transparent"
    >
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] leading-tight font-semibold text-ink">{item.title}</span>
        <span className="nums block truncate text-xs text-ink-muted">{meta(item, tz)}</span>
      </span>
      {/* Stacked on a phone, so the item's name keeps its room. */}
      <span className="flex shrink-0 flex-col-reverse items-end gap-0.5 sm:flex-row sm:items-center sm:gap-3">
        {need ? <span className="nums text-xs font-semibold text-ink-soft sm:text-[15px]">Need {need}</span> : null}
        {/* "Upcoming" says nothing the date doesn't: what it needs takes its place. */}
        {need && state.look === 'quiet' && state.word !== 'Not back yet' ? null : (
        <span
          className={`nums ${
            state.look === 'mark'
              ? 'font-display text-lg font-extrabold text-ink'
              : state.look === 'add'
                ? 'rounded-full border-2 border-brand-700 px-3 py-0.5 text-sm font-bold text-brand-700'
                : state.look === 'tried'
                  ? 'rounded-full border-2 border-dashed border-brand-600 px-3 py-0.5 text-sm font-bold text-brand-800'
                  : 'text-sm text-ink-muted'
          }`}
        >
          {state.word}
        </span>
        )}
      </span>
    </button>
  );
}

/**
 * The open row. Enter saves and moves on, up and down save and move, Escape cancels. A valid mark left
 * behind (another row, another course, another page) is saved; Cancel and "Not back yet" drop it.
 */
export function MarkEditor({
  item,
  tz,
  need,
  saved,
  paused,
  submitLabel = 'Save',
  onSave,
  onLeave,
  onType,
  onEmpty,
  onMove,
  onCancel,
  children,
}: {
  item: Deliverable;
  tz: string;
  need: string | null;
  saved: number | null;
  paused: boolean;
  submitLabel?: string;
  /** `then` is the row to open next: -1 above, 1 below, or the usual next one. */
  onSave: (value: number, then?: -1 | 1) => void;
  /** A valid mark left behind without pressing Save: keep it, and stay where the student went. */
  onLeave: (value: number) => void;
  /** Every keystroke, for "What if": the mark so far, or null while there isn't one. */
  onType?: (value: number | null) => void;
  /** Enter on an empty field. */
  onEmpty: () => void;
  onMove: (step: -1 | 1) => void;
  onCancel: () => void;
  /** More actions, after Save. `drop` runs one without saving what's typed. */
  children?: (drop: (then: () => void) => () => void) => ReactNode;
}) {
  const id = useId();
  const savedText = saved === null ? '' : String(saved);
  const [text, setText] = useState(savedText);
  const [error, setError] = useState<string | null>(null);
  const [seen, setSeen] = useState(savedText);
  // Undo (or another change) updated the saved mark: show it, so it isn't saved back over the change.
  // Not in "What if", where the value follows the typing.
  if (!onType && seen !== savedText) {
    setSeen(savedText);
    setText(savedText);
    setError(null);
  }
  const initial = useRef(saved);
  const input = useRef<HTMLInputElement>(null);
  // Set once the student has saved or cancelled: nothing is left to save on the way out.
  const settled = useRef(false);
  const latest = useRef<() => void>(() => {});
  useEffect(() => {
    latest.current = () => {
      const r = parseMark(text);
      if (!settled.current && !paused && r.ok && r.value !== null && r.value !== saved) onLeave(r.value);
    };
  });
  useEffect(() => {
    settled.current = false;
    input.current?.focus();
    input.current?.select?.();
    return () => latest.current();
  }, []);

  const drop = (then: () => void) => () => {
    settled.current = true;
    then();
  };
  /** Saves what's typed and goes on. */
  function commit(then?: -1 | 1) {
    const r = parseMark(text);
    if (!r.ok) return setError(r.message);
    settled.current = true;
    if (r.value !== null) onSave(r.value, then);
    else if (then) onMove(then);
    else onEmpty();
  }
  /** Leaves things as they were when the row opened. */
  const cancel = drop(() => {
    onType?.(initial.current);
    onCancel();
  });
  function submit(e: FormEvent) {
    e.preventDefault();
    commit();
  }
  function onKeyDown(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault();
      cancel();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      commit(e.key === 'ArrowDown' ? 1 : -1);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex min-h-12 flex-col justify-center rounded-control border-2 border-brand-700 bg-brand-50 px-2 max-sm:py-2">
      <div className="flex flex-wrap items-center gap-2">
        {/* Shown with Save at the far right, where the pointer already is; Cancel sits away from it. */}
        <label htmlFor={id} className="order-1 min-w-0 flex-1 basis-full sm:basis-32">
          <span className="block truncate text-[15px] leading-tight font-semibold text-ink">{item.title}</span>
          <span className="nums block truncate text-xs text-ink-soft">
            {meta(item, tz)}
            {need ? ` · needs ${need}` : ''}
          </span>
        </label>
        <span className="order-3 flex items-center gap-1">
          <input
            ref={input}
            id={id}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            enterKeyHint="next"
            maxLength={7}
            disabled={paused}
            aria-label={`Mark for ${item.title}`}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-error` : undefined}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setError(null);
              const r = parseMark(e.target.value);
              onType?.(r.ok ? r.value : null);
            }}
            onKeyDown={onKeyDown}
            className={`nums h-10 w-20 rounded-control border-2 bg-paper-raised text-center text-xl font-extrabold text-ink focus:outline-none focus-visible:border-brand-700 ${error ? 'border-over' : 'border-line-strong'}`}
          />
          <span aria-hidden="true" className="text-ink-soft">
            %
          </span>
        </span>
        <Button
          type="submit"
          size="sm"
          className="order-4"
          disabled={paused}
          // A phone keypad has no Enter key: pressing this keeps it up for the next row.
          onPointerDown={(e) => e.preventDefault()}
          onClick={(e) => {
            // A second click on the same spot must not skip an item with nothing typed.
            if (e.detail > 0 && text.trim() === '') {
              e.preventDefault();
              input.current?.focus();
            }
          }}
        >
          {onType ? 'Next' : submitLabel}
        </Button>
        {children?.(drop)}
        <Button size="sm" variant="ghost" className="order-5 sm:order-2" onClick={cancel}>
          Cancel
        </Button>
      </div>
      {error ? (
        <p id={`${id}-error`} role="alert" className="mt-1 text-sm font-medium text-over">
          {error}
        </p>
      ) : null}
    </form>
  );
}

