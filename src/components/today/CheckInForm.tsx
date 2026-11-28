import { useState, type FormEvent } from 'react';
import { formatTimeRange } from '../../lib/format';
import type { ISODateTime, PlanBlock } from '../../types';
import { AnswerButtons, type Answer } from '../flow/AnswerButtons';
import { QuestionCard } from '../flow/QuestionCard';
import { Button, ErrorState, Icon } from '../ui';
import type { CheckInAnswer } from './todayModel';

const OPTIONS: Answer<CheckInAnswer>[] = [
  { value: 'done', label: 'Done', icon: 'check' },
  { value: 'partly', label: 'Partly', icon: 'tight' },
  { value: 'not_done', label: 'Not done', icon: 'refresh' },
];
const END = 'end';

export interface CheckInFormProps {
  blocks: PlanBlock[];
  tz: string;
  now: ISODateTime;
  initial?: Record<string, CheckInAnswer>;
  /** Shown when saving failed; the answers stay. */
  error: string | null;
  onSave: (results: Record<string, CheckInAnswer>) => void;
  onCancel: () => void;
}

/** The 30-second check-in, one block at a time. A block still ahead can be left for later. */
export function CheckInForm({ blocks, tz, now, initial, error, onSave, onCancel }: CheckInFormProps) {
  const [answers, setAnswers] = useState<Record<string, CheckInAnswer>>(() => ({ ...initial }));
  const [at, setAt] = useState(() => (blocks.find((b) => !initial?.[b.id]) ?? blocks[0])?.id ?? END);
  const [empty, setEmpty] = useState(false);

  const index = blocks.findIndex((b) => b.id === at);
  const block = blocks[index];
  const ahead = (b: PlanBlock) => Date.parse(b.start) > Date.parse(now);
  const answered = blocks.filter((b) => answers[b.id]);
  const go = (id: string) => {
    setAt(id);
    setEmpty(false);
  };
  const after = (i: number) => blocks[i + 1]?.id ?? END;

  function submit(e: FormEvent) {
    e.preventDefault();
    // A block that is over still needs its answer, wherever the student jumped from.
    const missing = blocks.find((b) => !answers[b.id] && !ahead(b));
    if (missing) return go(missing.id);
    if (answered.length === 0) return setEmpty(true);
    onSave(Object.fromEntries(answered.map((b) => [b.id, answers[b.id]])));
  }

  return (
    <form onSubmit={submit} noValidate aria-label="Check in" className="mt-5 space-y-3">
      {block ? (
        <QuestionCard
          focusFirst
          step={block.id}
          done={index}
          total={blocks.length}
          kicker="How did it go?"
          question={block.title}
          detail={`${formatTimeRange(block.start, block.end, tz)}${ahead(block) ? ' · still ahead' : ''}`}
          onBack={index > 0 ? () => go(blocks[index - 1].id) : undefined}
          onSkip={ahead(block) || answers[block.id] ? () => go(after(index)) : undefined}
          skipLabel={answers[block.id] ? 'Next' : 'Not yet'}
          extra={
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setAnswers(Object.fromEntries(blocks.map((b) => [b.id, 'done' as const])));
                go(END);
              }}
            >
              Mark all done
            </Button>
          }
        >
          <AnswerButtons
            label={`${block.title}, ${formatTimeRange(block.start, block.end, tz)}`}
            options={OPTIONS}
            value={answers[block.id]}
            onAnswer={(value) => {
              setAnswers((a) => ({ ...a, [block.id]: value }));
              go(after(index));
            }}
          />
        </QuestionCard>
      ) : (
        <QuestionCard
          focusFirst
          step={END}
          done={blocks.length}
          total={blocks.length}
          kicker={`${answered.length} of ${blocks.length} answered`}
          question="Save your check-in?"
          detail="Unfinished work gets new time later."
          onBack={() => go(blocks[blocks.length - 1].id)}
        >
          <dl className="grid grid-cols-3 gap-2">
            {OPTIONS.map((o) => (
              <div key={o.value} className="flex flex-col-reverse rounded-card bg-paper-sunk py-2">
                <dt className="text-xs text-ink-muted">{o.label}</dt>
                <dd className="nums font-display text-3xl font-extrabold text-ink">{answered.filter((b) => answers[b.id] === o.value).length}</dd>
              </div>
            ))}
          </dl>
          {empty ? (
            <p role="alert" className="mt-3 text-sm font-medium text-over">
              Answer at least one block.
            </p>
          ) : null}
          <Button type="submit" className="mt-4" icon={<Icon name="check" size={16} />}>
            Save check-in
          </Button>
        </QuestionCard>
      )}
      {error ? <ErrorState title="Your check-in wasn't saved" message={error} /> : null}
      <div className="text-center">
        <Button size="sm" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
