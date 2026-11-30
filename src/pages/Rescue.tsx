import { useState } from 'react';
import { PlanGate } from '../components/pipeline/PlanGate';
import { ClashList } from '../components/rescue/ClashList';
import { DeadlineList } from '../components/rescue/DeadlineList';
import { MakeRoom } from '../components/rescue/MakeRoom';
import { PlanSummary } from '../components/rescue/PlanSummary';
import { RESCUE_KEY, RescueCalendar, keySwatch } from '../components/rescue/RescueCalendar';
import { useRescue } from '../components/rescue/RescueProvider';
import { moveLines } from '../components/rescue/chatModel';
import { ACTIVITY, LEVELS, at, range, toActivity } from '../components/rescue/rescueText';
import { Button, ButtonLink, EmptyState, Icon, LoadingState } from '../components/ui';

const HORIZONS = [3, 7, 14];
const KEY: [string, string][] = [
  ...RESCUE_KEY.map(({ look, word }): [string, string] => [`border border-l-4 ${keySwatch(look)}`, word]),
  ['border border-dashed border-ink bg-paper-raised', 'Study in time you gave up'],
  ['border-[1.5px] border-dashed border-ok bg-paper-raised', 'Free time'],
  ['border border-line bg-paper-sunk', 'Not free (meals, travel, rest…)'],
  ['border border-line bg-[repeating-linear-gradient(135deg,var(--color-line)_0_1px,transparent_1px_4px)]', 'Protected or kept free'],
  ['border border-line bg-ink/20', 'Past, or too late for that work'],
];
type View = 'calendar' | 'deadlines';

const segment = (on: boolean) => `min-h-10 rounded-full px-4 text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 ${on ? 'bg-paper-raised text-ink shadow-card' : 'text-ink-muted hover:text-ink'}`;

