import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useApp } from '../../lib/appState';
import { followUpsDue, isNotImplemented } from '../../lib/engine';
import { formatHours, nowIso, todayIso } from '../../lib/format';
import type { ApplicationTask, PipelineStage, PlannerInput, ScheduleResult, UserState } from '../../types';
import { PackPicker } from '../packs/PackPicker';
import { Banner, Button, ButtonLink, Card, EmptyState, Icon, PageHeader } from '../ui';
import { Celebrate } from '../motion';
import { tzOf } from '../week/weekModel';
import { ApplicationCard } from './ApplicationCard';
import { ApplicationSheet } from './ApplicationSheet';
import { FollowUpSheet } from './FollowUpSheet';
import { PlanChangeNotice } from './PlanGate';
import {
  STAGES,
  STAGE_LABEL,
  appFromForm,
  appName,
  appsByStage,
  moveApplication,
  newAppId,
  withFollowUpNote,
  type AppForm,
} from './pipelineModel';
import { rebuildForApplications, rebuildPlan } from './planRebuild';
import { STAGE_LOOK } from './stageLook';
import { useCardDrag } from './useCardDrag';

interface UndoEntry {
  text: string;
  before: { input: PlannerInput; schedule: ScheduleResult | null };
  after: { input: PlannerInput; schedule: ScheduleResult | null };
}

interface Notice {
  tone: 'success' | 'info' | 'warning';
  text: string;
}

type Open = { kind: 'add' } | { kind: 'edit'; id: string } | { kind: 'followUp'; id: string } | null;

function changeError(err: unknown): string {
  return isNotImplemented(err)
    ? "Moving cards isn't available in this version yet. Nothing changed."
    : "Juggle couldn't make that change. Nothing changed, so you can try again.";
}

/** "Freed 3 h in your plan." / "Planned 3 h for it." / "" when nothing in the plan changed. */
function planLine(before: number, after: number): string {
  const diff = Math.round((after - before) * 10) / 10;
  if (diff <= -0.1) return ` Freed ${formatHours(-diff)} in your plan.`;
  if (diff >= 0.1) return ` Planned ${formatHours(diff)} for it.`;
  return '';
}

/**
 * The pipeline board (`/pipeline`, FR-12). Stage tabs with one list on phones, five columns from `lg`.
 * Every change updates the applications and the schedule in one step (`updateState`) and can be undone.
 */
