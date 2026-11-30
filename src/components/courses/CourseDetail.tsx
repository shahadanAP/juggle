import { motion, useReducedMotion } from 'motion/react';
import { useEffect, useId, useState } from 'react';
import { courseWork } from '../../logic/courseLoad';
import { formatDate, formatHours } from '../../lib/format';
import { DEFAULT_SCALE, gradeOutlook, letterCheck, scaleFor, targetLetterFor, validScale, type LetterCheck, type ScaleStep, type TargetCheck } from '../../logic/gradePlan';
import { projectByCourse } from '../../logic/semesterStats';
import { parseMark } from '../grades/gradeText';
import { TYPE } from '../today/dueDetails';
import type { Course, Deliverable, PlannerInput, ScheduleResult, WeeklySlot } from '../../types';
import { classDatesLabel } from '../../lib/blockWeek';
import { Button, Icon } from '../ui';

const byDue = (a: Deliverable, b: Deliverable) => (a.due ?? '9999').localeCompare(b.due ?? '9999');
const r0 = (n: number) => Math.round(n);

/** Prep hours already planned for one deliverable, from the schedule's own blocks — not a guess. */
function prepHoursFor(schedule: ScheduleResult | null, deliverableId: string): number {
  if (!schedule) return 0;
  const taskId = `prep:${deliverableId}`;
  return schedule.blocks.filter((b) => b.taskId === taskId).reduce((sum, b) => sum + (Date.parse(b.end) - Date.parse(b.start)) / 3_600_000, 0);
}

/** Verdict colour, for the ring and the headline's emphasis. */
const TONE: Record<TargetCheck['verdict'], { ring: string; text: string }> = {
  secured: { ring: 'var(--color-ok)', text: 'text-ok' },
  'on-track': { ring: 'var(--color-ok)', text: 'text-ok' },
  reachable: { ring: 'var(--color-brand-600)', text: 'text-brand-700' },
  'out-of-reach': { ring: 'var(--color-over)', text: 'text-over' },
};

// ---------- the ring ----------

/**
 * The course grade as a ring: the solid arc is what's guaranteed (0 on the rest), the lighter arc
 * where the current pace lands, the grey arc the most still possible; a tick marks the target.
 */
function GradeRing({ check, current, still }: { check: LetterCheck; current: number | null; still: boolean }) {
  const R = 64;
  const C = 2 * Math.PI * R;
  const arc = (pct: number) => `${(Math.max(0, Math.min(100, pct)) / 100) * C} ${C}`;
  const a = ((check.target / 100) * 360 - 90) * (Math.PI / 180);
  const tick = { x1: 80 + Math.cos(a) * 52, y1: 80 + Math.sin(a) * 52, x2: 80 + Math.cos(a) * 78, y2: 80 + Math.sin(a) * 78 };
  const tone = TONE[check.verdict].ring;
  const draw = (pct: number, delay: number) => ({
    initial: still ? false : { strokeDasharray: `0 ${C}` },
    animate: { strokeDasharray: arc(pct) },
    transition: { duration: 1, ease: [0.22, 1, 0.36, 1] as [number, number, number, number], delay },
  });
  return (
    <div className="relative mx-auto size-40 shrink-0">
      <svg viewBox="0 0 160 160" className="size-full" aria-hidden="true">
        <g transform="rotate(-90 80 80)">
          <circle cx="80" cy="80" r={R} fill="none" stroke="var(--color-paper-sunk)" strokeWidth="14" />
          <motion.circle cx="80" cy="80" r={R} fill="none" stroke="var(--color-line-strong)" strokeOpacity=".6" strokeWidth="14" strokeLinecap="round" {...draw(check.bestPct, 0)} />
          {check.pacePct !== null ? <motion.circle cx="80" cy="80" r={R} fill="none" stroke={tone} strokeOpacity=".35" strokeWidth="14" strokeLinecap="round" {...draw(check.pacePct, 0.15)} /> : null}
          <motion.circle cx="80" cy="80" r={R} fill="none" stroke={tone} strokeWidth="14" strokeLinecap="round" {...draw(check.securedPct, 0.3)} />
        </g>
        <line {...tick} stroke="var(--color-ink)" strokeWidth="3" strokeLinecap="round" />
      </svg>
      <div className="absolute inset-0 grid place-content-center text-center">
        <p className="text-[11px] font-semibold tracking-wide text-ink-muted uppercase">So far</p>
        <p className="nums font-display text-4xl leading-none font-extrabold tracking-tight text-ink">
          {current === null ? '–' : r0(current)}
          {current === null ? null : <span className="text-lg text-ink-muted">%</span>}
        </p>
      </div>
    </div>
  );
}

