import { useState } from 'react';
import { motion, type PanInfo } from 'motion/react';
import { formatHours } from '../../lib/format';
import { Button, Icon, TextInput } from '../ui';

export interface ActivityDraft {
  id: string;
  title: string;
  minutes: number;
}

const STEP_MIN = 15;
const MIN_MIN = 15;

/** A duration, set by tapping +/- in 15-minute steps rather than typing a number — easier to get
 * right than fiddly free-text time entry. No upper limit: a student knows better than a ceiling
 * would what counts as one activity. */
function DurationStepper({ minutes, onChange }: { minutes: number; onChange: (minutes: number) => void }) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-control border border-line-strong bg-paper-raised px-2 py-1">
      <button
        type="button"
        aria-label="15 minutes less"
        disabled={minutes <= MIN_MIN}
        onClick={() => onChange(Math.max(MIN_MIN, minutes - STEP_MIN))}
        className="grid size-9 shrink-0 place-items-center rounded-control text-ink-soft hover:bg-paper-sunk disabled:opacity-30"
      >
        <Icon name="x" size={14} className="rotate-45" />
      </button>
      <span className="nums flex-1 text-center text-sm font-bold text-ink">{formatHours(minutes / 60)}</span>
      <button
        type="button"
        aria-label="15 minutes more"
        onClick={() => onChange(minutes + STEP_MIN)}
        className="grid size-9 shrink-0 place-items-center rounded-control text-ink-soft hover:bg-paper-sunk"
      >
        <Icon name="plus" size={14} />
      </button>
    </div>
  );
}

/** One not-yet-placed activity: drag it onto a day to schedule it. */
function DraftChip({ draft, onDrag, onDragEnd }: { draft: ActivityDraft; onDrag: (id: string, info: PanInfo, event: unknown) => void; onDragEnd: (id: string) => void }) {
  return (
    <motion.div
      role="button"
      tabIndex={0}
      aria-label={`${draft.title}, ${formatHours(draft.minutes / 60)}: drag onto a day to schedule it`}
      drag
      dragElastic={0.1}
      dragMomentum={false}
      dragSnapToOrigin
      dragTransition={{ bounceStiffness: 420, bounceDamping: 28 }}
      transition={{ type: 'spring', stiffness: 420, damping: 32, mass: 0.7 }}
      whileDrag={{ scale: 1.06, boxShadow: '0 16px 32px rgb(15 16 19 / 0.26)', transition: { type: 'spring', stiffness: 500, damping: 30 } }}
      onDrag={(event, info) => onDrag(draft.id, info, event)}
      onDragEnd={() => onDragEnd(draft.id)}
      className="cursor-grab touch-none rounded-card border border-dashed border-brand-600/60 bg-brand-50 px-3 py-2 select-none active:cursor-grabbing"
    >
      <p className="truncate text-sm font-bold text-ink">{draft.title}</p>
      <p className="nums text-xs text-ink-soft">{formatHours(draft.minutes / 60)} · drag onto a day</p>
    </motion.div>
  );
}

/**
 * Create a quick ad-hoc activity (a title and a duration, not tied to any course) and drag it onto
 * This week's grid to place it. Desktop only, and only while Rearrange is on — the same editing mode
 * as dragging an existing block, not a separate one.
 */
export function ActivityTray({
  drafts,
  onAdd,
  onRemove,
  onDrag,
  onDragEnd,
}: {
  drafts: ActivityDraft[];
  onAdd: (title: string, minutes: number) => void;
  onRemove: (id: string) => void;
  onDrag: (id: string, info: PanInfo, event: unknown) => void;
  onDragEnd: (id: string) => void;
}) {
  const [title, setTitle] = useState('');
  const [minutes, setMinutes] = useState(60);

  function add() {
    const trimmed = title.trim();
    if (!trimmed) return;
    onAdd(trimmed, minutes);
    setTitle('');
    setMinutes(60);
  }

  return (
    <aside aria-label="Add an activity" className="hidden w-64 shrink-0 space-y-3 lg:block">
      <div className="rounded-panel border border-line bg-paper-raised p-3 shadow-card">
        <h2 className="meta text-ink-muted">New activity</h2>
        <form
          className="mt-2 space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <TextInput
            label="What is it?"
            hideLabel
            placeholder="Read Chapter 4"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <DurationStepper minutes={minutes} onChange={setMinutes} />
          <Button type="submit" size="sm" className="w-full" disabled={!title.trim()} icon={<Icon name="plus" size={16} />}>
            Add
          </Button>
        </form>
      </div>
      {drafts.length > 0 ? (
        <div className="space-y-2">
          <p className="text-xs font-semibold text-ink-muted">Drag onto a day to place it</p>
          {drafts.map((d) => (
            <div key={d.id} className="group relative">
              <DraftChip draft={d} onDrag={onDrag} onDragEnd={onDragEnd} />
              <button
                type="button"
                onClick={() => onRemove(d.id)}
                aria-label={`Remove ${d.title}`}
                className="absolute top-1 right-1 grid size-6 place-items-center rounded-full text-ink-soft opacity-0 transition-opacity group-hover:opacity-100 hover:bg-white/70"
              >
                <Icon name="x" size={12} />
              </button>
            </div>
          ))}
        </div>
      ) : null}
    </aside>
  );
}
