import { useEffect, useRef, useState, type FormEvent } from 'react';
import { formatTimeRange } from '../../lib/format';
import type { ISODateTime, PlanBlock } from '../../types';
import { Button, ErrorState, Icon } from '../ui';
import { ChoiceRow, type ChoiceRowProps } from './ChoiceRow';
import type { CheckInAnswer } from './todayModel';

const OPTIONS: ChoiceRowProps<CheckInAnswer>['options'] = [
  { value: 'done', label: 'Done', icon: 'check-circle', tone: 'ok' },
  { value: 'partly', label: 'Partly', icon: 'tight', tone: 'tight' },
  { value: 'not_done', label: 'Not done', icon: 'refresh', tone: 'neutral' },
];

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

/** The 30-second check-in. Blocks still ahead can be left blank and checked in later. */
export function CheckInForm({ blocks, tz, now, initial, error, onSave, onCancel }: CheckInFormProps) {
  const [answers, setAnswers] = useState<Record<string, CheckInAnswer>>(() => ({ ...initial }));
  const [tried, setTried] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    heading.current?.focus();
  }, []);

  const ahead = (b: PlanBlock) => Date.parse(b.start) > Date.parse(now);
  const missing = blocks.filter((b) => !answers[b.id] && !ahead(b));
  const answered = blocks.filter((b) => answers[b.id]);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (missing.length > 0 || answered.length === 0) {
      setTried(true);
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    onSave(Object.fromEntries(answered.map((b) => [b.id, answers[b.id]])));
  }

  return (
    <form ref={form} onSubmit={submit} noValidate aria-labelledby="checkin-title" className="mt-5 rounded-card border border-brand-100 bg-brand-50/50 p-4 sm:p-5">
      <h3 ref={heading} id="checkin-title" tabIndex={-1} className="font-display text-xl font-bold tracking-[-0.01em] text-ink focus:outline-none">
        How did today go?
      </h3>
      <p className="mt-1 text-sm text-ink-soft">Unfinished work gets new time later, so there&apos;s no wrong answer. Blocks still ahead can be left blank.</p>
      {error ? <ErrorState title="Your check-in wasn't saved" message={error} className="mt-3" /> : null}
      <div className="mt-4 space-y-5">
        {blocks.map((b) => (
          <ChoiceRow
            key={b.id}
            legend={
              <>
                <span className="font-semibold">{b.title}</span>{' '}
                <span className="nums text-ink-soft">{formatTimeRange(b.start, b.end, tz)}</span>
                {ahead(b) ? <span className="text-ink-muted"> · still ahead</span> : null}
              </>
            }
            options={OPTIONS}
            value={answers[b.id]}
            error={tried && !answers[b.id] && (!ahead(b) || answered.length === 0) ? 'Choose one.' : undefined}
            onChange={(v) => setAnswers((a) => ({ ...a, [b.id]: v }))}
          />
        ))}
      </div>
      <div className="mt-5 flex flex-wrap gap-2">
        <Button type="submit" size="sm" icon={<Icon name="check" size={16} />}>
          Save check-in
        </Button>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => setAnswers(Object.fromEntries(blocks.map((b) => [b.id, 'done' as const])))}
        >
          Mark all done
        </Button>
        <Button size="sm" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