// ---------- the headline ----------

function headline(check: LetterCheck, band: string, need: number | null, fallbackNeed: number | null, nothingGraded: boolean): { lead: string; emphasis: string; tail: string } {
  if (check.verdict === 'secured') return { lead: '', emphasis: `${band} is locked in.`, tail: ' Whatever happens on the rest, you keep it.' };
  if (check.verdict === 'out-of-reach') {
    if (check.suggest && fallbackNeed !== null) return { lead: `${band} is out of reach. `, emphasis: `${check.suggest.letter} is still yours`, tail: ` with ${Math.ceil(Math.max(0, fallbackNeed))}% on what's left.` };
    return { lead: `${band} is out of reach. `, emphasis: `${r0(check.bestPct)}% is the most`, tail: ' still possible.' };
  }
  if (need === null) return { lead: '', emphasis: 'Every item has a mark.', tail: '' };
  if (nothingGraded) return { lead: 'Average ', emphasis: `${Math.ceil(need)}%`, tail: ` across the course to get ${band}.` };
  if (check.verdict === 'on-track') return { lead: `On track for ${band}. Keep `, emphasis: `${Math.ceil(need)}%+`, tail: ' on what’s left.' };
  return { lead: 'Score ', emphasis: `${Math.ceil(need)}%`, tail: ` on everything left to get ${band}.` };
}

// ---------- the target control ----------

/**
 * The target, picked from this course's own letter scale (A+ … D), each letter with the percentage
 * it starts at. The scale itself is editable, because every outline draws the lines differently.
 */
