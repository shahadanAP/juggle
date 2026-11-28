import { useMemo } from 'react';
import { DateTime } from 'luxon';
import { Link } from 'react-router-dom';
import { DEFAULT_TIMEZONE, formatHours, formatLoad, todayIso, weekStartOf } from '../../lib/format';
import { STATUS_WORD } from '../../lib/status';
import type { LoadStatus, PlannerInput, ScheduleResult, WeekLoad } from '../../types';
import { ButtonLink, Icon } from '../ui';
import { BAR_MAX } from './LoadBar';
import { weekHeadline } from './weekHeadline';
import { unplacedHours, weeksAhead } from './weeksAhead';

const SHOWN = 6;
/** Only a week that needs attention is coloured; calm weeks are grey. Every bar also has its word. */
const BAR: Record<LoadStatus, string> = { green: 'bg-line-strong', amber: 'bg-tight', red: 'bg-over' };

const PRIMARY =
  'inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-control bg-brand-700 px-4 font-semibold whitespace-nowrap text-white shadow-card hover:bg-brand-800 sm:flex-none';

/** Short words for narrow phone columns (the full word is in the link's name and on wider screens). */
const SHORT: Record<string, string> = { 'On track': 'OK', Overloaded: 'Over', 'Work 24 h+': '24 h+' };

/** A week over the 24 h off-campus limit is at least tight, and says why. */
function shown(w: WeekLoad): { status: LoadStatus; word: string } {
  if (w.overWorkCap && w.status !== 'red') return { status: 'amber', word: 'Work 24 h+' };
  return { status: w.status, word: STATUS_WORD[w.status] };
}

const day = (weekStart: string) => DateTime.fromISO(weekStart).toFormat('LLL d', { locale: 'en-US' });

/**
 * Is a heavy week coming? A plain-words answer, the next weeks as tall bars (height = how full the
 * week is, the dashed line = all your free time) and one next step. Secondary to what's due today
 * above it, so it stays quiet (no border/shadow) unless a week actually needs action.
 */
