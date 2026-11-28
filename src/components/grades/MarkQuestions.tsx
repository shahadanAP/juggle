import { useState, type FormEvent } from 'react';
import { formatDate } from '../../lib/format';
import type { Deliverable } from '../../types';
import { NumberAnswer } from '../flow/NumberAnswer';
import { QuestionCard } from '../flow/QuestionCard';
import { Button, Icon } from '../ui';
import { parseMark, pct } from './gradeText';

/** Marks that may be back, asked one at a time. */
export function MarkQuestions({
  items,
  tz,
  paused,
  onMark,
  onDone,
}: {
  items: Deliverable[];
  tz: string;
  paused: boolean;
  onMark: (d: Deliverable, value: number) => void;
  onDone: () => void;
}) {
  // The list as it was when the questions started: answering one mustn't move the others.
  const [asked] = useState(items);
  const [at, setAt] = useState(0);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const item = asked[at];

  const go = (to: number) => {
    if (to >= asked.length) return onDone();
    setAt(to);
    setText('');
    setError(null);
  };

  function submit(e: FormEvent) {
    e.preventDefault();
    const r = parseMark(text);
    if (!r.ok) return setError(r.message);
    if (r.value === null) return setError('Enter your mark, or choose “Not back yet”.');
    onMark(item, r.value);
    go(at + 1);
  }

  if (!item) return null;
  return (
    <form onSubmit={submit} noValidate>
      <QuestionCard
        focusFirst
        step={item.id}
        done={at}
        total={asked.length}
        question={`What did you get on ${item.title}?`}
        detail={`${pct(item.weightPct)} of your grade${item.due ? ` · due ${formatDate(item.due, tz)}` : ''}`}
        onBack={at > 0 ? () => go(at - 1) : undefined}
        onSkip={() => go(at + 1)}
        skipLabel="Not back yet"
        extra={
          <Button size="sm" variant="ghost" onClick={onDone}>
            See course
          </Button>
        }
      >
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
        <Button type="submit" className="mt-4" disabled={paused} icon={<Icon name="check" size={16} />}>
          Save mark
        </Button>
      </QuestionCard>
    </form>
  );
}
