import { useState } from 'react';
import { checklistFromText, checklistOf, checklistProgress, withChecklist, type ChecklistItem } from '../../logic/checklist';
import { useApp } from '../../lib/appState';
import type { PlannerInput } from '../../types';
import { Button, Icon } from '../ui';

/**
 * "Before you submit" for one assignment: paste what it asks for and get a list to tick off.
 * Saved on the plan, so it is still there tomorrow. Nothing leaves the device.
 */
export function AssignmentChecklist({ input, deliverableId }: { input: PlannerInput; deliverableId: string }) {
  const { updateInput } = useApp();
  const items = checklistOf(input, deliverableId);
  const [pasting, setPasting] = useState(false);
  const [text, setText] = useState('');
  const save = (next: ChecklistItem[]) => updateInput((i) => withChecklist(i, deliverableId, next));

  if (!items) {
    return (
      <section aria-labelledby="checklist-title" className="mt-5">
        <h3 id="checklist-title" className="meta mb-2 text-ink-muted">Before you submit</h3>
        {pasting ? (
          <div className="space-y-2">
            <label htmlFor="checklist-text" className="block text-sm text-ink-soft">
              Paste the assignment description. Juggle picks out what it asks for.
            </label>
            <textarea
              id="checklist-text"
              rows={5}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="e.g. Write a 1500-word report. Include a title page. Submit one PDF to the Dropbox."
              className="w-full rounded-control border-2 border-line-strong bg-paper-raised p-3 text-sm text-ink focus:outline-none focus-visible:border-brand-700"
            />
            <div className="flex gap-2">
              <Button
                size="sm"
                icon={<Icon name="check" size={16} />}
                onClick={() => {
                  save(checklistFromText(text));
                  setPasting(false);
                  setText('');
                }}
              >
                Make my checklist
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setPasting(false)}>
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <Button size="sm" variant="secondary" icon={<Icon name="check-circle" size={16} />} onClick={() => setPasting(true)}>
            Make a checklist
          </Button>
        )}
      </section>
    );
  }

  const { done, total } = checklistProgress(items);
  return (
    <section aria-labelledby="checklist-title" className="mt-5">
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h3 id="checklist-title" className="meta text-ink-muted">Before you submit</h3>
        <p role="status" className="nums text-sm font-bold text-ink">{done === total ? 'Ready to submit' : `${done} of ${total} checked`}</p>
      </div>
      <div aria-hidden="true" className="mb-2 h-1.5 overflow-hidden rounded-full bg-paper-sunk">
        <div className={`h-full rounded-full ${done === total ? 'bg-ok' : 'bg-brand-600'}`} style={{ width: `${(done / total) * 100}%` }} />
      </div>
      <ul className="space-y-1.5">
        {items.map((item) => (
          <li key={item.id}>
            <label className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-control border border-line px-3 py-2.5 text-sm ${item.done ? 'bg-paper-sunk text-ink-muted' : 'bg-paper-raised text-ink'}`}>
              <input type="checkbox" checked={item.done} onChange={() => save(items.map((x) => (x.id === item.id ? { ...x, done: !x.done } : x)))} className="mt-0.5 size-5 shrink-0 accent-[var(--color-brand-700)]" />
              <span className={item.done ? 'line-through' : ''}>{item.text}</span>
            </label>
          </li>
        ))}
      </ul>
      <Button size="sm" variant="ghost" className="mt-2" onClick={() => save([])}>
        Start over
      </Button>
    </section>
  );
}