export function WeeksStrip({ input, schedule }: { input: PlannerInput; schedule: ScheduleResult | null }) {
  const all = useMemo(() => weeksAhead(input), [input]);
  if (all.length === 0) return null;
  const weeks = all.slice(0, SHOWN);
  const unplaced = unplacedHours(schedule);
  // Before the term starts, the first week shown is weeks away: only this week is "Now".
  const tz = input.profile.timezone || DEFAULT_TIMEZONE;
  const current = weekStartOf(todayIso(tz), tz);
  const head = weekHeadline(all, current);
  // Over the work limit without an overloaded week: a warning (amber), not an alarm (red).
  const cap = head.fix?.kind === 'cap';
  // The footnote explains the "Work 24 h+" bars, unless the headline already says it.
  const overCap = !cap && weeks.some((w) => w.overWorkCap);
  // Flat, no border or shadow, even when a week needs attention: a left accent stripe carries the
  // warning instead, so this never outweighs what's due today (the page's one hero, above it).
  const needsAttention = cap || head.alarm;
  const stripe = needsAttention ? (cap ? 'border-l-4 border-tight-line' : 'border-l-4 border-over-line') : '';
  return (
    <section aria-labelledby="weeks-strip-title" className={`overflow-hidden rounded-panel ${stripe}`}>
      <div className={`px-4 py-4 sm:px-6 sm:py-5 ${cap ? 'bg-tight-bg' : ''}`}>
        <div className="flex items-center justify-between gap-3">
          <h2 id="weeks-strip-title" className="meta text-ink-soft">Your weeks ahead</h2>
          <Link to="/radar" className="-my-2 inline-flex min-h-11 items-center gap-0.5 text-sm font-semibold text-brand-800">
            All weeks
            <Icon name="chevron-right" size={16} />
          </Link>
        </div>
        <div className="mt-1 flex items-start gap-3">
          <span className={`grid size-8 shrink-0 place-items-center rounded-full ${cap ? 'bg-tight-bg text-tight' : head.alarm ? 'bg-over-bg text-over' : 'bg-brand-50 text-brand-700'}`}>
            <Icon name={head.alarm ? 'alert' : head.icon} size={18} />
          </span>
          <div className="min-w-0">
            <p className="font-display text-xl leading-tight font-extrabold tracking-[-0.02em] text-balance text-ink">{head.title}</p>
            <p className="nums mt-1 text-sm text-ink-soft sm:text-base">{head.detail}</p>
          </div>
        </div>
        {unplaced > 0 ? (
          <p className="mt-2">
            <span className="nums rounded-full bg-paper-raised px-3 py-1 text-[13px] font-bold text-ink">{formatHours(unplaced)} not placed yet this term</span>
          </p>
        ) : null}
      </div>

      <ol className="grid gap-1.5 px-3 pt-4 sm:gap-4 sm:px-6" style={{ gridTemplateColumns: `repeat(${weeks.length}, minmax(0, 1fr))` }}>
        {weeks.map((w) => {
          const s = shown(w);
          const pct = Math.min(1, w.load / BAR_MAX) * 100;
          const now = w.weekStart === current;
          const label = now ? 'Now' : day(w.weekStart);
          const word = now ? 'This week' : `Week of ${day(w.weekStart)}`;
          const hot = s.status === 'red' ? 'text-over' : w.overWorkCap ? 'text-tight' : '';
          return (
            <li key={w.weekStart} className="min-w-0">
              <Link
                to={now ? '/week' : `/week?week=${w.weekStart}`}
                aria-label={`${word}, ${s.word.toLowerCase()}, ${formatLoad(w.load)} of free time, open`}
                className="group block rounded-control py-1 focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:outline-none"
              >
                <span aria-hidden="true" className={`nums block text-center text-xs font-bold ${hot || 'text-ink-muted'}`}>{formatLoad(w.load)}</span>
                <span aria-hidden="true" className="relative mx-auto mt-1 block h-14 w-full max-w-16 overflow-hidden rounded-[8px] bg-paper-sunk sm:h-20">
                  <span className={`absolute inset-x-0 bottom-0 rounded-[8px] transition-[height,filter] duration-500 group-hover:brightness-95 ${BAR[s.status]}`} style={{ height: `${Math.max(pct, 5)}%` }} />
                  <span className="absolute inset-x-0 border-t-2 border-dashed border-ink/50" style={{ bottom: `${100 / BAR_MAX}%` }} />
                </span>
                <span aria-hidden="true" className={`mt-1.5 block truncate text-center text-xs font-bold ${now ? 'text-brand-800' : 'text-ink'}`}>{label}</span>
                <span aria-hidden="true" className={`block truncate text-center text-[11px] leading-tight font-semibold ${hot || 'text-ink-muted'}`}>
                  <span className="sm:hidden">{SHORT[s.word] ?? s.word}</span>
                  <span className="hidden sm:inline">{s.word}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
      {overCap ? (
        <p className="mx-4 mt-3 flex gap-1.5 text-[13px] text-ink sm:mx-6">
          <Icon name="alert" size={15} className="mt-0.5 shrink-0 text-tight" />
          <span>Work 24 h+: off-campus hours go over the 24 h study-permit limit during classes.</span>
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2 px-4 pt-3 pb-4 sm:px-6 sm:pb-5">
        {head.fix?.kind === 'overload' ? (
          <>
            <Link to={`/radar?week=${head.fix.weekStart}`} className={PRIMARY}>
              <Icon name="bolt" size={18} />
              See fixes
            </Link>
            <ButtonLink to="/week" variant="ghost">Open this week</ButtonLink>
          </>
        ) : head.fix ? (
          // Over the work limit: the week itself is where the shifts are.
          <Link to={`/week?week=${head.fix.weekStart}`} className={PRIMARY}>
            <Icon name="calendar" size={18} />
            Open that week
          </Link>
        ) : (
          <ButtonLink to="/week" variant="secondary">Open this week</ButtonLink>
        )}
      </div>
    </section>
  );
}