export function PipelineBoard({ state }: { state: UserState }) {
  const { updateState, canUndo: paused } = useApp();
  const { input, schedule } = state;
  const tz = tzOf(input);
  const today = todayIso(tz);
  const apps = input.applications;

  const [stage, setStage] = useState<PipelineStage>('researching');
  const [open, setOpen] = useState<Open>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [undoStack, setUndoStack] = useState<UndoEntry[]>([]);
  const [staleInput, setStaleInput] = useState<PlannerInput | null>(null);
  // Bumped when a card reaches Offer: a short burst of juggling balls on the Offer header.
  const [offerBurst, setOfferBurst] = useState(0);
  const noticeRef = useRef<HTMLDivElement>(null);

  const byStage = useMemo(() => appsByStage(apps), [apps]);
  const followUps = useMemo<{ ids: Set<string>; failed: boolean }>(() => {
    try {
      return { ids: new Set(followUpsDue(apps, today).map((a) => a.id)), failed: false };
    } catch {
      return { ids: new Set(), failed: true };
    }
  }, [apps, today]);

  // Moving or deleting a card removes the control that had focus: bring focus to the result.
  useEffect(() => {
    if (notice) noticeRef.current?.focus({ preventScroll: true });
  }, [notice]);

  /** Saves new input + schedule in one step and remembers how to undo it. */
  function commit(next: PlannerInput, text: string): void {
    const rebuilt = rebuildForApplications(input, next, schedule, nowIso());
    const after = { input: next, schedule: rebuilt.schedule };
    updateState((s) => ({ ...s, ...after }));
    setUndoStack((stack) => [...stack, { text, before: { input, schedule }, after }]);
    setStaleInput(rebuilt.stale ? next : null);
    setNotice(
      rebuilt.stale
        ? { tone: 'warning', text: `${text} Juggle couldn't replan your study time, so new work isn't in your plan yet.` }
        : { tone: 'success', text: `${text}${planLine(rebuilt.hoursBefore, rebuilt.hoursAfter)}` },
    );
  }

  function replaceApp(next: ApplicationTask): PlannerInput {
    return { ...input, applications: apps.map((a) => (a.id === next.id ? next : a)) };
  }

  function move(id: string, to: PipelineStage) {
    const app = apps.find((a) => a.id === id);
    if (!app || app.stage === to || paused) return;
    try {
      commit(replaceApp(moveApplication(app, to, nowIso())), `Moved ${appName(app)} to ${STAGE_LABEL[to]}.`);
      if (to === 'offer') setOfferBurst((n) => n + 1);
    } catch (err) {
      setNotice({ tone: 'warning', text: changeError(err) });
    }
  }

  function save(existing: ApplicationTask | null, form: AppForm): string | null {
    try {
      const next = appFromForm(form, existing, existing?.id ?? newAppId(), nowIso(), tz);
      if (existing) commit(replaceApp(next), `Saved changes to ${appName(next)}.`);
      else {
        commit({ ...input, applications: [...apps, next] }, `Added ${appName(next)}.`);
        setStage(next.stage);
      }
      setOpen(null);
      return null;
    } catch (err) {
      return isNotImplemented(err)
        ? "That stage isn't available in this version yet. Nothing changed, and your entries are still here."
        : "Juggle couldn't save this. Your entries are still here, so you can try again.";
    }
  }

  function remove(app: ApplicationTask) {
    setOpen(null);
    commit({ ...input, applications: apps.filter((a) => a.id !== app.id) }, `Deleted ${appName(app)}.`);
  }

  function markFollowedUp(app: ApplicationTask) {
    setOpen(null);
    commit(replaceApp(withFollowUpNote(app, today, tz)), `Marked ${appName(app)} as followed up.`);
  }

  function applyPackInput(next: PlannerInput) {
    if (paused) return;
    const added = next.applications.length - apps.length;
    commit(next, added === 1 ? 'Added 1 application from a pack.' : added > 1 ? `Added ${added} applications from a pack.` : 'Pack applied.');
  }

  const top = undoStack[undoStack.length - 1];
  // Undo only while nothing else has changed since (another screen could have).
  const undoable = !!top && !paused && input === top.after.input && schedule === top.after.schedule;

  function undo() {
    if (!top || !undoable) return;
    updateState((s) => ({ ...s, ...top.before }));
    setUndoStack((stack) => stack.slice(0, -1));
    setStaleInput(null);
    setNotice({ tone: 'info', text: `Undone: ${top.text}` });
  }

  function retryPlan() {
    const rebuilt = rebuildPlan(input, schedule, nowIso(), { release: () => false });
    if (rebuilt.stale) {
      setNotice({ tone: 'warning', text: "Juggle still couldn't replan your study time. Your board is saved; try again later." });
      return;
    }
    const before = { input, schedule };
    const after = { input, schedule: rebuilt.schedule };
    updateState((s) => ({ ...s, schedule: rebuilt.schedule }));
    setUndoStack((stack) => [...stack, { text: 'Plan updated.', before, after }]);
    setStaleInput(null);
    setNotice({ tone: 'success', text: 'Your plan is up to date with the board.' });
  }

  const { drag, ghostRef, begin } = useCardDrag(move);
  const openApp = open && open.kind !== 'add' ? (apps.find((a) => a.id === open.id) ?? null) : null;
  const returnFocus = () => noticeRef.current ?? document.getElementById('pipeline-add');

  const header = (
    <PageHeader
      kicker="Pipeline"
      title="Your applications"
      icon="briefcase"
      lead="Keep every application in one place. Work you've sent stops taking time in your plan."
      actions={
        <>
          <Button id="pipeline-add" disabled={paused} icon={<Icon name="plus" size={18} />} onClick={() => setOpen({ kind: 'add' })}>
            Add application
          </Button>
          <ButtonLink to="/import/posting" variant="secondary">
            Add from a posting
          </ButtonLink>
        </>
      }
    />
  );

  return (
    <div>
      {header}
      <div className="space-y-4">
        <PlanChangeNotice />

        {followUps.ids.size > 0 ? (
          <p className="inline-flex items-center gap-2 text-sm text-ink-soft">
            <Icon name="bell" size={16} className="text-tight" />
            <span className="highlight nums font-semibold text-ink">
              {followUps.ids.size === 1 ? '1 follow-up due' : `${followUps.ids.size} follow-ups due`}
            </span>{' '}
            in Applied
          </p>
        ) : null}

        {followUps.failed && apps.some((a) => a.stage === 'applied') ? (
          <p className="text-sm text-ink-soft">Follow-up reminders aren&apos;t available right now. Your cards are fine.</p>
        ) : null}

        {apps.length === 0 ? (
          <EmptyState
            icon="briefcase"
            title="No applications yet"
            description="Add a posting you're interested in, and Juggle plans time for it before the deadline."
          />
        ) : (
          <>
            {/* Phones and tablets: one stage at a time. The tabs stay in view and accept dragged cards. */}
            <div className="sticky top-[calc(3.8rem+env(safe-area-inset-top))] z-20 -mx-4 bg-paper/95 px-4 py-2 backdrop-blur-sm lg:hidden">
              <div role="group" aria-label="Stage" className="grid grid-cols-6 gap-2 sm:grid-cols-5">
                {STAGES.map((s, i) => {
                  const look = STAGE_LOOK[s.value];
                  const selected = stage === s.value;
                  return (
                    <button
                      key={s.value}
                      type="button"
                      data-drop-stage={s.value}
                      aria-pressed={selected}
                      onClick={() => setStage(s.value)}
                      className={`relative inline-flex min-h-11 items-center justify-center gap-1 rounded-control border-2 px-0.5 text-[13px] transition-colors min-[400px]:text-sm duration-150 sm:col-span-1 ${
                        i < 3 ? 'col-span-2' : 'col-span-3'
                      } ${
                        drag?.over === s.value
                          ? 'border-brand-700 bg-brand-100 font-semibold text-brand-900'
                          : selected
                            ? `${look.border} ${look.strip} font-semibold`
                            : 'border-line bg-paper-raised font-medium text-ink-soft hover:border-line-strong'
                      }`}
                    >
                      {s.label}
                      <span
                        className={`nums inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-xs font-semibold ${
                          selected ? look.tile : 'bg-paper-sunk text-ink-soft'
                        }`}
                      >
                        {byStage[s.value].length}
                        <span className="sr-only"> {byStage[s.value].length === 1 ? 'application' : 'applications'}</span>
                      </span>
                      {s.value === 'offer' ? <Celebrate burst={offerBurst} /> : null}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid gap-3 lg:grid-cols-5 lg:gap-2">
              {STAGES.map((s) => {
                const list = byStage[s.value];
                const over = drag?.over === s.value;
                const look = STAGE_LOOK[s.value];
                return (
                  <section
                    key={s.value}
                    aria-labelledby={`stage-${s.value}`}
                    data-drop-stage={s.value}
                    className={`min-w-0 rounded-card p-2 transition-colors duration-150 ${
                      over ? 'bg-brand-100 outline-2 outline-brand-700 outline-dashed' : 'bg-paper-sunk/70'
                    } ${stage === s.value ? '' : 'hidden lg:block'}`}
                  >
                    <h2
                      id={`stage-${s.value}`}
                      className={`relative mb-2 flex items-center gap-2 rounded-[14px] py-1.5 pr-2 pl-1.5 font-display text-base font-semibold lg:gap-1.5 lg:text-[15px] ${look.strip}`}
                    >
                      <span aria-hidden="true" className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] lg:h-7 lg:w-7 lg:rounded-[8px] ${look.tile}`}>
                        <Icon name={look.icon} size={16} />
                      </span>
                      <span className="min-w-0 flex-1 truncate">{s.label}</span>
                      <span className={`nums inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 font-sans text-xs font-bold ${look.tile}`}>
                        {list.length}
                        <span className="sr-only"> {list.length === 1 ? 'application' : 'applications'}</span>
                      </span>
                      {s.value === 'offer' ? <Celebrate burst={offerBurst} /> : null}
                    </h2>
                    {list.length === 0 ? (
                      <p className="rounded-[12px] border border-dashed border-line-strong px-3 py-4 text-sm text-ink-muted">{s.empty}</p>
                    ) : (
                      <ul className="space-y-2">
                        {list.map((app) => (
                          <ApplicationCard
                            key={app.id}
                            app={app}
                            tz={tz}
                            today={today}
                            followUpDue={followUps.ids.has(app.id)}
                            paused={paused}
                            dragging={drag?.appId === app.id}
                            onMove={(to) => move(app.id, to)}
                            onEdit={() => setOpen({ kind: 'edit', id: app.id })}
                            onFollowUp={() => setOpen({ kind: 'followUp', id: app.id })}
                            onDragStart={(e, viaHandle) => begin(e, { id: app.id, stage: app.stage, label: appName(app) }, viaHandle)}
                          />
                        ))}
                      </ul>
                    )}
                  </section>
                );
              })}
            </div>
          </>
        )}

        <div inert={paused} className={paused ? 'opacity-60' : undefined}>
          <PackPicker input={input} onApply={applyPackInput} />
        </div>

        <Card tone="quiet">
          <p className="text-sm text-ink-soft">
            Drag a card by its handle, or use Move to. Juggle only plans time for applications you haven&apos;t sent yet.
          </p>
        </Card>

        {/* Stays in view at the bottom, so Undo is always in reach. */}
        {notice ? (
          <div
            ref={noticeRef}
            tabIndex={-1}
            className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30 rounded-control bg-paper-raised shadow-float focus:outline-none sm:bottom-4"
          >
            <Banner tone={notice.tone} onDismiss={() => setNotice(null)}>
              <p>{notice.text}</p>
              <div className="mt-1 flex flex-wrap gap-2 empty:hidden">
                {staleInput === input && notice.tone === 'warning' ? (
                  <Button size="sm" variant="secondary" onClick={retryPlan}>
                    Replan now
                  </Button>
                ) : null}
                {undoable ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={<Icon name="arrow-left" size={16} />}
                    onClick={undo}
                    aria-label={`Undo: ${top.text}`}
                  >
                    {notice.tone === 'info' ? 'Undo the one before' : 'Undo'}
                  </Button>
                ) : null}
              </div>
            </Banner>
          </div>
        ) : null}
      </div>

      {drag
        ? createPortal(
            <div
              ref={ghostRef}
              aria-hidden="true"
              className={`pointer-events-none fixed top-0 left-0 z-50 max-w-56 scale-[1.02] rotate-[-1.5deg] rounded-control border-2 bg-paper-raised px-3 py-2 text-sm font-medium text-ink shadow-float ${
                drag.over ? STAGE_LOOK[drag.over].border : 'border-brand-700'
              }`}
            >
              {drag.label}
              <span className="block font-normal text-ink-soft">{drag.over ? `Move to ${STAGE_LABEL[drag.over]}` : 'Drop on a stage'}</span>
            </div>,
            document.body,
          )
        : null}

      {open?.kind === 'add' ? (
        <ApplicationSheet app={null} tz={tz} onSave={(f) => save(null, f)} onClose={() => setOpen(null)} returnFocusTo={returnFocus} />
      ) : null}
      {open?.kind === 'edit' && openApp ? (
        <ApplicationSheet
          key={openApp.id}
          app={openApp}
          tz={tz}
          onSave={(f) => save(openApp, f)}
          onDelete={() => remove(openApp)}
          onClose={() => setOpen(null)}
          returnFocusTo={returnFocus}
        />
      ) : null}
      {open?.kind === 'followUp' && openApp ? (
        <FollowUpSheet
          key={openApp.id}
          app={openApp}
          tz={tz}
          canMark={!paused}
          onMarkFollowedUp={() => markFollowedUp(openApp)}
          onClose={() => setOpen(null)}
          returnFocusTo={returnFocus}
        />
      ) : null}
    </div>
  );
}
