import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { formatDate } from '../../lib/format';
import type { Deliverable } from '../../types';
import { NumberAnswer } from '../flow/NumberAnswer';
import { Button, Icon } from '../ui';
import { parseMark, pct } from './gradeText';

/**
 * One mark, one question. A mark typed and left behind (another course, another page) is still saved;
 * "Not back yet" and Back drop it.
 */
export function MarkQuestion({
  item,
  tz,
  saved = null,
  paused,
  kicker,
  hint,
  focus = false,
  onSave,
  onSkip,
  onBack,
  children,
}: {
  item: Deliverable;
  tz: string;
  /** The mark already entered, when it is being corrected. */
  saved?: number | null;
  paused: boolean;
  kicker?: ReactNode;
  /** What this item needs for the target. */
  hint?: string;
  /** Focus the question when it replaces the one just answered. */
  focus?: boolean;
  onSave: (value: number | null) => void;
  onSkip?: () => void;
  onBack?: () => void;
  /** More actions, beside the others. */
  children?: ReactNode;
}) {
  const id = useId();
  const savedText = saved === null ? '' : String(saved);
  const [text, setText] = useState(savedText);
  const [seen, setSeen] = useState(savedText);
  const [error, setError] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  // Set once the student has saved, skipped or gone back: nothing is left to save on the way out.
  const settled = useRef(false);

  // Undo (or another change) updated the saved mark: show it.
  if (seen !== savedText) {
    setSeen(savedText);
    setText(savedText);
    setError(null);
  }

  useEffect(() => {
    if (focus) heading.current?.focus();
  }, []);

  const pending = useRef<() => void>(() => {});
  useEffect(() => {
    pending.current = () => {
      const r = parseMark(text);
      if (!settled.current && !paused && r.ok && r.value !== null && r.value !== saved) onSave(r.value);
    };
  });
  useEffect(() => {
    settled.current = false;
    return () => pending.current();
  }, []);

  const leave = (then: () => void) => () => {
    settled.current = true;
    then();
  };

  function submit(e: FormEvent) {
    e.preventDefault();
    const r = parseMark(text);
    if (!r.ok) return setError(r.message);
    if (r.value === null) return setError(onSkip ? 'Enter your mark, or choose “Not back yet”.' : 'Enter your mark.');
    settled.current = true;
    onSave(r.value);
  }

  return (
    <form onSubmit={submit} noValidate aria-labelledby={id} className="text-center">
      {kicker ? <p className="meta text-brand-700">{kicker}</p> : null}
      <h3 ref={heading} id={id} tabIndex={-1} className="font-display text-xl leading-tight font-extrabold tracking-[-0.02em] text-ink focus:outline-none">
        {saved === null ? 'What did you get on' : 'Your mark for'} {item.title}
        {saved === null ? '?' : ''}
      </h3>
      <p className="nums mt-1 text-sm text-ink-muted">
        {pct(item.weightPct)} of your grade{item.due ? ` · ${formatDate(item.due, tz)}` : ''}
        {hint ? ` · ${hint}` : ''}
      </p>
      <div className="mt-2">
        <NumberAnswer
          label={`Mark for ${item.title}`}
          unit="%"
          step={1}
          max={100}
          placeholder="–"
          value={text}
          error={error}
          disabled={paused}
          onChange={(v) => {
            setText(v);
            setError(null);
          }}
        />
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
        {onBack ? (
          <Button size="sm" variant="ghost" onClick={leave(onBack)} icon={<Icon name="arrow-left" size={16} />}>
            Back
          </Button>
        ) : null}
        <Button type="submit" disabled={paused} icon={<Icon name="check" size={16} />}>
          Save mark
        </Button>
        {onSkip ? (
          <Button size="sm" variant="ghost" onClick={leave(onSkip)}>
            Not back yet
          </Button>
        ) : null}
        {saved !== null ? (
          <Button
            size="sm"
            variant="ghost"
            disabled={paused}
            onClick={leave(() => onSave(null))}
          >
            Clear mark
          </Button>
        ) : null}
        {children}
      </div>
    </form>
  );
}
