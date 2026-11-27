import { Sheet } from '../week/Sheet';
import type { DueDetail } from './dueDetails';

/** Several deadlines share one pin on the ribbon: pick which one to open. */
export function DuePicker({ title, details, onPick, onClose }: { title: string; details: DueDetail[]; onPick: (key: string) => void; onClose: () => void }) {
  return (
    <Sheet title={title} description={`${details.length} deadlines`} onClose={onClose}>
      <ul className="space-y-1.5">
        {details.map((d) => (
          <li key={d.due.key}>
            <button type="button" onClick={() => onPick(d.due.key)} className="flex min-h-12 w-full items-center justify-between gap-3 rounded-control border border-line px-3 py-2 text-left hover:bg-paper-sunk">
              <span className="min-w-0">
                <span className="block truncate font-semibold text-ink">{d.title}</span>
                <span className="block text-xs text-ink-muted">{d.course ? `${d.course.code} · ${d.typeLabel}` : d.typeLabel}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}
