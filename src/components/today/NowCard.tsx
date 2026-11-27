import { formatTime } from '../../lib/format';
import type { Course } from '../../types';
import { ButtonLink, Icon } from '../ui';
import { CATEGORY } from '../week/category';
import { spanText, type Run } from './dayPlan';
import { runText } from './runText';
import type { CheckInAnswer } from './todayModel';

/** Blocks in a run that have started and have no answer yet (an unanswered block is never assumed done). */
export function unanswered(run: Run, answers: Record<string, CheckInAnswer>, now: string): number {
  return run.items.filter((i) => i.kind === 'block' && !i.block.done && !answers[i.block.id] && Date.parse(i.start) <= Date.parse(now)).length;
}

/** How a run went, from check-ins only: "Done", "2 of 3 done", or nothing yet. */
function answeredText(run: Run, answers: Record<string, CheckInAnswer>): string | null {
  const blocks = run.items.flatMap((i) => (i.kind === 'block' ? [i.block] : []));
  const done = blocks.filter((b) => b.done || answers[b.id] === 'done').length;
  const partly = blocks.filter((b) => answers[b.id] === 'partly').length;
  if (blocks.length === 0 || done + partly === 0) return null;
  if (done === blocks.length) return 'Done';
  return [done ? `${done} of ${blocks.length} done` : '', partly ? `${partly} partly` : ''].filter(Boolean).join(' · ');
}

/** The one thing in focus: what it is, when, how far along, and the one thing to do about it. */
export function NowCard({
  run,
  now,
  tz,
  courses,
  answers,
  isNext,
  onBack,
}: {
  run: Run;
  now: string;
  tz: string;
  courses: Course[];
  answers: Record<string, CheckInAnswer>;
  /** It's the first thing still ahead today (otherwise it is "later"). */
  isNext: boolean;
  /** Shown when something other than now was picked: back to what's on now. */
  onBack?: () => void;
}) {
  const at = Date.parse(now);
  const [start, end] = [Date.parse(run.start), Date.parse(run.end)];
  const text = runText(run, courses, tz);
  const look = CATEGORY[run.category];
  const onNow = start <= at && at < end;
  const kicker = onNow ? 'On now' : start > at ? `${isNext ? 'Next' : 'Later'} · in ${spanText(start - at)}` : `Earlier · ended ${formatTime(run.end, tz)}`;
  const open = unanswered(run, answers, now);
  const went = answeredText(run, answers);
  const sittings = run.items.length;

  return (
    <article aria-live="polite" className="relative overflow-hidden rounded-card border border-line bg-paper-raised p-4 shadow-card sm:p-5">
      <span aria-hidden="true" className={`absolute top-4 bottom-4 left-0 w-1.5 rounded-r-full ${look.solid}`} />
      {/* Re-keyed by the parent on every pick, so it crossfades in. */}
      <div className="animate-[page-in_180ms_var(--ease-out)_backwards] pl-1.5 motion-reduce:animate-none">
        <div className="flex items-center justify-between gap-2">
          <p className={`meta flex items-center gap-1.5 ${onNow ? 'text-brand-800' : 'text-ink-muted'}`}>
            {onNow ? <span aria-hidden="true" className="size-2 animate-pulse rounded-full bg-brand-700 motion-reduce:animate-none" /> : null}
            {kicker}
          </p>
          {onBack ? (
            <button type="button" onClick={onBack} className="-my-3 -mr-2 inline-flex min-h-11 items-center gap-1 rounded-control px-2 text-sm font-semibold text-brand-800 hover:bg-brand-50">
              <Icon name="arrow-left" size={14} />
              Back to now
            </button>
          ) : null}
        </div>
        <h2 className="mt-1.5 font-display text-xl leading-tight font-extrabold tracking-[-0.02em] text-ink sm:text-2xl">{text.title}</h2>
        <p className="nums mt-1 text-sm text-ink-soft">
          {[text.code && text.code !== text.title ? text.code : null, text.title.toLowerCase().startsWith(text.kind.toLowerCase()) ? null : text.kind, text.time, text.length].filter(Boolean).join(' · ')}
          {sittings > 1 ? <span className="text-ink-muted"> · {sittings} sittings</span> : null}
        </p>

        {onNow ? (
          <div className="mt-3.5">
            <div className="h-1.5 overflow-hidden rounded-full bg-brand-100" aria-hidden="true">
              <div
                className="h-full origin-left rounded-full bg-brand-700 transition-[scale] duration-700 ease-[var(--ease-out)] starting:scale-x-0 motion-reduce:transition-none"
                style={{ width: `${((at - start) / (end - start)) * 100}%` }}
              />
            </div>
            <p className="nums mt-1.5 text-[13px] font-semibold text-ink-soft">{spanText(end - at)} left</p>
          </div>
        ) : null}

        {went || (!onNow && start <= at && open > 0) ? (
          <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-paper-sunk px-2.5 py-1 text-xs font-semibold text-ink-soft">
            <Icon name={went === 'Done' ? 'check-circle' : 'info'} size={14} />
            {went ?? 'Not checked in yet'}
          </p>
        ) : null}

        <div className="mt-4 flex flex-wrap items-center gap-2">
          {open > 0 ? (
            <ButtonLink to="/" size="sm" icon={<Icon name="check-circle" size={16} />}>
              Check in on Home
            </ButtonLink>
          ) : null}
          <ButtonLink to="/week" size="sm" variant="ghost" className={open > 0 ? '' : '-ml-3.5'}>
            See it on This week
          </ButtonLink>
        </div>
      </div>
    </article>
  );
}
