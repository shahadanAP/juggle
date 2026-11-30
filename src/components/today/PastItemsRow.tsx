import { useMemo, useState } from 'react';
import { useApp } from '../../lib/appState';
import { formatDate } from '../../lib/format';
import { pastItems } from '../../lib/joinLate';
import { readLocal, writeLocal } from '../../lib/localData';
import type { UserState } from '../../types';
import { plural } from '../imports/rows';
import { usePlanChange } from '../imports/usePlanChange';
import { Banner, Button, Icon } from '../ui';
import { tzOf } from '../week/weekModel';
import { markDone } from './d2lTrack';

const SEEN = 'today:pastItemsSeen';
/** Fewer than this is everyday lateness, shown elsewhere; this row is for a backlog from before Juggle. */
const MIN_ITEMS = 3;
const DAY = 86_400_000;
/** Something due in the last few days may still be handed in late. */
const GRACE_DAYS = 3;

/**
 * Home, for a plan started part-way through the term: graded work whose date passed long ago still
 * counts as open. One quiet line offers to mark it done, all or some, with Undo.
 */
export function PastItemsRow({ state, now }: { state: UserState; now: number }) {
  const { mode, user } = useApp();
  const scope = mode === 'signedIn' ? (user?.id ?? null) : null;
  const tz = tzOf(state.input);
  const plan = usePlanChange();
  const [seen, setSeen] = useState<ReadonlySet<string>>(() => new Set(readLocal<string[]>(scope, SEEN, [])));
  const [open, setOpen] = useState(false);
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const [done, setDone] = useState(0);
  const past = useMemo(() => pastItems(state.input, new Date(now - GRACE_DAYS * DAY).toISOString()).filter((p) => !seen.has(p.item.id)), [state.input, now, seen]);

  if (mode === 'demo') return null;
  if (done > 0 && plan.applied) {
    return (
      <Banner
        tone="success"
        title={`${plural(done, 'item')} marked done`}
        onDismiss={() => {
          setDone(0);
          plan.reset();
        }}
        action={
          plan.canUndo ? (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                plan.undo();
                setDone(0);
              }}
            >
              Undo
            </Button>
          ) : undefined
        }
      >
        Add their marks in Courses to see what you need on the rest.
      </Banner>
    );
  }
  if (past.length < MIN_ITEMS) return null;

  const locked = !!state.lastRebalance;
  const chosen = past.filter((p) => !off.has(p.item.id));
  function finish(list: typeof past) {
    if (plan.apply(markDone(state.input, new Set(list.map((p) => p.item.id))))) setDone(list.length);
  }
  function putAside() {
    const next = new Set([...seen, ...past.map((p) => p.item.id)]);
    writeLocal(scope, SEEN, [...next]);
    setSeen(next);
  }

  if (!open) {
    return (
      <div className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-2 rounded-card border border-line bg-paper-raised px-4 py-2 shadow-card">
        <Icon name="check-circle" size={18} className="shrink-0 text-brand-700" />
        <p className="min-w-48 flex-1 text-sm text-ink">{plural(past.length, 'graded item')} from earlier in the term still {past.length === 1 ? 'shows' : 'show'} as open.</p>
        <Button size="sm" disabled={locked} onClick={() => finish(past)}>
          Mark all done
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
          Choose
        </Button>
      </div>
    );
  }

  return (
    <Banner tone="info" title="Work from earlier in the term" onDismiss={putAside}>
      <p>Untick anything you still owe. Juggle plans no study time for what&apos;s done.</p>
      <ul className="mt-2 divide-y divide-line">
        {past.map(({ course, item }) => (
          <li key={item.id}>
            <label className="flex min-h-11 cursor-pointer items-center gap-3">
              <input
                type="checkbox"
                className="size-5 shrink-0 accent-brand-700"
                checked={!off.has(item.id)}
                onChange={(e) => {
                  const yes = e.target.checked;
                  setOff((all) => {
                    const next = new Set(all);
                    if (yes) next.delete(item.id);
                    else next.add(item.id);
                    return next;
                  });
                }}
              />
              <span className="min-w-0 flex-1 text-sm text-ink">
                <span className="font-semibold">{course.code}</span> {item.title}
                <span className="text-ink-muted"> · was due {item.due ? formatDate(item.due, tz) : ''}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      {plan.error ? <p className="text-sm font-medium text-ink">{plan.error}</p> : null}
      {locked ? <p className="text-sm">Review the change waiting on This week first.</p> : null}
      <div className="mt-2 flex flex-wrap gap-2">
        <Button size="sm" disabled={locked || chosen.length === 0} onClick={() => finish(chosen)} icon={<Icon name="check" size={16} />}>
          Mark {plural(chosen.length, 'item')} done
        </Button>
        <Button size="sm" variant="ghost" onClick={putAside}>
          Not now
        </Button>
      </div>
    </Banner>
  );
}
