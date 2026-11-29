import { DateTime } from 'luxon';
import { motion, useReducedMotion } from 'motion/react';
import { useLayoutEffect, useRef, useState } from 'react';
import type { DeliverableType, ISODate } from '../../types';
import { CATEGORY_HEX, DUE_STYLE } from '../week/category';
import { daysFrom, groupMarks, stackLabels, timelineGaps, type TimelineGroup, type TimelineMark } from './termTimelineModel';

/** Marker colour and shape per kind: the same hues as the week calendar's card bars. */
export const MARK_STYLE: Record<DeliverableType, { color: string; shape: 'dot' | 'diamond' | 'square'; label: string }> = {
  // Exams in the calendar's exam pink, every other deadline in its deadline magenta; shape tells the kinds apart.
  midterm: { color: CATEGORY_HEX.exam, shape: 'dot', label: 'Midterm' },
  final: { color: CATEGORY_HEX.exam, shape: 'diamond', label: 'Final' },
  assignment: { color: DUE_STYLE.hex, shape: 'dot', label: 'Assignment' },
  project: { color: DUE_STYLE.hex, shape: 'square', label: 'Project' },
  // A case report is an assignment: same colour, shape and name.
  case_report: { color: DUE_STYLE.hex, shape: 'dot', label: 'Assignment' },
  quiz: { color: DUE_STYLE.hex, shape: 'diamond', label: 'Quiz' },
};

const CHAR = 6.4; // rough width of one 11px semibold character
const PAD_X = 18;
const AXIS = 80; // room above the line for the student and the Today tag
const fmt = (date: ISODate, f: string) => DateTime.fromISO(date, { zone: 'utc' }).toFormat(f, { locale: 'en-US' });
const textW = (s: string) => s.length * CHAR;
const dateRange = (g: { from: ISODate; to: ISODate }) =>
  g.from === g.to ? fmt(g.from, 'LLL d') : fmt(g.from, 'LLL') === fmt(g.to, 'LLL') ? `${fmt(g.from, 'LLL d')}–${fmt(g.to, 'd')}` : `${fmt(g.from, 'LLL d')}–${fmt(g.to, 'LLL d')}`;

export function Marker({ kind, x, y, context = false, size = 1 }: { kind: DeliverableType; x: number; y: number; context?: boolean; size?: number }) {
  const { color, shape } = MARK_STYLE[kind];
  const fill = context ? 'var(--color-paper-raised)' : color;
  const stroke = context ? 'var(--color-ink-muted)' : 'var(--color-paper-raised)';
  const r = (context ? 4 : 5.5) * size;
  if (shape === 'dot') return <circle cx={x} cy={y} r={r} fill={fill} stroke={stroke} strokeWidth={context ? 1.5 : 2} />;
  if (shape === 'square') return <rect x={x - r} y={y - r} width={r * 2} height={r * 2} rx={2} fill={fill} stroke={stroke} strokeWidth={2} />;
  return <rect x={x - r * 0.85} y={y - r * 0.85} width={r * 1.7} height={r * 1.7} rx={1.5} fill={fill} stroke={stroke} strokeWidth={context ? 1.5 : 2} transform={`rotate(45 ${x} ${y})`} />;
}

