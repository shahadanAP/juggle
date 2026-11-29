import { useState, type FormEvent } from 'react';
import { formatTimeRange } from '../../lib/format';
import type { ClassAnswer, ISODateTime, PlanBlock } from '../../types';
import { AnswerButtons, type Answer } from '../flow/AnswerButtons';
import { QuestionCard } from '../flow/QuestionCard';
import { Button, ErrorState, Icon } from '../ui';
import type { CheckInAnswer, ClassToAsk } from './todayModel';

const OPTIONS: Answer<CheckInAnswer>[] = [
  { value: 'done', label: 'Done', icon: 'check' },
  { value: 'partly', label: 'Partly', icon: 'tight' },
  { value: 'not_done', label: 'Not done', icon: 'refresh' },
];
const CLASS_OPTIONS: Answer<ClassAnswer>[] = [
  { value: 'went', label: 'Went', icon: 'check' },
  { value: 'missed', label: 'Missed', icon: 'x' },
  { value: 'cancelled', label: 'Cancelled', icon: 'calendar' },
];
const END = 'end';
const CLASSES = 'classes';

export interface CheckInFormProps {
  blocks: PlanBlock[];
  /** Classes that happened today: one step asks how they went (assumed "went"). */
  classes?: ClassToAsk[];
  tz: string;
  now: ISODateTime;
  initial?: Record<string, CheckInAnswer>;
  initialClasses?: Record<string, ClassAnswer>;
  /** Shown when saving failed; the answers stay. */
  error: string | null;
  onSave: (results: Record<string, CheckInAnswer>, classes?: Record<string, ClassAnswer>) => void;
  onCancel: () => void;
}

/**
 * The 30-second check-in, one block at a time, then one step for today's classes. A block still ahead
 * can be left for later. A class is counted as attended unless the student says otherwise.
 */
export function CheckInForm({ blocks, classes = [], tz, now, initial, initialClasses, error, onSave, onCancel }: CheckInFormProps) {
  const hasClasses = classes.length > 0;
  const [answers, setAnswers] = useState<Record<string, CheckInAnswer>>(() => ({ ...initial }));
  const [classAnswers, setClassAnswers] = useState<Record<string, ClassAnswer>>(() =>
    Object.fromEntries(classes.map((c) => [c.key, initialClasses?.[c.key] ?? 'went'])),
  );
  const [at, setAt] = useState(() => (blocks.find((b) => !initial?.[b.id]) ?? blocks[0])?.id ?? (hasClasses ? CLASSES : END));
  const [empty, setEmpty] = useState(false);

  const index = blocks.findIndex((b) => b.id === at);
  const block = blocks[index];
  const steps = blocks.length + (hasClasses ? 1 : 0);
  const ahead = (b: PlanBlock) => Date.parse(b.start) > Date.parse(now);
  const answered = blocks.filter((b) => answers[b.id]);
  const go = (id: string) => {
    setAt(id);
    setEmpty(false);
  };
  const afterBlocks = hasClasses ? CLASSES : END;
  const after = (i: number) => blocks[i + 1]?.id ?? afterBlocks;
  const lastBlock = blocks[blocks.length - 1]?.id;
  const missed = classes.filter((c) => classAnswers[c.key] === 'missed');
  const cancelled = classes.filter((c) => classAnswers[c.key] === 'cancelled');

  function submit(e: FormEvent) {
    e.preventDefault();
    // A block that is over still needs its answer, wherever the student jumped from.
    const missing = blocks.find((b) => !answers[b.id] && !ahead(b));
    if (missing) return go(missing.id);
    if (answered.length === 0 && !hasClasses) return setEmpty(true);
    onSave(Object.fromEntries(answered.map((b) => [b.id, answers[b.id]])), hasClasses ? classAnswers : undefined);
  }

  return (
    <form onSubmit={submit} noValidate aria-label="Check in" className="mt-5 space-y-3">
      {block ? (
        <QuestionCard
          focusFirst
          step={block.id}
          done={index}
          total={steps}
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
                go(afterBlocks);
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
      ) : at === CLASSES && hasClasses ? (
        <QuestionCard
          focusFirst
          step={CLASSES}
          done={blocks.length}
          total={steps}
          question={classes.length === 1 ? 'Your class today' : 'Your classes today'}
          detail="Juggle counts you as there. Change any you missed or that didn't happen."
          onBack={lastBlock ? () => go(lastBlock) : undefined}
          onSkip={() => go(END)}
          skipLabel="Next"
        >
          <ul className="space-y-4">
            {classes.map((c) => (
              <li key={c.key}>
                <p className="mb-1.5 text-sm font-semibold text-ink">
                  {c.code} <span className="nums font-normal text-ink-soft">{formatTimeRange(c.start, c.end, tz)}</span>
                </p>
                <AnswerButtons
                  compact
                  label={`${c.code} class, ${formatTimeRange(c.start, c.end, tz)}`}
                  options={CLASS_OPTIONS}
                  value={classAnswers[c.key]}
                  onAnswer={(value) => setClassAnswers((a) => ({ ...a, [c.key]: value }))}
                />
              </li>
            ))}
          </ul>
        </QuestionCard>
      ) : (
        <QuestionCard
          focusFirst
          step={END}
          done={steps}
          total={steps}
          kicker={blocks.length > 0 ? `${answered.length} of ${blocks.length} answered` : undefined}
          question="Save your check-in?"
          detail={blocks.length > 0 ? 'Unfinished work gets new time later.' : undefined}
          onBack={() => go(hasClasses ? CLASSES : lastBlock)}
        >
          {blocks.length > 0 ? (
            <dl className="grid grid-cols-3 gap-2">
              {OPTIONS.map((o) => (
                <div key={o.value} className="flex flex-col-reverse rounded-card bg-paper-sunk py-2">
                  <dt className="text-xs text-ink-muted">{o.label}</dt>
                  <dd className="nums font-display text-3xl font-extrabold text-ink">{answered.filter((b) => answers[b.id] === o.value).length}</dd>
                </div>
              ))}
            </dl>
          ) : null}
          {hasClasses ? (
            <ul className="mt-3 space-y-1 text-sm text-ink">
              {missed.length === 0 && cancelled.length === 0 ? (
                <li className="flex items-center gap-1.5">
                  <Icon name="check" size={16} className="text-brand-700" />
                  {classes.length === 1 ? 'You went to your class.' : `You went to all ${classes.length} classes.`}
                </li>
              ) : null}
              {missed.map((c) => (
                <li key={c.key} className="flex items-start gap-1.5">
                  <Icon name="refresh" size={16} className="mt-0.5 shrink-0 text-brand-700" />
                  <span>Missed {c.code}: Juggle plans time to catch up before it meets again.</span>
                </li>
              ))}
              {cancelled.map((c) => (
                <li key={c.key} className="flex items-start gap-1.5">
                  <Icon name="calendar" size={16} className="mt-0.5 shrink-0 text-brand-700" />
                  <span>{c.code} was cancelled: that time is free.</span>
                </li>
              ))}
            </ul>
          ) : null}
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
