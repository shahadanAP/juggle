import { useState } from 'react';
import { formatHours } from '../../lib/format';
import type { RescueTask, TaskOutcome } from '../../logic';
import { VERDICT, at, clock, extensionDraft, gapText, pileUp, taskName } from './rescueText';

const DONE = [
  { value: 0, label: 'Not started' },
  { value: 0.25, label: 'A bit done' },
  { value: 0.5, label: 'Half done' },
  { value: 0.75, label: 'Almost done' },
  { value: 1, label: 'Finished' },
];

/**
 * The deadlines top to bottom with the time between each. Each row also takes how far along the
 * student is, which sets the hours the plan has to find.
 */
export function DeadlineList({ tasks, outcomes, progress, onSet, tz }: { tasks: RescueTask[]; outcomes: TaskOutcome[]; progress: Record<string, number>; onSet: (id: string, value: number) => void; tz: string }) {
  const [copied, setCopied] = useState<string | null>(null);
  const open = tasks.filter((t) => t.needH > 0);
  const warning = pileUp(tasks);
  return (
    <div>
      {warning ? <p className="mb-3 text-sm font-semibold text-ink-soft">{warning}.</p> : null}
      <ol aria-label="Deadlines in order" className="overflow-hidden rounded-panel border border-line bg-paper-raised">
        {tasks.map((t) => {
          const before = open[open.indexOf(t) - 1];
          const gap = before && t.needH > 0 ? gapText(before.due, t.due) : null;
          const o = outcomes.find((x) => x.task.id === t.id);
          return (
            <li key={t.id} className="border-line not-first:border-t">
              {gap ? <p className="nums bg-paper-sunk/60 px-4 py-1 text-xs font-semibold text-ink-muted">{gap.text}</p> : null}
              <div className={`grid gap-3 px-4 py-3 sm:grid-cols-[6.5rem_1fr_auto_9rem] sm:items-center ${t.needH === 0 ? 'opacity-55' : ''}`}>
                <p className="nums text-sm font-bold text-ink">
                  {at(t.due, tz, 'ccc LLL d')}
                  <span className="block text-xs font-semibold text-ink-muted">{clock(t.due, tz)}</span>
                </p>
                <div className="min-w-0">
                  <p className="font-bold text-ink">{taskName(t)}</p>
                  <p className="nums text-sm text-ink-muted">{t.needH === 0 ? 'Finished' : `${formatHours(t.needH)} left${o?.finish ? `, done by ${at(o.finish, tz, 'ccc h:mm a')}` : ''}`}</p>
                  {o?.shortH ? (
                    <button type="button" onClick={() => void navigator.clipboard?.writeText(extensionDraft(t, o.shortH, tz)).then(() => setCopied(t.id))} className="mt-0.5 text-sm font-bold text-brand-800 underline underline-offset-2">
                      {copied === t.id ? 'Copied' : 'Copy an extension request'}
                    </button>
                  ) : null}
                </div>
                {o && o.verdict !== 'safe' ? (
                  <p className={`nums justify-self-start rounded-full px-2.5 py-1 text-xs font-bold ${VERDICT[o.verdict].chip}`}>{o.shortH ? `${formatHours(o.shortH)} short` : VERDICT[o.verdict].word}</p>
                ) : (
                  <span />
                )}
                <select aria-label={`How far along is ${taskName(t)}`} value={progress[t.id] ?? 0} onChange={(e) => onSet(t.id, Number(e.target.value))} className="min-h-10 w-full rounded-control border border-line bg-paper-raised px-2 text-sm font-semibold text-ink">
                  {DONE.map((d) => (
                    <option key={d.value} value={d.value}>{d.label}</option>
                  ))}
                </select>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
