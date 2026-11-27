import { useId, useState } from 'react';
import { formatHours } from '../../lib/format';
import type { ISODate, PlannerInput, ScheduleResult } from '../../types';
import { Button, ButtonLink, Card, Icon } from '../ui';
import { calmTimes, managerDraft } from './weekText';

export interface UnplacedCardProps {
  input: PlannerInput;
  schedule: ScheduleResult;
  weekStart: ISODate;
}

/** Work that didn't fit, with the ranked options. Never hidden. */
export function UnplacedCard({ input, schedule, weekStart }: UnplacedCardProps) {
  const [draftFor, setDraftFor] = useState<number | null>(null);
  if (schedule.unplaced.length === 0) return null;
  const total = schedule.unplaced.reduce((s, u) => s + u.hours, 0);

  return (
    <Card
      title="Unplaced hours"
      description={`${formatHours(total)} of work didn't fit before its deadline. Juggle won't drop it, so here are ways to make room.`}
      className="border-tight-line"
    >
      <ul className="space-y-2" aria-label="Work that didn't fit">
        {schedule.unplaced.map((u) => (
          <li key={u.taskId} className="flex items-start gap-3 rounded-control border border-tight-line bg-tight-bg/50 px-3 py-2.5">
            <Icon name="alert" size={18} className="mt-0.5 shrink-0 text-tight" />
            <div className="min-w-0">
              <p className="font-medium text-ink">
                {u.title} <span className="nums font-normal whitespace-nowrap text-ink-soft">· {formatHours(u.hours)}</span>
              </p>
              <p className="text-sm text-ink-soft">{calmTimes(u.reason)}</p>
            </div>
          </li>
        ))}
      </ul>

      {schedule.options.length > 0 ? (
        <>
          <h3 className="mt-6 mb-2 font-display text-lg font-semibold text-ink">Options, best first</h3>
          <ol className="space-y-2">
            {schedule.options.map((o, i) => (
              <li key={`${o.kind}-${i}`} className="rounded-control border border-line bg-paper px-3 py-2.5">
                <div className="flex items-start gap-3">
                  <span className="nums inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-700 font-display text-sm font-bold text-white" aria-hidden="true">
                    {i + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-ink">{o.text}</p>
                    <p className="nums text-sm text-ink-soft">Frees {formatHours(o.hoursFreed)}</p>
                    {o.kind === 'shift_message' ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        className="mt-2"
                        icon={<Icon name="mail" size={16} />}
                        aria-expanded={draftFor === i}
                        onClick={() => setDraftFor((cur) => (cur === i ? null : i))}
                      >
                        Message your manager
                      </Button>
                    ) : null}
                  </div>
                </div>
                {o.kind === 'shift_message' && draftFor === i ? (
                  <ManagerDraftPanel initial={managerDraft(input, weekStart, o)} weekStart={weekStart} onClose={() => setDraftFor(null)} />
                ) : null}
              </li>
            ))}
          </ol>
        </>
      ) : null}
    </Card>
  );
}

/** Editable message + Copy. Juggle never sends it. */
export function ManagerDraftPanel({ initial, weekStart, onClose }: { initial: string; weekStart?: ISODate; onClose: () => void }) {
  const id = useId();
  const [text, setText] = useState(initial);
  const [copy, setCopy] = useState<'idle' | 'copied' | 'failed'>('idle');

  async function onCopy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopy('copied');
    } catch {
      const el = document.getElementById(id) as HTMLTextAreaElement | null;
      el?.select();
      setCopy('failed');
    }
  }

  return (
    <section aria-label="Message your manager" className="mt-3 space-y-2 border-t border-line pt-3">
      <label htmlFor={id} className="block text-sm font-medium text-ink">
        Message your manager
      </label>
      <p id={`${id}-hint`} className="text-sm text-ink-muted">
        A starting point you can edit. Juggle never sends it for you.
      </p>
      <textarea
        id={id}
        aria-describedby={`${id}-hint`}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setCopy('idle');
        }}
        rows={7}
        className="block w-full rounded-control border border-line-strong bg-paper-raised px-3.5 py-2.5 text-base text-ink transition-colors hover:border-ink-muted focus:outline-none focus-visible:border-brand-700"
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={() => void onCopy()} icon={<Icon name={copy === 'copied' ? 'check' : 'copy'} size={16} />}>
          {copy === 'copied' ? 'Copied' : 'Copy message'}
        </Button>
        {weekStart ? (
          <ButtonLink size="sm" variant="secondary" to={`/message?week=${weekStart}`}>
            Get a fuller draft
          </ButtonLink>
        ) : null}
        <Button size="sm" variant="ghost" onClick={onClose}>
          Close
        </Button>
        <span role="status" className="text-sm text-ink-soft">
          {copy === 'copied' ? 'Copied. Paste it into your usual chat with your manager.' : null}
          {copy === 'failed' ? "Couldn't copy automatically. The text is selected, so copy it yourself." : null}
        </span>
      </div>
    </section>
  );
}