/** A student standing on the line at today, carrying a backpack. */
function Student({ x, y, still }: { x: number; y: number; still: boolean }) {
  return (
    <motion.g data-testid="timeline-student" initial={still ? false : { x: PAD_X, opacity: 0 }} animate={{ x, opacity: 1 }} transition={{ duration: 1.5, ease: [0.22, 1, 0.36, 1], delay: 0.3 }}>
    <motion.g animate={still ? undefined : { y: [0, -2.5, 0] }} transition={{ duration: 0.55, repeat: 4, delay: 0.3, ease: 'easeInOut' }}>
    <g transform={`translate(0 ${y}) scale(1.25)`}>
      <ellipse cx="0" cy="0" rx="8" ry="1.8" fill="var(--color-ink)" opacity=".14" />
      <line x1="-2.6" y1="-12" x2="-3.4" y2="-1" stroke="var(--color-ink)" strokeWidth="2.8" strokeLinecap="round" />
      <line x1="2.6" y1="-12" x2="3.6" y2="-1" stroke="var(--color-ink)" strokeWidth="2.8" strokeLinecap="round" />
      <rect x="-9.5" y="-25" width="6" height="11" rx="2.2" fill="var(--color-highlight)" stroke="var(--color-ink)" strokeWidth="1.2" />
      <rect x="-5.5" y="-27" width="11" height="16" rx="4.5" fill="var(--color-brand-600)" />
      <line x1="3.5" y1="-22" x2="6.5" y2="-14.5" stroke="var(--color-brand-800)" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="0.5" cy="-32.5" r="5.6" fill="#f1c7a1" />
      <path d="M -5.2 -33.5 a 5.8 5.8 0 0 1 11.2 -1.2 q -4 -2.4 -7.6 0.6 z" fill="var(--color-ink)" />
      <circle cx="3" cy="-32.6" r=".8" fill="var(--color-ink)" />
      <g transform="translate(0 -51)">
        <rect x="-20" y="-8" width="40" height="16" rx="8" fill="var(--color-brand-700)" />
        <text x="0" y="3.5" textAnchor="middle" fill="white" fontSize="10" fontWeight="700">Today</text>
        <path d="M -3.5 8 L 0 11.5 L 3.5 8 z" fill="var(--color-brand-700)" />
      </g>
    </g>
    </motion.g>
    </motion.g>
  );
}

/** A small burst of confetti from a finished stop, played once when the chart first appears. */
function Confetti({ x, y, delay, seed }: { x: number; y: number; delay: number; seed: number }) {
  return (
    <g pointerEvents="none">
      {Array.from({ length: 14 }, (_, i) => {
        const a = ((i / 14) * Math.PI * 2) + seed;
        const dist = 22 + ((i * 37 + seed * 11) % 18);
        return (
          <motion.rect
            key={i}
            x={x - 2}
            y={y - 3}
            width={4}
            height={6}
            rx={1}
            fill={CONFETTI[(i + Math.round(seed)) % CONFETTI.length]}
            initial={{ x: 0, y: 0, opacity: 0, rotate: 0 }}
            animate={{ x: Math.cos(a) * dist, y: [0, Math.sin(a) * dist - 14, Math.sin(a) * dist + 10], opacity: [0, 1, 0], rotate: 220 }}
            transition={{ duration: 1.3, delay, ease: 'easeOut' }}
          />
        );
      })}
    </g>
  );
}

/** A green tick above a stop that's behind you. */
function DoneBadge({ x, delay, still }: { x: number; delay: number; still: boolean }) {
  return (
    <motion.g initial={still ? false : { scale: 0, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 420, damping: 14, delay }} style={{ transformBox: 'fill-box', transformOrigin: 'center' }}>
      <circle cx={x} cy={AXIS - 22} r={8} fill="var(--color-ok)" stroke="var(--color-paper-raised)" strokeWidth="2" />
      <path d={`M ${x - 3.5} ${AXIS - 22} l 2.4 2.4 l 4.6 -4.8`} fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </motion.g>
  );
}

const TIER = 50; // one stop label (up to three lines) plus breathing room
const CONFETTI = ['#1d64e0', '#e11d5f', '#f08c00', '#8130d6', '#0ea5c0', '#16a34a', '#facc15'];

/** The lines of text under a stop; the third, in the warning colour, only when it's a squeeze. */
function stopText(g: TimelineGroup, nameGroup: (marks: TimelineMark[]) => string, nearExam: boolean) {
  const flag = g.tight && nearExam ? 'back-to-back + exam' : g.tight ? 'back-to-back' : nearExam ? 'next to an exam' : null;
  return [nameGroup(g.marks), dateRange(g), ...(flag ? [flag] : [])];
}

/**
 * The term on one line, sized to its card (never scrolls sideways). Items close together share
 * one stop with one label, so nothing overlaps; hover or focus a stop for everything in it. The
 * line between stops reads the full days between them, and a student stands at today.
 */
