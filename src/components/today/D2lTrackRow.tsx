import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../lib/appState';
import { getExtensionStatus } from '../../lib/d2l/extension';
import { formatDate, formatDayTime, formatHours } from '../../lib/format';
import { readLocal, writeLocal } from '../../lib/localData';
import type { D2lSnapshot, UserState } from '../../types';
import { taskHours } from '../imports/planChange';
import { plural } from '../imports/rows';
import { usePlanChange } from '../imports/usePlanChange';
import { Banner, Button, Icon } from '../ui';
import { tzOf } from '../week/weekModel';
import { d2lTrack, markDone, type TrackItem } from './d2lTrack';

const SEEN = 'today:d2lTrackSeen';

/**
 * Home: "Are you on track, by D2L?" One quiet line when D2L shows an assignment handed in that the
 * plan still has open, or one past due with no hand-in. Opening it offers Mark done (the plan frees
 * that prep time, with Undo) or a calm "I handed it in another way". Nothing changes on its own.
 */
export function D2lTrackRow({ state, now }: { state: UserState; now: number }) {
  const { mode, user } = useApp();
  const scope = mode === 'signedIn' ? (user?.id ?? null) : null;
  const tz = tzOf(state.input);
  const plan = usePlanChange();
  const [snapshot, setSnapshot] = useState<D2lSnapshot | null>(null);
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState<ReadonlySet<string>>(() => new Set(readLocal<string[]>(scope, SEEN, [])));
  const [done, setDone] = useState<{ names: string[]; freed: number } | null>(null);

  useEffect(() => {
    let live = true;
    void getExtensionStatus().then((s) => {
      if (live && s?.snapshot) setSnapshot(s.snapshot);
    });
    return () => {
      live = false;
    };
  }, []);

  const track = useMemo(() => (snapshot ? d2lTrack(snapshot, state.input, tz, now, seen) : null), [snapshot, state.input, tz, now, seen]);

  function settle(items: TrackItem[]) {
    const next = new Set([...seen, ...items.map((i) => i.key)]);
    writeLocal(scope, SEEN, [...next]);
    setSeen(next);
  }

  function finish(items: TrackItem[]) {
    const ids = new Set(items.map((i) => i.deliverable.id));
    const prep = [...ids].map((id) => `prep:${id}`);
    const before = state.schedule ? taskHours(state.schedule, prep).planned : 0;
    const change = plan.apply(markDone(state.input, ids));
    if (!change) return;
    setDone({ names: items.map((i) => i.deliverable.title), freed: Math.max(0, before - taskHours(change.after.schedule, prep).planned) });
  }

  if (done) {
    return (
      <Banner
        tone="success"
        title={done.names.length === 1 ? `${done.names[0]} is done` : `${plural(done.names.length, 'assignment')} marked done`}
        onDismiss={() => {
          setDone(null);
          plan.reset();
        }}
        action={
          plan.canUndo ? (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                plan.undo();
                setDone(null);
              }}
            >
              Undo
            </Button>
          ) : undefined
        }
      >
        {done.freed > 0 ? `${formatHours(done.freed)} of prep came off your plan.` : 'Your plan no longer saves time for it.'}
      </Banner>
    );
  }

  if (!track || (track.handedIn.length === 0 && track.missing.length === 0)) return null;
  const { handedIn, missing } = track;
  const locked = !!state.lastRebalance;

  if (!open) {
    const parts = [handedIn.length > 0 ? `${plural(handedIn.length, 'assignment')} handed in` : '', missing.length > 0 ? `${missing.length} past due with no hand-in` : ''].filter(Boolean);
    return (
      <div className="flex min-h-12 items-center gap-3 rounded-card border border-line bg-paper-raised px-4 py-2 shadow-card">
        <Icon name="check-circle" size={18} className="shrink-0 text-brand-700" />
        <p className="min-w-0 flex-1 text-sm text-ink">From D2L: {parts.join(' · ')}.</p>
        <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
          Review
        </Button>
      </div>
    );
  }

  return (
    <Banner tone="info" onDismiss={() => settle([...handedIn, ...missing])}>
      <div className="space-y-4">
        {handedIn.length > 0 ? (
          <section aria-label="Handed in on D2L">
            <p className="font-bold">{handedIn.length === 1 ? 'You handed this in on D2L' : `You handed in ${handedIn.length} on D2L`}</p>
            <p className="text-sm text-ink-soft">Mark them done and Juggle stops saving prep time for them.</p>
            <ul className="mt-2 space-y-2">
              {handedIn.map((i) => (
                <li key={i.key} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="rounded-md bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-800">{i.course.code}</span>
                  <span className="min-w-0 flex-1 text-sm">
                    <span className="font-medium text-ink">{i.deliverable.title}</span>
                    <span className="text-ink-muted"> · handed in {i.submittedAt ? formatDayTime(i.submittedAt, tz) : ''}</span>
                  </span>
                  <Button size="sm" variant="secondary" disabled={locked} onClick={() => finish([i])} icon={<Icon name="check" size={16} />} aria-label={`Mark done: ${i.deliverable.title}`}>
                    Mark done
                  </Button>
                </li>
              ))}
            </ul>
            {handedIn.length > 1 ? (
              <Button size="sm" className="mt-2" disabled={locked} onClick={() => finish(handedIn)} icon={<Icon name="check" size={16} />}>
                Mark all {handedIn.length} done
              </Button>
            ) : null}
          </section>
        ) : null}
        {missing.length > 0 ? (
          <section aria-label="Past due with no hand-in">
            <p className="font-bold">{missing.length === 1 ? 'Past due, and D2L shows no hand-in' : `${missing.length} past due, and D2L shows no hand-in`}</p>
            <p className="text-sm text-ink-soft">If you handed it in on paper or by email, mark it done. If not, it may still be worth sending; check the late policy in the outline.</p>
            <ul className="mt-2 space-y-2">
              {missing.map((i) => (
                <li key={i.key} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="rounded-md bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-800">{i.course.code}</span>
                  <span className="min-w-0 flex-1 text-sm">
                    <span className="font-medium text-ink">{i.deliverable.title}</span>
                    <span className="text-ink-muted"> · was due {i.deliverable.due ? formatDate(i.deliverable.due, tz) : ''}</span>
                  </span>
                  <Button size="sm" variant="secondary" disabled={locked} onClick={() => finish([i])} aria-label={`I handed in ${i.deliverable.title} another way`}>
                    I handed it in another way
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => settle([i])} aria-label={`Not yet: ${i.deliverable.title}`}>
                    Not yet
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        {plan.error ? <p className="text-sm font-medium text-ink">{plan.error}</p> : null}
        {locked ? <p className="text-sm text-ink-soft">Review the change waiting on This week first.</p> : null}
      </div>
    </Banner>
  );
}
