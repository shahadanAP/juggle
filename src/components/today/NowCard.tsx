import { useEffect, useRef } from 'react';
import { formatTime } from '../../lib/format';
import type { Course } from '../../types';
import { Link } from 'react-router-dom';
import { Button, Icon } from '../ui';
import { CATEGORY } from '../week/category';
import { spanText, unanswered, type Run } from './dayPlan';
import { runText } from './runText';
import type { CheckInAnswer } from './todayModel';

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
  onCheckIn,
  takeFocus = false,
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
  /** Given when this run has blocks ready to check in (ending within 10 minutes, or over). */
  onCheckIn?: () => void;
  /** Move focus to the title on mount (after "Back to now" replaced the card the student was on). */
  takeFocus?: boolean;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (takeFocus) heading.current?.focus();
  }, [takeFocus]);
  const at = Date.parse(now);
  const [start, end] = [Date.parse(run.start), Date.parse(run.end)];
  const text = runText(run, courses, tz);
  const onNow = start <= at && at < end;
  const kicker = onNow ? 'On now' : start > at ? `${isNext ? 'Next' : 'Later'} · in ${spanText(start - at)}` : `Earlier · ended ${formatTime(run.end, tz)}`;
  const open = unanswered(run, answers, now);
  const went = answeredText(run, answers);
  const code = text.code && text.code !== text.title ? text.code : null;
  const kind = text.title.toLowerCase().startsWith(text.kind.toLowerCase()) ? null : text.kind;
  const when = onNow ? `until ${formatTime(run.end, tz)}` : `${text.time} · ${text.length}`;

  return (
    <article aria-live="polite" className={`rounded-card border border-l-[6px] border-line bg-paper-raised p-4 pl-4 shadow-card sm:p-5 ${CATEGORY[run.category].stripe}`}>
      {/* Re-keyed by the parent on every pick, so it crossfades in. */}
      <div className="animate-[page-in_180ms_var(--ease-out)_backwards] motion-reduce:animate-none">
        <div className="flex items-center justify-between gap-2">
          <p className={`meta flex items-center gap-1.5 ${onNow ? 'text-brand-800' : 'text-ink-muted'}`}>
            {onNow ? <span aria-hidden="true" className="size-2 animate-pulse rounded-full bg-brand-700 motion-reduce:animate-none" /> : null}
            {kicker}
          </p>
          <Link to="/week" className="-my-3 -mr-2 inline-flex min-h-11 items-center gap-0.5 rounded-control px-2 text-xs font-semibold text-brand-800 hover:bg-brand-50">
            This week
            <Icon name="chevron-right" size={14} />
          </Link>
        </div>
        {code ? <p className="mt-1.5 text-[11px] font-semibold tracking-wide text-ink-soft">{code}</p> : null}
        <h2 ref={heading} tabIndex={-1} className={`${code ? '' : 'mt-1 '}font-display outline-none focus-visible:ring-2 focus-visible:ring-brand-700 text-xl leading-tight font-extrabold tracking-[-0.02em] text-ink sm:text-2xl`}>{text.title}</h2>
        <p className="nums mt-1 text-sm text-ink-soft">{[kind, when].filter(Boolean).join(' · ')}</p>

        {onNow ? (
          <div className="mt-4">
            <p className="nums font-display text-3xl leading-none font-extrabold tracking-[-0.02em] text-ink">
              {spanText(end - at)} <span className="text-base font-bold text-ink-muted">left</span>
            </p>
            <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-brand-100" aria-hidden="true">
              <div
                className="h-full origin-left rounded-full bg-brand-700 transition-[scale] duration-700 ease-[var(--ease-out)] starting:scale-x-0 motion-reduce:transition-none"
                style={{ width: `${((at - start) / (end - start)) * 100}%` }}
              />
            </div>
          </div>
        ) : null}

        {went || (!onNow && start <= at && open > 0) ? (
          <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-paper-sunk px-2.5 py-1 text-xs font-semibold text-ink-soft">
            <Icon name={went === 'Done' ? 'check-circle' : 'info'} size={14} />
            {went ?? 'Not checked in yet'}
          </p>
        ) : null}

        {onCheckIn || onBack ? (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {onCheckIn ? (
              <Button size="sm" onClick={onCheckIn} aria-haspopup="dialog" icon={<Icon name="check-circle" size={16} />}>
                Check in
              </Button>
            ) : null}
            {onBack ? (
              <Button size="sm" variant="ghost" onClick={onBack} className={onCheckIn ? '' : '-ml-3.5'} icon={<Icon name="arrow-left" size={16} />}>
                Back to now
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    </article>
  );
}
