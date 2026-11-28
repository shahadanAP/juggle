import { flexibilityOf, roomOf, withRoom, type RoomSettings } from '../../../logic';
import type { PlannerInput } from '../../../types';
import { Icon } from '../../ui';

/** One thing a suggestion may or may not change, as a switch with its state in words. */
function Lock({ label, note, open, onChange }: { label: string; note: string; open: boolean; onChange: (open: boolean) => void }) {
  return (
    <li>
      <button type="button" role="switch" aria-checked={open} aria-label={label} onClick={() => onChange(!open)} className={`flex min-h-14 w-full items-center gap-3 rounded-control border px-3 py-2 text-left transition-colors ${open ? 'border-brand-700 bg-brand-50' : 'border-line hover:bg-paper-sunk'}`}>
        <Icon name={open ? 'refresh' : 'lock'} size={16} className={`shrink-0 ${open ? 'text-brand-700' : 'text-ink-muted'}`} />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-ink">{label}</span>
          <span className="block text-xs text-ink-muted">{open ? note : 'Locked'}</span>
        </span>
      </button>
    </li>
  );
}

/** What Juggle may change to make room. Everything not listed here never moves. */
export function LockList({ input, onChange }: { input: PlannerInput; onChange: (next: PlannerInput) => void }) {
  const flex = flexibilityOf(input);
  const movable = roomOf(input).movable ?? [];
  const set = (room: RoomSettings) => onChange(withRoom(input, room));
  const setFlex = (part: RoomSettings['flexibility']) => set({ flexibility: { ...roomOf(input).flexibility, ...part } });
  return (
    <section aria-labelledby="room-locks">
      <h3 id="room-locks" className="mb-2 text-sm font-bold text-ink">What may change</h3>
      <ul className="grid gap-2 sm:grid-cols-2">
        <Lock label="Longer study days" note="Up to 2 h more on busy days" open={flex.extraDayHours > 0} onChange={(open) => setFlex({ extraDayHours: open ? 2 : 0 })} />
        <Lock label="Earlier or later" note="Up to 1 h each way, never into sleep" open={flex.extraWindowH > 0} onChange={(open) => setFlex({ extraWindowH: open ? 1 : 0 })} />
        <Lock label="Free time" note="At least half always stays" open={flex.useFreeTime} onChange={(open) => setFlex({ useFreeTime: open })} />
        {input.protectedBlocks.map((b) => (
          <Lock
            key={b.id}
            label={b.label}
            note="May move within its week"
            open={movable.includes(b.id)}
            onChange={(open) => set({ movable: open ? [...movable, b.id] : movable.filter((id) => id !== b.id) })}
          />
        ))}
      </ul>
      <p className="mt-2 text-xs text-ink-muted">Sleep, classes, exams, meals and travel never move. Shifts only change if your manager agrees.</p>
    </section>
  );
}