export function TermTimeline({
  marks,
  context = [],
  today,
  next,
  noun,
  nameGroup,
}: {
  marks: TimelineMark[];
  /** Drawn faintly on the line without labels (exams on the deadline chart). */
  context?: TimelineMark[];
  today: ISODate;
  next: TimelineMark | null;
  /** "exam" / "deadline", for the countdown. */
  noun: string;
  /** Bold first line of a stop: a course code for one item, "3 exams" for several. */
  nameGroup: (marks: TimelineMark[]) => string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [open, setOpen] = useState<number | null>(null);
  const still = useReducedMotion() ?? false;
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const all = [...marks].sort((a, b) => a.date.localeCompare(b.date));
  const every = [...all, ...context].map((m) => m.date).sort();
  const first = [every[0], today].sort()[0];
  const last = [every.at(-1)!, today].sort().at(-1)!;
  const start = DateTime.fromISO(first, { zone: 'utc' }).minus({ days: 4 });
  const end = DateTime.fromISO(last, { zone: 'utc' }).plus({ days: 4 });
  const span = Math.max(1, Math.round(end.diff(start, 'days').days));
  // Focus on what's coming: the next three weeks get more room, the past is squeezed.
  const cum = dayScale(start.toISODate()!, span, today);
  const x = (date: ISODate) => {
    const d = Math.min(Math.max(daysFrom(start.toISODate()!, date), 0), span);
    return PAD_X + (cum[d] / cum[span]) * (width - PAD_X * 2);
  };
  const todayX = x(today);

  // Only back-to-back items (or markers that would sit on top of each other) share a stop, so every
  // real gap stays visible. Labels that would touch drop to a second tier instead of merging.
  const groups = width > 0 ? groupMarks(all, x, () => 0, 22) : [];
  const nearExam = (g: TimelineGroup) => context.some((e) => daysFrom(g.to, e.date) <= 1 && daysFrom(e.date, g.from) <= 1);
  const placed = groups.map((g) => {
    const l = x(g.from);
    const r = x(g.to);
    const lines = stopText(g, nameGroup, nearExam(g));
    const w = Math.max(...lines.map(textW));
    const cx = Math.min(Math.max((l + r) / 2, w / 2 + 2), width - w / 2 - 2);
    const past = g.marks.every((m) => m.done || m.date < today);
    return { g, l, r, lines, w, cx, past };
  });
  // What's behind you collapses into one "done" label; only what's ahead is labelled stop by stop.
  const pastStops = placed.filter((p) => p.past);
  const summarize = pastStops.length >= 2;
  const summary = summarize
    ? (() => {
        const l = pastStops[0].l;
        const r = pastStops.at(-1)!.r;
        const n = pastStops.reduce((sum, p) => sum + p.g.marks.length, 0);
        const lines = [`✓ ${n} done`, dateRange({ from: pastStops[0].g.from, to: pastStops.at(-1)!.g.to })];
        const w = Math.max(...lines.map(textW));
        return { l, r, lines, w, cx: Math.min(Math.max((l + r) / 2, w / 2 + 2), width - w / 2 - 2) };
      })()
    : null;
  const labelled = placed.map((p) => !(summarize && p.past));
  const boxes = [...(summary ? [{ x: summary.cx, w: summary.w }] : []), ...placed.filter((_, i) => labelled[i]).map((p) => ({ x: p.cx, w: p.w }))];
  const boxTiers = stackLabels(boxes, 14);
  const summaryTier = summary ? boxTiers[0] : 0;
  let next_ = summary ? 1 : 0;
  const stops = placed.map((p, i) => ({ ...p, labelled: labelled[i], tier: labelled[i] ? boxTiers[next_++] : 0 }));
  const tierCount = Math.max(1, ...boxTiers.map((t) => t + 1));
  const monthY = AXIS + 22 + tierCount * TIER + 4;
  const height = monthY + 6;

  // Gaps run stop to stop (today counts as a stop), measured from the last date of one to the first of the next.
  const ends = stops.flatMap((st) => [st.g.from, st.g.to]);
  const gaps = timelineGaps([...new Set(ends)], today).filter((g) => !stops.some((s) => g.from >= s.g.from && g.to <= s.g.to));

  const months: { x: number; label: string; line: boolean }[] = [];
  for (let m = start.startOf('month'); m <= end; m = m.plus({ months: 1 })) {
    const mx = x(m.toISODate()!);
    if (mx >= PAD_X - 1) months.push({ x: Math.max(mx, m.toFormat('LLLL').length * 3.7 + 2), label: m.toFormat('LLLL', { locale: 'en-US' }), line: true });
    else if (x(m.endOf('month').toISODate()!) - PAD_X > 60) months.push({ x: PAD_X - 6, label: m.toFormat('LLLL', { locale: 'en-US' }), line: false });
  }
  // Drop a month name that would run into the one before it (the squeezed past can be narrow).
  const monthW = (label: string) => label.length * 7.4; // uppercase, letter-spaced
  for (let i = months.length - 1; i > 0; i--) {
    const prev = months[i - 1];
    const prevRight = prev.line ? prev.x + monthW(prev.label) / 2 : prev.x + 6 + monthW(prev.label);
    if (months[i].x - monthW(months[i].label) / 2 < prevRight + 10) months.splice(i - 1, 1);
  }

  const daysLeft = next ? daysFrom(today, next.date) : null;
  const nextLabel = next ? `${next.code} ${MARK_STYLE[next.kind].label.toLowerCase()}` : '';
  const openStop = open !== null ? stops[open] : undefined;

  return (
    <div ref={box} className="relative w-full" onMouseLeave={() => setOpen(null)}>
      {width > 0 ? (
        <svg width={width} height={height} className="block" aria-hidden="true">
          {months.map((mo) => (
            <g key={mo.label}>
              {mo.line ? <line x1={mo.x} x2={mo.x} y1={monthY - 19} y2={monthY - 13} stroke="var(--color-line-strong)" /> : null}
              <text x={mo.x + (mo.line ? 0 : 6)} y={monthY} textAnchor={mo.line ? 'middle' : 'start'} fill="var(--color-ink-muted)" fontSize="10.5" fontWeight="600" letterSpacing=".05em">{mo.label.toUpperCase()}</text>
            </g>
          ))}

          {/* The line: muted behind today, solid ahead. */}
          <motion.line x1={PAD_X} x2={Math.max(PAD_X, todayX)} y1={AXIS} y2={AXIS} stroke="var(--color-line)" strokeWidth="4" strokeLinecap="round" initial={still ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.7, ease: 'easeOut' }} />
          <motion.line x1={Math.min(width - PAD_X, todayX)} x2={width - PAD_X} y1={AXIS} y2={AXIS} stroke="var(--color-line-strong)" strokeWidth="4" strokeLinecap="round" initial={still ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.8, ease: 'easeOut', delay: 0.5 }} />

          {/* Days between, written on the line itself. */}
          {gaps.map((g) => {
            const fromToday = g.from === today;
            const toToday = g.to === today;
            const l = x(g.from) + (fromToday ? 14 : 10);
            const r = x(g.to) - (toToday ? 14 : 10);
            const isCountdown = fromToday && next !== null && g.to === next.date;
            const options = isCountdown
              ? [`${g.days} days to go`, `${g.days}d`]
              : fromToday || toToday
                ? [`${g.days} days`, `${g.days}d`]
                : [`${g.between} days between`, `${g.between} days`, `${g.between}d`];
            const text = options.find((t) => textW(t) * 0.92 + 14 <= r - l);
            const past = g.to <= today;
            if (summarize && past) return null; // the past is summarised, its gaps would only add noise
            if (isCountdown) {
              return (
                <motion.g key={`${g.from}:${g.to}`} data-testid="timeline-gap" initial={still ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.2, duration: 0.5 }}>
                  <line x1={x(g.from)} x2={x(g.to)} y1={AXIS} y2={AXIS} stroke="var(--color-brand-200)" strokeWidth="6" strokeLinecap="round" />
                  <motion.line x1={x(g.from)} x2={x(g.to)} y1={AXIS} y2={AXIS} stroke="var(--color-brand-600)" strokeWidth="4" strokeDasharray="10 6" strokeLinecap="round" animate={still ? undefined : { strokeDashoffset: [0, -32] }} transition={{ duration: 1.2, repeat: Infinity, ease: 'linear' }} />
                  {text ? (
                    <>
                      {still ? null : (
                        <motion.rect x={(l + r) / 2 - (textW(text) * 0.92 + 18) / 2} y={AXIS - 11} width={textW(text) * 0.92 + 18} height={22} rx={11} fill="var(--color-brand-500)" animate={{ scale: [1, 1.18], opacity: [0.45, 0] }} transition={{ duration: 1.8, repeat: Infinity, ease: 'easeOut' }} style={{ transformBox: 'fill-box', transformOrigin: 'center' }} />
                      )}
                      <Pill x={(l + r) / 2} text={text} fill="var(--color-brand-700)" ink="white" />
                    </>
                  ) : null}
                </motion.g>
              );
            }
            return text ? (
              <motion.g key={`${g.from}:${g.to}`} data-testid="timeline-gap" initial={still ? false : { opacity: 0 }} animate={{ opacity: past ? 0.6 : 1 }} transition={{ delay: 0.9, duration: 0.5 }}>
                <Pill x={(l + r) / 2} text={text} fill="var(--color-paper-raised)" ink="var(--color-ink-muted)" stroke="var(--color-line)" />
              </motion.g>
            ) : null;
          })}

          {/* Stops: one marker group and one label each. */}
          {context.map((m) => (
            <g key={m.id} opacity={m.date < today ? 0.5 : 1}>
              <title>{`${m.code} ${m.title}, ${fmt(m.date, 'LLL d')}`}</title>
              <Marker kind={m.kind} x={x(m.date)} y={AXIS} context size={1.15} />
            </g>
          ))}

          {summary ? (
            <motion.g initial={still ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.6, duration: 0.5 }} data-testid="timeline-done">
              <path d={`M ${summary.l - 10} ${AXIS + 16} v 4 H ${summary.r + 10} v -4`} fill="none" stroke="var(--color-ok)" strokeOpacity=".55" strokeWidth="1.5" strokeLinecap="round" />
              <line x1={(summary.l + summary.r) / 2} x2={summary.cx} y1={AXIS + 20} y2={AXIS + 20 + summaryTier * TIER} stroke="var(--color-ok)" strokeOpacity=".4" />
              <text x={summary.cx} y={AXIS + 20 + summaryTier * TIER + 15} textAnchor="middle" fill="var(--color-ok)" fontSize="12.5" fontWeight="700">{summary.lines[0]}</text>
              <text x={summary.cx} y={AXIS + 20 + summaryTier * TIER + 29} textAnchor="middle" fill="var(--color-ink-muted)" fontSize="11">{summary.lines[1]}</text>
            </motion.g>
          ) : null}

          {stops.map(({ g, l, r, lines, cx, past, tier, labelled: hasLabel }, i) => {
            const top = AXIS + 20 + tier * TIER;
            const delay = 0.35 + i * 0.07;
            const done = g.marks.every((m) => m.done || m.date < today);
            const multi = g.marks.length > 1;
            const sameDay = new Map<ISODate, number>();
            const hot = open === i;
            return (
              <motion.g
                key={g.from}
                initial={still ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: past && !hot ? 0.6 : 1, y: 0 }}
                transition={{ type: 'spring', stiffness: 260, damping: 22, delay: hot ? 0 : delay }}
                data-testid="timeline-stop"
                tabIndex={0}
                role="button"
                aria-label={`${lines.join(', ')}: ${g.marks.map((m) => `${m.code} ${m.title}, ${fmt(m.date, 'LLL d')}`).join('; ')}`}
                className="cursor-pointer outline-none"
                onMouseEnter={() => setOpen(i)}
                onFocus={() => setOpen(i)}
                onBlur={() => setOpen(null)}
                onClick={() => setOpen(hot ? null : i)}
              >
                <rect x={Math.min(l, cx - 30) - 4} y={AXIS - 14} width={Math.max(r, cx + 30) - Math.min(l, cx - 30) + 8} height={top - AXIS + 44} fill="transparent" />
                {multi ? (
                  <rect
                    x={l - 13}
                    y={AXIS - 13}
                    width={r - l + 26}
                    height={26}
                    rx={13}
                    fill={g.tight ? 'var(--color-tight-bg)' : 'var(--color-paper-sunk)'}
                    stroke={hot ? 'var(--color-ink)' : g.tight ? 'var(--color-tight-line)' : 'var(--color-line-strong)'}
                  />
                ) : null}
                {g.marks.map((m) => {
                  const n = sameDay.get(m.date) ?? 0;
                  sameDay.set(m.date, n + 1);
                  const count = g.marks.filter((o) => o.date === m.date).length;
                  return <Marker key={m.id} kind={m.kind} x={x(m.date) + (n - (count - 1) / 2) * 11} y={AXIS} context={m.context} size={1.25} />;
                })}
                {!multi && hot ? <circle cx={l} cy={AXIS} r={12} fill="none" stroke="var(--color-ink)" strokeWidth="1.5" /> : null}
                {done ? <DoneBadge x={(l + r) / 2} delay={delay + 0.35} still={still} /> : null}
                {hasLabel ? <>
                <line x1={(l + r) / 2} x2={cx} y1={AXIS + (multi ? 14 : 9)} y2={top} stroke="var(--color-line-strong)" />
                <text x={cx} y={top + 13} textAnchor="middle" fill="var(--color-ink)" fontSize="12.5" fontWeight="700">{lines[0]}</text>
                <text x={cx} y={top + 27} textAnchor="middle" fill="var(--color-ink-muted)" fontSize="11">{lines[1]}</text>
                {lines[2] ? <text x={cx} y={top + 41} textAnchor="middle" fill="var(--color-tight)" fontSize="11" fontWeight="700">{lines[2]}</text> : null}
                </> : null}
              </motion.g>
            );
          })}

          {still ? null : stops.filter((st) => st.past).map((st, i) => <Confetti key={`c:${st.g.from}`} x={(st.l + st.r) / 2} y={AXIS - 22} delay={0.9 + i * 0.12} seed={i * 1.7} />)}

          <Student x={todayX} y={AXIS - 2} still={still} />
        </svg>
      ) : (
        <div style={{ height: AXIS + 80 }} />
      )}

      {openStop ? <ZoomView stop={openStop.g} today={today} context={context} left={Math.min(Math.max(openStop.cx, 10), width - 10)} top={AXIS + 20 + openStop.tier * TIER + 50} width={width} /> : null}
      {daysLeft !== null ? <p className="sr-only">{`${daysLeft} days from today to the next ${noun}: ${nextLabel}.`}</p> : null}
    </div>
  );
}