function RescueView() {
  const r = useRescue();
  const [view, setView] = useState<View>('calendar');
  const [replay, setReplay] = useState(0);
  if (!r) return <LoadingState label="Working out your plan…" rows={4} />;
  const { result, tasks, forms, tz, now, days, setDays, progress, choices } = r;
  const activities = forms.map((f) => toActivity(f, tz));
  const waiting = result.clashes.filter((c) => !c.choice).length;
  const roomToOffer = result.offers.length > 0 && (result.plan.shortH > 0 || choices.overrides.length > 0);
  const { open, choose, confirmAll, toggle, useSuggested, freeDays, unstudy, useClass, undo, planAgain } = r;

  return (
    <div className="space-y-5">
      <header>
        <h1 className="font-display text-2xl font-extrabold tracking-[-0.02em] text-ink sm:text-[28px]">Rescue plan</h1>
        <p className="text-sm text-ink-muted">See whether it all fits, and what to do next.</p>
      </header>

      {r.applied ? (
        <div role="status" className="space-y-3 rounded-panel border border-line bg-paper-raised p-5">
          <p className="flex items-center gap-2 text-lg font-extrabold text-ink"><Icon name="check-circle" size={20} className="text-brand-700" />Your plan is on the calendar.</p>
          <div className="flex flex-wrap gap-2">
            <ButtonLink to="/week">Open calendar</ButtonLink>
            <Button variant="secondary" onClick={planAgain}>Plan again</Button>
            <Button variant="ghost" onClick={undo}>Go back to before</Button>
          </div>
        </div>
      ) : tasks.length === 0 ? (
        <EmptyState
          icon="check-circle"
          title={`Nothing due in the next ${days} days`}
          description="Look further ahead to plan early."
          action={days < 14 ? <Button onClick={() => setDays(14)}>Show the next 14 days</Button> : undefined}
        />
      ) : (
        <>
          <PlanSummary plan={result.plan} tasks={tasks} now={now} tz={tz} waitingClashes={waiting} onApply={r.confirm} />

          {forms.length > 0 ? (
            <ul aria-label="Added" className="flex flex-wrap gap-2">
              {forms.map((f, i) => (
                <li key={f.id}>
                  <button type="button" onClick={() => open(f.id)} className="flex items-center gap-2 rounded-card border border-line bg-paper-raised px-3 py-2 text-left text-sm hover:border-brand-300">
                    <Icon name={ACTIVITY[f.category].icon} size={16} className="shrink-0 text-ink-muted" />
                    <span>
                      <span className="font-bold text-ink">{activities[i].title}</span>
                      <span className="nums block text-xs text-ink-muted">{at(activities[i].start, tz, 'ccc')} {range(activities[i].start, activities[i].end, tz)} · {LEVELS.find((l) => l.level === f.level)!.label}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}

          {result.study.length ? (
            <ul aria-label="Sessions you chose" className="flex flex-wrap gap-2">
              {result.study.map(({ session, problem }, i) => {
                const task = tasks.find((t) => t.id === session.taskId);
                return (
                  <li key={`${session.start}:${session.taskId}`} className={`flex items-center gap-2 rounded-card border px-3 py-2 text-sm ${problem ? 'border-ink bg-today' : 'border-brand-700 bg-brand-50'}`}>
                    <Icon name="book" size={16} className="shrink-0 text-brand-800" />
                    <span>
                      <span className="font-bold text-ink">{task ? `${task.code} ${task.title}` : 'Study'}</span>
                      <span className="nums block text-xs text-ink-soft">{at(session.start, tz, 'ccc')} {range(session.start, session.end, tz)}{problem ? ` · ${problem}` : session.force ? ' · your session, used anyway' : ' · your session'}</span>
                    </span>
                    <button type="button" aria-label="Remove this session" onClick={() => unstudy(i)} className="grid size-9 place-items-center rounded-full text-ink-muted hover:bg-paper-sunk"><Icon name="x" size={14} /></button>
                  </li>
                );
              })}
            </ul>
          ) : null}

          {result.daysOff.length ? (
            <ul aria-label="Free days" className="flex flex-wrap gap-2">
              {result.daysOff.map((date) => (
                <li key={date}>
                  <button type="button" onClick={() => freeDays([date], false)} className="flex min-h-10 items-center gap-2 rounded-full bg-brand-700 px-4 text-sm font-bold text-white" aria-label={`Allow study on ${at(`${date}T12:00:00`, tz, 'cccc, LLL d')} again`}>
                    {at(`${date}T12:00:00`, tz, 'ccc')} free of study
                    <Icon name="x" size={14} />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}

          {result.clashes.length ? <ClashList clashes={result.clashes} tz={tz} onChoose={choose} onConfirmAll={confirmAll} /> : null}

          {roomToOffer && !waiting ? <MakeRoom offers={result.offers} shortH={result.plan.shortH} shortIfSuggestedH={result.shortIfSuggestedH} tz={tz} onToggle={toggle} onUseSuggested={() => useSuggested()} /> : null}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div role="group" aria-label="View" className="flex rounded-full bg-paper-sunk p-1">
              <button type="button" aria-pressed={view === 'calendar'} onClick={() => setView('calendar')} className={segment(view === 'calendar')}>Calendar</button>
              <button type="button" aria-pressed={view === 'deadlines'} onClick={() => setView('deadlines')} className={segment(view === 'deadlines')}>Deadlines and progress</button>
            </div>
            <select aria-label="Look ahead" value={days} onChange={(e) => setDays(Number(e.target.value))} className="min-h-10 rounded-control border border-line bg-paper-raised px-2 text-sm font-semibold text-ink">
              {HORIZONS.map((d) => (
                <option key={d} value={d}>Next {d} days</option>
              ))}
            </select>
          </div>

          {r.draft ? (
            <div role="status" className="rounded-panel border-2 border-brand-500 bg-brand-50 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-extrabold text-ink">Preview: your plan if you say yes</p>
                  <p className="text-sm text-ink-soft">Nothing has changed yet. Ringed blocks are study that moves; a dashed outline shows where it was and where it went.</p>
                </div>
                <Button variant="secondary" onClick={() => setReplay((n) => n + 1)}>Show the moves again</Button>
              </div>
              {moveLines(r.draft.moves, tz, 6).length ? (
                <ul className="mt-2 space-y-0.5 text-sm text-ink">
                  {moveLines(r.draft.moves, tz, 6).map((line) => (
                    <li key={line} className="flex gap-1.5"><Icon name="arrow-right" size={14} className="mt-0.5 shrink-0 text-brand-700" />{line}</li>
                  ))}
                </ul>
              ) : <p className="mt-2 text-sm text-ink">No planned study has to move.</p>}
            </div>
          ) : null}

          {!r.draft && r.changed ? (
            <div role="status" className="sticky top-2 z-[45] rounded-panel border-2 border-brand-500 bg-paper-raised p-4 shadow-float">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-extrabold text-ink">Your changes, not on your calendar yet</p>
                  <p className="text-sm text-ink-soft">Look them over here. Ringed blocks are study that moved{r.changed.moves.some((m) => m.from.length) ? '; a dashed outline shows where it was' : ''}.</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button variant="ghost" onClick={r.discard}>Discard</Button>
                  <Button variant="secondary" onClick={() => setReplay((n) => n + 1)}>Show the moves again</Button>
                  <Button onClick={r.confirmChanges} disabled={waiting > 0}>{waiting ? 'Answer the question above first' : 'Confirm and add to calendar'}</Button>
                </div>
              </div>
              {moveLines(r.changed.moves, tz, 6).length ? (
                <ul className="mt-2 space-y-0.5 text-sm text-ink">
                  {moveLines(r.changed.moves, tz, 6).map((line) => (
                    <li key={line} className="flex gap-1.5"><Icon name="arrow-right" size={14} className="mt-0.5 shrink-0 text-brand-700" />{line}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}

          {view === 'calendar' || r.draft ? (
            <section aria-label="Calendar" className="space-y-2">
              <RescueCalendar
                result={r.draft?.plan ?? result}
                moves={r.draft?.moves ?? r.changed?.moves}
                replay={replay}
                horizon={days}
                dayHours={{ from: Math.min(8, Number(r.input.profile.sleepEnd.slice(0, 2)) || 8), to: Math.max(22, Math.min(28, (Number(r.input.profile.sleepStart.slice(0, 2)) || 23) + (r.input.profile.sleepStart < r.input.profile.sleepEnd ? 24 : 0))) }}
                onMoveStudy={r.draft ? undefined : r.moveStudy}
                now={now}
                tz={tz}
                onAddAt={(date, time) => r.edit(r.blank(date, time))}
                onOpenActivity={open}
                onUseClass={useClass}
              />
              <ul aria-label="Colour key" className="flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold text-ink-muted">
                {KEY.map(([swatch, word]) => (
                  <li key={word} className="flex items-center gap-1.5"><span aria-hidden="true" className={`size-3 rounded-[3px] ${swatch}`} />{word}</li>
                ))}
              </ul>
            </section>
          ) : (
            <DeadlineList tasks={tasks} outcomes={result.plan.outcomes} progress={progress} onSet={r.setProgress} tz={tz} />
          )}
        </>
      )}

    </div>
  );
}

/** `/rescue`: a prototype for catching up while still earning. */
export function Rescue() {
  return (
    <PlanGate title="Rescue plan" icon="calendar" noPlanText="Build a plan first, then come back when you’re behind." loadingLabel="Loading your plan…">
      {() => <RescueView />}
    </PlanGate>
  );
}