function TargetControl({ scale, target, onSetTarget, onSetScale }: { scale: ScaleStep[]; target: ScaleStep; onSetTarget?: (letter: string) => void; onSetScale?: (scale: ScaleStep[]) => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(scale);
  useEffect(() => setDraft(scale), [scale]);
  const valid = validScale(draft);
  return (
    <div>
      <p className="mb-1.5 text-[11px] font-semibold tracking-wide text-ink-muted uppercase">Your target</p>
      <div role="radiogroup" aria-label="Target grade" className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
        {scale.map((s) => {
          const on = s.letter === target.letter;
          return (
            <button
              key={s.letter}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={`${s.letter}, ${s.min}% and up`}
              disabled={!onSetTarget}
              onClick={() => onSetTarget?.(s.letter)}
              className={`flex min-w-[3.25rem] shrink-0 flex-col items-center rounded-[12px] px-2 py-1.5 transition-all duration-200 ${
                on ? 'bg-ink text-white shadow-[0_4px_12px_-4px_rgb(15_16_19/0.5)]' : 'bg-paper-sunk text-ink hover:bg-line'
              }`}
            >
              <span className="text-sm font-bold">{s.letter}</span>
              <span className={`nums text-[10px] ${on ? 'text-white/70' : 'text-ink-muted'}`}>{s.min}%</span>
            </button>
          );
        })}
      </div>
      {onSetScale ? (
        editing ? (
          <div className="mt-2 rounded-[14px] border border-line bg-paper-raised p-3">
            <p className="text-xs text-ink-soft">Where each letter starts, as your course outline lists it.</p>
            <div className="mt-2 grid grid-cols-4 gap-2 sm:grid-cols-6">
              {draft.map((s, i) => (
                <label key={s.letter} className="text-[11px] font-bold text-ink">
                  {s.letter}
                  <span className="mt-0.5 flex items-center rounded-[8px] bg-paper-sunk px-1.5">
                    <input
                      inputMode="decimal"
                      autoComplete="off"
                      value={Number.isFinite(s.min) ? s.min : ''}
                      onChange={(e) => setDraft(draft.map((x, j) => (j === i ? { ...x, min: e.target.value === '' ? NaN : Number(e.target.value) } : x)))}
                      className="nums h-8 w-full bg-transparent text-right text-sm font-bold outline-none focus-visible:outline-none"
                    />
                    <span className="text-xs text-ink-muted">%</span>
                  </span>
                </label>
              ))}
            </div>
            {!valid ? <p className="mt-2 text-xs font-semibold text-over">Each letter needs a percentage from 1 to 100, lower than the one above it.</p> : null}
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" disabled={!valid} onClick={() => { onSetScale(draft); setEditing(false); }}>Save scale</Button>
              <Button size="sm" variant="secondary" onClick={() => setDraft(DEFAULT_SCALE)}>Reset to default</Button>
              <Button size="sm" variant="ghost" onClick={() => { setDraft(scale); setEditing(false); }}>Cancel</Button>
            </div>
          </div>
        ) : (
          <button type="button" onClick={() => setEditing(true)} className="mt-1 text-xs font-semibold text-brand-700 hover:underline">
            Edit this course&apos;s grade scale
          </button>
        )
      ) : null}
    </div>
  );
}

// ---------- how the grade is made ----------

/**
 * One bar, split by weight: each graded item fills to its mark, each open item shows what it needs.
 * The whole bar is the course: where the points are, and which ones are still to play for.
 */
function WeightMap({ items, marks, need, still }: { items: Deliverable[]; marks: Map<string, number>; need: number | null; still: boolean }) {
  const graded = items.filter((d) => d.weightPct > 0);
  if (graded.length === 0) return null;
  return (
    <section aria-label="How your grade is made" className="mt-6">
      <div className="flex items-baseline justify-between">
        <h3 className="text-[13px] font-semibold text-ink">How your grade is made</h3>
        <p className="text-xs text-ink-muted">Width is weight · fill is your mark</p>
      </div>
      <div className="mt-2 flex h-16 gap-1">
        {graded.map((d, i) => {
          const mark = marks.get(d.id);
          const open = mark === undefined;
          const wide = d.weightPct >= 9;
          return (
            <div
              key={d.id}
              title={`${d.title} · ${d.weightPct}%${open ? '' : ` · ${mark}%`}`}
              className={`relative min-w-0 overflow-hidden rounded-[10px] ${open ? 'border border-dashed border-line-strong bg-paper-raised' : 'bg-paper-sunk'}`}
              style={{ flexGrow: d.weightPct, flexBasis: 0 }}
            >
              {open ? null : (
                // Full height, scaled from the bottom: the same fill as animating `height`, without a layout pass per frame.
                <motion.span
                  className="absolute inset-x-0 bottom-0 bg-brand-600"
                  style={{ height: '100%', originY: 1 }}
                  initial={still ? false : { scaleY: 0 }}
                  animate={{ scaleY: Math.max(0, Math.min(100, mark)) / 100 }}
                  transition={{ duration: 0.8, delay: i * 0.05, ease: [0.22, 1, 0.36, 1] }}
                />
              )}
              {wide ? <span className={`absolute inset-x-1.5 top-1.5 truncate text-[11px] font-semibold ${d.weightPct < 20 ? 'max-sm:hidden' : ''} ${open || mark! < 80 ? 'text-ink-soft' : 'text-white'}`}>{d.title}</span> : null}
              <span className={`nums absolute right-1.5 bottom-1.5 text-[11px] ${d.weightPct < 8 ? 'max-sm:hidden' : ''} font-bold ${open ? 'text-ink-muted' : mark! > 25 ? 'text-white' : 'text-ink'}`}>
                {open ? (wide && need !== null && need > 0 && need <= 100 ? (<><span className={d.weightPct < 20 ? 'max-sm:hidden' : ''}>need </span>{Math.ceil(need)}</>) : `${d.weightPct}%`) : mark}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

// ---------- the list ----------

/** The mark box: type a mark (0–100); it saves on Enter or when you leave the box. Clear it to remove. */
function MarkInput({ title, mark, onMark }: { title: string; mark: number | undefined; onMark: (score: number | null) => void }) {
  const [text, setText] = useState(mark === undefined ? '' : String(mark));
  useEffect(() => setText(mark === undefined ? '' : String(mark)), [mark]);
  const [problem, setProblem] = useState<string | null>(null);
  const errorId = useId();
  const commit = () => {
    const t = text.trim();
    if (t === '') setProblem(null);
    if (t === '') return mark === undefined ? undefined : onMark(null);
    const typed = parseMark(t);
    if (!typed.ok) return setProblem(typed.message);
    setProblem(null);
    if (typed.value !== null && typed.value !== mark) onMark(Math.round(typed.value * 10) / 10);
  };
  return (
    <span className="flex flex-col items-end gap-1">
    <label className={`flex h-10 items-center gap-0.5 rounded-[12px] px-2.5 transition-colors focus-within:ring-2 focus-within:ring-brand-600 ${problem ? 'ring-2 ring-over' : ''} ${mark === undefined ? 'bg-paper-sunk' : 'bg-brand-50'}`}>
      <span className="sr-only">Your mark for {title}, out of 100</span>
      <input
        inputMode="decimal"
        autoComplete="off"
        placeholder="Mark"
        value={text}
        aria-invalid={problem ? true : undefined}
        aria-describedby={problem ? errorId : undefined}
        onChange={(e) => {
          setText(e.target.value);
          setProblem(null);
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        }}
        className="nums w-12 bg-transparent text-right text-base font-bold text-ink outline-none focus-visible:outline-none placeholder:text-sm placeholder:font-medium placeholder:text-ink-muted"
      />
      <span className="text-sm font-semibold text-ink-muted">%</span>
    </label>
    {problem ? <span id={errorId} role="alert" className="max-w-40 text-right text-xs font-semibold text-over">{problem}</span> : null}
    </span>
  );
}

function NeedPill({ need, floor, band }: { need: number | null; floor: number | undefined; band: string }) {
  if (need === null) return null;
  if (need <= 0) return <span className="rounded-full bg-ok-bg px-2.5 py-1 text-xs font-bold text-ok">Secured</span>;
  if (need > 100) return <span className="rounded-full bg-over-bg px-2.5 py-1 text-xs font-bold text-over">Out of reach</span>;
  return (
    <span className="text-right">
      <span className={`nums block text-sm font-bold ${need >= 90 ? 'text-tight' : 'text-ink'}`}>
        {Math.ceil(need)}%<span className="text-xs font-semibold text-ink-muted"> for {band}</span>
      </span>
      {floor !== undefined && floor < need - 0.5 ? <span className="nums block text-[11px] text-ink-muted">at least {Math.ceil(floor)}%</span> : null}
    </span>
  );
}

function Row({ d, schedule, mark, need, floor, band, onMark }: { d: Deliverable; schedule: ScheduleResult | null; mark: number | undefined; need: number | null; floor: number | undefined; band: string; onMark?: (score: number | null) => void }) {
  const type = TYPE[d.type];
  const hours = prepHoursFor(schedule, d.id);
  const graded = d.weightPct > 0;
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-3 sm:flex-nowrap">
      <span aria-hidden="true" className={`grid size-9 shrink-0 place-items-center rounded-[10px] ${mark !== undefined ? 'bg-brand-600 text-white' : 'bg-paper-sunk text-ink-soft'}`}>
        <Icon name={mark !== undefined ? 'check' : type.icon} size={16} />
      </span>
      {/* On a phone the name has the first line to itself; what it needs and the mark box go under it. */}
      <div className="min-w-0 flex-1 basis-[calc(100%-3rem)] sm:basis-0">
        <p className="font-semibold break-words text-ink sm:truncate">{d.title}</p>
        <p className="text-xs text-ink-muted sm:truncate">
          {d.weightPct > 0 ? <span className="nums font-semibold text-ink-soft">{d.weightPct}%</span> : 'Not graded'}
          {' · '}
          {d.status === 'TBA' || !d.due ? 'No date yet' : formatDate(d.due)}
          {mark === undefined ? ' · ' : null}
          {mark === undefined ? <span className="nums">{d.status === 'done' ? 'Done' : hours > 0 ? `${formatHours(hours)} planned` : 'Not planned yet'}</span> : null}
        </p>
      </div>
      {graded ? (
        <div className="ml-auto flex shrink-0 items-center gap-3">
          {mark === undefined ? <NeedPill need={need} floor={floor} band={band} /> : null}
          {onMark ? <MarkInput title={d.title} mark={mark} onMark={onMark} /> : mark !== undefined ? <span className="nums text-sm font-bold text-ink">{mark}%</span> : null}
        </div>
      ) : null}
    </li>
  );
}

// ---------- the screen ----------

/**
 * One course's grade calculator, read top to bottom: where you stand (the ring) and what it takes
 * (one sentence), the target and this course's own scale, how the grade is made, then every item
 * with its mark box and what it needs. Items and weights come from the course's own outline, and
 * every figure updates the moment a mark is typed.
 */
export function CourseDetail({
  input,
  schedule,
  course,
  onClose,
  onSetMark,
  onSetTarget,
  onSetScale,
}: {
  input: PlannerInput;
  schedule: ScheduleResult | null;
  course: Course;
  onClose: () => void;
  /** Saves (or clears, with null) one mark; every figure updates from it at once. */
  onSetMark?: (deliverableId: string, score: number | null) => void;
  /** Picks a letter on the course's scale as the target. */
  onSetTarget?: (letter: string) => void;
  /** Saves this course's grade scale, as its outline states it. */
  onSetScale?: (scale: ScaleStep[]) => void;
}) {
  const still = useReducedMotion() ?? false;
  const scale = scaleFor(input, course.id);
  const targetStep = targetLetterFor(input, course);
  const outlook = gradeOutlook(course, input.grades, targetStep.min);
  const check = letterCheck(course, input.grades, scale, targetStep);
  const marks = new Map(input.grades.map((g) => [g.deliverableId, g.scorePct]));
  // Out of reach: everything shows what it takes for the best band still possible instead.
  const fallback = check.verdict === 'out-of-reach' && check.suggest ? check.suggest : null;
  const rowOutlook = fallback ? gradeOutlook(course, input.grades, fallback.pct) : outlook;
  const rowBand = fallback?.letter ?? targetStep.letter;
  const items = [...course.deliverables].sort(byDue);
  const totalPlanned = items.reduce((sum, d) => sum + prepHoursFor(schedule, d.id), 0);
  const work = courseWork(input, schedule, Date.now()).find((w) => w.course.id === course.id);
  const term = projectByCourse(input).find((p) => p.course.id === course.id);
  const slotH = (s: WeeklySlot) => {
    const [sh, sm] = s.start.split(':').map(Number);
    const [eh, em] = s.end.split(':').map(Number);
    return (eh * 60 + em - (sh * 60 + sm)) / 60;
  };
  // A Block Week course meets only in its week: say when, not "a week".
  const weekly = course.classMeetings.filter((s) => !s.from && !s.until);
  const dated = course.classMeetings.filter((s) => s.from || s.until);
  const classDates = weekly.length === 0 && dated.length > 0 ? classDatesLabel(dated[0]) : null;
  const classH = (classDates ? dated : weekly.length > 0 ? weekly : course.classMeetings).reduce((sum, s) => sum + slotH(s), 0);
  const h = headline(check, targetStep.letter, outlook.neededPct, rowOutlook.neededPct, outlook.gradedWeight === 0);
  const tone = TONE[check.verdict];
  const numbers: [string, number | null, string][] = [
    ['Guaranteed', check.securedPct, 'with 0 on the rest'],
    ['At your pace', check.pacePct, 'if the rest matches so far'],
    ['Best possible', check.bestPct, 'with 100 on the rest'],
  ];

  return (
    <div className="overflow-hidden rounded-[28px] border border-line bg-paper-raised shadow-[0_1px_2px_rgb(15_16_19/0.04),0_24px_48px_-28px_rgb(15_16_19/0.25)]">
      {/* Header */}
      <div data-spot={`course:${course.code.replace(/\s+/g, '-')}`} className="flex items-start justify-between gap-3 px-5 pt-5 sm:px-8 sm:pt-7">
        <div className="min-w-0">
          <p className="text-[13px] font-semibold tracking-wide text-ink-muted">{course.code}</p>
          <h2 className="font-display text-2xl leading-tight font-extrabold tracking-tight text-ink sm:text-[28px]">{course.name}</h2>
        </div>
        <Button size="sm" variant="ghost" onClick={onClose} icon={<Icon name="arrow-left" size={16} />}>
          All courses
        </Button>
      </div>

      {/* Hero: the ring and the one sentence that matters */}
      <div className="mt-5 grid items-center gap-6 px-5 sm:grid-cols-[auto_1fr] sm:px-8">
        <GradeRing check={check} current={outlook.currentPct} still={still} />
        <div className="min-w-0">
          <motion.p
            key={`${h.lead}${h.emphasis}${h.tail}`}
            initial={still ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35 }}
            className="font-display text-2xl leading-snug font-bold tracking-tight text-ink sm:text-[28px]"
          >
            {h.lead}
            <span className={tone.text}>{h.emphasis}</span>
            {h.tail}
          </motion.p>
          <div className="mt-4">
            <TargetControl scale={scale} target={targetStep} onSetTarget={onSetTarget} onSetScale={onSetScale} />
          </div>
          {check.suggest && onSetTarget ? (
            <p className="mt-2 text-sm text-ink-soft">
              {check.suggest.why === 'higher' ? `Your pace clears ${check.suggest.letter} (${check.suggest.pct}%). ` : null}
              <button type="button" onClick={() => onSetTarget(check.suggest!.letter)} className="font-semibold text-brand-700 hover:underline">
                Aim for {check.suggest.letter}
                {check.suggest.why === 'lower' ? ' instead' : ''}
              </button>
            </p>
          ) : null}
        </div>
      </div>

      {/* Three numbers: the range the course can still land in */}
      <dl className="mx-5 mt-6 grid grid-cols-3 divide-x divide-line rounded-[18px] bg-paper-sunk/70 py-3 text-center sm:mx-8">
        {numbers.map(([label, value, hint]) => (
          <div key={label} className="px-2">
            <dt className="text-[11px] font-semibold text-ink-muted">{label}</dt>
            <dd className="nums font-display text-xl font-extrabold text-ink">{value === null ? '–' : `${r0(value)}%`}</dd>
            <dd className="hidden text-[10px] text-ink-muted sm:block">{hint}</dd>
          </div>
        ))}
      </dl>

      <div className="px-5 sm:px-8">
        <WeightMap items={items} marks={marks} need={rowOutlook.neededPct} still={still} />
      </div>

      {/* Every item, as one grouped list */}
      <div className="mt-6 px-5 sm:px-8">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-[13px] font-semibold text-ink">Every deliverable this term</h3>
          {onSetMark && items.length > 0 ? <p className="text-xs text-ink-muted">Type a mark as it comes back</p> : null}
        </div>
        {items.length === 0 ? (
          <p className="mt-2 text-sm text-ink-soft">No graded items yet. Add them from the course outline.</p>
        ) : (
          <ul className="mt-2 divide-y divide-line overflow-hidden rounded-[18px] border border-line">
            {items.map((d) => (
              <Row
                key={d.id}
                d={d}
                schedule={schedule}
                mark={marks.get(d.id)}
                need={rowOutlook.neededPct}
                floor={rowOutlook.floors[d.id]}
                band={rowBand}
                onMark={onSetMark ? (score) => onSetMark(d.id, score) : undefined}
              />
            ))}
          </ul>
        )}
      </div>

      {/* Study time: quieter, at the end */}
      <div className="mx-5 mt-6 mb-5 grid grid-cols-2 gap-x-4 gap-y-1 rounded-[18px] bg-paper-sunk/70 px-4 py-3 text-sm sm:mx-8 sm:mb-7 sm:grid-cols-4">
        <p className="col-span-2 text-[11px] font-semibold text-ink-muted sm:col-span-4">Study time this term</p>
        <p><span className="nums font-bold text-ink">{formatHours(classH)}</span> <span className="text-ink-soft">{classDates ? `class, ${classDates}` : 'class a week'}</span></p>
        <p><span className="nums font-bold text-ink">{formatHours(term?.upkeep ?? 0)}</span> <span className="text-ink-soft">weekly work</span></p>
        <p><span className="nums font-bold text-ink">{formatHours(term?.prep ?? 0)}</span> <span className="text-ink-soft">assignment &amp; exam prep</span></p>
        <p><span className="nums font-bold text-ink">{formatHours(totalPlanned)}</span> <span className="text-ink-soft">prep planned</span></p>
        {work && work.unplacedH > 0 ? (
          <p className="col-span-2 mt-1 flex items-center gap-1.5 text-xs font-semibold text-over sm:col-span-4">
            <Icon name="alert" size={13} />
            {formatHours(work.unplacedH)} of this course&apos;s work doesn&apos;t fit in your week yet.
          </p>
        ) : null}
      </div>
    </div>
  );
}