function Pill({ x, text, fill, ink, stroke }: { x: number; text: string; fill: string; ink: string; stroke?: string }) {
  const w = textW(text) * 0.95 + 18;
  return (
    <g>
      <rect x={x - w / 2} y={AXIS - 11} width={w} height={22} rx={11} fill={fill} stroke={stroke} />
      <text x={x} y={AXIS + 4} textAnchor="middle" fill={ink} fontSize="11" fontWeight="700">{text}</text>
    </g>
  );
}

/** Weight per day: past days are squeezed, the next three weeks stretched. Returns prefix sums (length span + 1). */
export function dayScale(start: ISODate, span: number, today: ISODate): number[] {
  const offset = daysFrom(start, today);
  const cum = [0];
  for (let d = 0; d < span; d++) {
    const ahead = d - offset;
    const w = ahead < 0 ? 0.7 : ahead < 21 ? 1.9 : 1;
    cum.push(cum[d] + w);
  }
  return cum;
}

const COL = 92;

/**
 * Hovering a stop opens a close-up of the same timeline: one column per day around it, each
 * item in its own slot with its time, and the full days between written on the line.
 */
function ZoomView({ stop, today, context, left, top, width }: { stop: TimelineGroup; today: ISODate; context: TimelineMark[]; left: number; top: number; width: number }) {
  const from = DateTime.fromISO(stop.from, { zone: 'utc' }).minus({ days: 1 });
  const n = Math.min(10, daysFrom(stop.from, stop.to) + 3);
  const days = Array.from({ length: n }, (_, i) => from.plus({ days: i }).toISODate()!);
  const items = [...stop.marks, ...context.filter((c) => days.includes(c.date))];
  const w = n * COL;
  const clampedLeft = Math.min(Math.max(left, w / 2 + 4), width - w / 2 - 4);
  const withItems = days.filter((d) => items.some((m) => m.date === d));
  return (
    <motion.div
      role="tooltip"
      initial={{ opacity: 0, scale: 0.94, y: -6 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{ type: 'spring', stiffness: 380, damping: 28 }}
      className="pointer-events-none absolute z-10 origin-top rounded-card border border-line bg-paper-raised/95 p-3 shadow-[0_18px_40px_-16px_rgb(15_16_19/0.35)] backdrop-blur"
      style={{ left: clampedLeft - (w + 24) / 2, top, width: w + 24 }}
    >
      <div className="grid" style={{ gridTemplateColumns: `repeat(${n}, ${COL}px)` }}>
        {days.map((d) => (
          <p key={d} className={`text-center text-[11px] ${d === today ? 'font-bold text-brand-700' : 'text-ink-muted'}`}>
            <span className="block font-semibold uppercase">{fmt(d, 'ccc')}</span>
            <span className="nums">{fmt(d, 'LLL d')}</span>
          </p>
        ))}
      </div>
      <div className="relative my-2 h-5">
        <span className="absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-line-strong" />
        {withItems.map((d, i) => {
          const prev = withItems[i - 1];
          if (!prev) return null;
          const between = daysFrom(prev, d) - 1;
          const a = days.indexOf(prev) * COL + COL / 2;
          const b = days.indexOf(d) * COL + COL / 2;
          return (
            <span key={d} className={`nums absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border px-1.5 text-[10px] font-semibold whitespace-nowrap ${between <= 1 ? 'border-tight-line bg-tight-bg text-tight' : 'border-line bg-paper-raised text-ink-muted'}`} style={{ left: (a + b) / 2 }}>
              {between === 0 ? 'next day' : `${between} day${between === 1 ? '' : 's'} between`}
            </span>
          );
        })}
        <svg className="absolute inset-0 overflow-visible" width={w} height={20}>
          {days.map((d, i) => {
            const here = items.filter((m) => m.date === d);
            return here.map((m, j) => <Marker key={m.id} kind={m.kind} x={i * COL + COL / 2 + (j - (here.length - 1) / 2) * 12} y={10} context={m.context} />);
          })}
        </svg>
      </div>
      <div className="grid gap-x-1" style={{ gridTemplateColumns: `repeat(${n}, ${COL}px)` }}>
        {days.map((d) => (
          <ul key={d} className="space-y-1">
            {items.filter((m) => m.date === d).map((m) => (
              <li key={m.id} className={`rounded-control px-1.5 py-1 text-center ${m.context ? 'border border-dashed border-line-strong' : 'bg-paper-sunk'}`}>
                <p className="text-[11px] leading-tight font-bold text-ink">{m.code}</p>
                <p className="truncate text-[10px] leading-tight text-ink-soft">{m.title}</p>
                <p className="nums text-[10px] leading-tight text-ink-muted">{m.time ?? 'end of day'}{m.done ? ' · done' : ''}</p>
              </li>
            ))}
          </ul>
        ))}
      </div>
    </motion.div>
  );
}
