import { formatHours } from '../../lib/format';
import type { Rescue } from '../../logic';
import { Button, Icon } from '../ui';
import { Sheet } from '../week/Sheet';
import { planLines } from './rescueText';

/** Everything the plan changes, listed once more before it goes on the calendar. */
export function ApplySheet({ result, added, tz, onConfirm, onClose }: { result: Rescue; added: number; tz: string; onConfirm: () => void; onClose: () => void }) {
  const lines = planLines(result, added, tz);
  return (
    <Sheet
      title="Put this in your calendar?"
      onClose={onClose}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Not yet</Button>
          <Button onClick={onConfirm} icon={<Icon name="check" size={15} />}>Confirm</Button>
        </div>
      }
    >
      <ul className="list-disc space-y-1 pl-5 text-sm text-ink">
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      {result.plan.shortH ? <p className="mt-3 rounded-card bg-highlight-soft px-3 py-2 text-sm font-bold text-ink">{formatHours(result.plan.shortH)} of work still doesn’t fit.</p> : null}
    </Sheet>
  );
}
