import { AnimatePresence, motion, useScroll, useTransform, type MotionValue } from 'motion/react';
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { SignInPanel } from '../components/auth/SignInPanel';
import { LogoMark } from '../components/brand/Logo';
import { CountUp, Highlight, Reveal, SplitText, scrollToTarget, useReducedMotionSafe } from '../components/motion';
import { JuggleScene } from '../components/landing/JuggleScene';
import { LoadBar } from '../components/radar/LoadBar';
import { Banner, Button, ButtonLink, Icon, StatusBadge, type IconName } from '../components/ui';
import { useApp } from '../lib/appState';
import { formatLoad } from '../lib/format';
import type { LoadStatus } from '../types';

/* ---------- Sample data: Priya's fall, as the radar shows it ---------- */

interface SampleWeek {
  week: number;
  dates: string;
  needed: number;
  free: number;
  status: LoadStatus;
  current?: boolean;
  est?: boolean;
  sameDay?: string;
  fix?: string;
  /** Hidden on phones so the preview stays short. */
  wide?: boolean;
}

const SAMPLE_WEEKS: SampleWeek[] = [
  { week: 6, dates: 'Oct 12 – 18', needed: 26, free: 42, status: 'green', current: true },
  { week: 7, dates: 'Oct 19 – 25', needed: 39, free: 42, status: 'amber' },
  {
    week: 8,
    dates: 'Oct 26 – Nov 1',
    needed: 47,
    free: 40,
    status: 'red',
    est: true,
    sameDay: 'Thu Oct 29',
    fix: 'Start FNCE 341 midterm prep in week 7 instead',
  },
  { week: 9, dates: 'Nov 2 – 8', needed: 31, free: 41, status: 'green', wide: true },
];

/** The skyline in the preview: the next ten weeks' load (needed ÷ free). */
const SKYLINE: { load: number; status: LoadStatus }[] = [
  { load: 0.62, status: 'green' },
  { load: 0.93, status: 'amber' },
  { load: 1.18, status: 'red' },
  { load: 0.76, status: 'green' },
  { load: 0.7, status: 'green' },
  { load: 0.88, status: 'amber' },
  { load: 0.66, status: 'green' },
  { load: 0.81, status: 'green' },
  { load: 0.97, status: 'amber' },
  { load: 0.58, status: 'green' },
];
const SKY_COLOR: Record<LoadStatus, string> = { green: 'bg-brand-300', amber: 'bg-brand-600', red: 'bg-over' };

function EstTag() {
  return (
    <span className="meta inline-flex items-center rounded-md border border-dashed border-line-strong px-1.5 text-ink-muted">
      est.<span className="sr-only"> (estimated from usual shifts)</span>
    </span>
  );
}

/** One week as the radar shows it. Used in the hero and in "How it works". */
function WeekLine({ w }: { w: SampleWeek }) {
  const load = w.needed / w.free;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <p className="flex flex-wrap items-center gap-x-2.5 text-sm">
          <span className="font-semibold text-ink">Week {w.week}</span>
          <span className="meta text-ink-muted">{w.dates}</span>
          {w.current ? <span className="font-medium text-brand-700">This week</span> : null}
          {w.est ? <EstTag /> : null}
        </p>
        <StatusBadge status={w.status} size="sm" />
      </div>
      <div className="fill-on-reveal mt-3 mr-2">
        <LoadBar load={load} status={w.status} />
      </div>
      <p className="nums mt-2 flex flex-wrap items-baseline gap-x-2 text-sm text-ink-soft">
        <span className="font-semibold text-ink">{formatLoad(load)}</span>
        <span>
          {w.needed} h needed / {w.free} h free
        </span>
      </p>
    </>
  );
}

/* ---------- Hero preview: the real radar rising up out of the page as you scroll ---------- */

/** Scroll progress through the preview's entrance, shared by its parts. */
type Progress = MotionValue<number>;

/** One skyline column, growing up from the baseline in turn as the panel rises. */
function SkyBar({ w, i, progress, still }: { w: (typeof SKYLINE)[number]; i: number; progress: Progress; still: boolean }) {
  const scaleY = useTransform(progress, [0.25 + i * 0.035, 0.62 + i * 0.035], [0, 1]);
  return (
    <motion.span
      className={`flex-1 origin-bottom rounded-t-[5px] ${SKY_COLOR[w.status]} ${i === 0 ? 'outline-2 outline-offset-2 outline-brand-700' : ''}`}
      style={{ height: `${(Math.min(w.load, 1.25) / 1.25) * 100}%`, ...(still ? {} : { scaleY }) }}
    />
  );
}

/** One week row, sliding up into its slot a beat after the one above it. */
function RisingRow({ w, i, progress, still }: { w: SampleWeek; i: number; progress: Progress; still: boolean }) {
  const start = 0.32 + i * 0.09;
  const y = useTransform(progress, [start, start + 0.3], [70, 0]);
  const opacity = useTransform(progress, [start, start + 0.22], [0, 1]);
  return (
    <motion.li
      style={still ? undefined : { y, opacity }}
      className={`px-5 py-4 sm:px-7 ${w.status === 'red' ? 'bg-over-bg/60' : ''} ${w.wide ? 'hidden sm:block' : ''}`}
    >
      <Reveal effect="fade" delay={200}>
        <WeekLine w={w} />
        {w.sameDay ? (
          <p className="mt-2 flex items-center gap-1.5 text-sm text-ink">
            <Icon name="bolt" size={16} className="shrink-0 text-ink-soft" />
            <span>
              <span className="sr-only">Same-day deadlines: </span>2 things due {w.sameDay}
            </span>
          </p>
        ) : null}
        {w.fix ? (
          <p className="mt-3 flex items-start gap-2 rounded-control bg-brand-700 px-3 py-2.5 text-sm text-white">
            <Icon name="refresh" size={16} className="mt-0.5 shrink-0" />
            <span>
              <span className="font-semibold">Fix:</span> {w.fix}
            </span>
          </p>
        ) : null}
      </Reveal>
    </motion.li>
  );
}

function RadarPreview() {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotionSafe();
  // 0 when the panel's top enters at the bottom of the screen, 1 when it reaches the upper fifth.
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'start 0.18'] });
  const y = useTransform(scrollYProgress, [0, 1], [160, 0]);
  const rotateX = useTransform(scrollYProgress, [0, 1], [38, 0]);
  const scale = useTransform(scrollYProgress, [0, 1], [0.8, 1]);
  const opacity = useTransform(scrollYProgress, [0, 0.25], [0.35, 1]);
  const shadow = useTransform(
    scrollYProgress,
    [0, 1],
    ['0 10px 30px -20px rgb(15 16 19 / 0.2)', '0 60px 110px -40px rgb(15 16 19 / 0.5)'],
  );
  // The sticky note slaps on once the panel has landed.
  const noteScale = useTransform(scrollYProgress, [0.8, 0.95, 1], [0, 1.12, 1]);
  const noteRotate = useTransform(scrollYProgress, [0.8, 1], [-18, 4]);
  const bigY = useTransform(scrollYProgress, [0.15, 0.6], [40, 0]);
  const bigOpacity = useTransform(scrollYProgress, [0.15, 0.5], [0, 1]);

  return (
    <div ref={ref} className="[perspective:1200px]">
      <motion.figure
        aria-label="A sample Crunch Radar: week 8 is overloaded, two weeks ahead"
        className="relative origin-bottom"
        style={reduce ? undefined : { rotateX, scale, y, opacity }}
      >
        <motion.span
          style={reduce ? undefined : { scale: noteScale, rotate: noteRotate }}
          className="absolute -top-5 right-5 z-10 rotate-[4deg] rounded-md bg-highlight sm:right-auto sm:left-[40%] lg:left-[47%] px-3.5 py-2 text-sm font-bold text-ink shadow-[0_10px_24px_-10px_rgb(15_16_19/0.45)] sm:text-base"
        >
          Spotted 2 weeks ahead
        </motion.span>
        <motion.div
          style={reduce ? undefined : { boxShadow: shadow }}
          className="overflow-hidden rounded-[22px] border border-line bg-paper-raised"
        >
          <div className="flex items-center justify-between gap-3 border-b border-line bg-brand-700 px-4 py-3 text-white sm:px-6">
            <span className="flex items-center gap-2 text-sm font-semibold">
              <LogoMark size={20} tone="onBrand" />
              Crunch Radar
            </span>
            <span className="meta hidden text-brand-100 sm:inline">Priya · Fall 2026</span>
          </div>
          <div className="grid lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
            {/* The one-glance answer */}
            <div className="flex flex-col justify-between border-b border-line p-5 sm:p-7 lg:border-r lg:border-b-0">
              <motion.div style={reduce ? undefined : { y: bigY, opacity: bigOpacity }}>
                <p className="flex items-end gap-3">
                  <span className="font-display text-[72px] leading-[0.8] font-black tracking-[-0.05em] text-over sm:text-[96px]">1</span>
                  <span className="pb-1 font-display text-xl leading-tight font-bold tracking-[-0.02em] text-ink sm:text-2xl">
                    week looks
                    <br />
                    overloaded
                  </span>
                </p>
                <p className="mt-3 text-ink-soft">Week 8 needs 47 h and has 40 h free. Start some prep in week 7 and it fits.</p>
              </motion.div>
              <div aria-hidden="true" className="mt-6">
                <div className="relative flex h-24 items-end gap-1.5">
                  <span className="absolute inset-x-0 border-t border-dashed border-ink/35" style={{ top: `${(1 - 1 / 1.25) * 100}%` }} />
                  {SKYLINE.map((w, i) => (
                    <SkyBar key={i} w={w} i={i} progress={scrollYProgress} still={reduce} />
                  ))}
                </div>
                <div className="meta mt-2 flex justify-between text-ink-muted">
                  <span className="font-medium text-brand-700">Now</span>
                  <span>Week 15</span>
                </div>
              </div>
            </div>
            {/* Week by week */}
            <ol className="divide-y divide-line">
              {SAMPLE_WEEKS.map((w, i) => (
                <RisingRow key={w.week} w={w} i={i} progress={scrollYProgress} still={reduce} />
              ))}
            </ol>
          </div>
        </motion.div>
      </motion.figure>
    </div>
  );
}

/* ---------- Behind the hero: planner paper and a few juggling balls drifting as you scroll ---------- */

function HeroBackdrop() {
  const reduce = useReducedMotionSafe();
  const { scrollY } = useScroll();
  const slow = useTransform(scrollY, [0, 900], [0, -120]);
  const fast = useTransform(scrollY, [0, 900], [0, -260]);
  const sink = useTransform(scrollY, [0, 900], [0, 140]);
  const spin = useTransform(scrollY, [0, 900], [0, 90]);
  const ball = 'absolute rounded-full';
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-1/2 -z-10 w-screen -translate-x-1/2 overflow-hidden">
      {/* Planner ruling, fading out toward the product view. */}
      <div className="planner-rule absolute inset-0 [mask-image:linear-gradient(to_bottom,black_0%,black_45%,transparent_80%)]" />
      <div className="absolute inset-y-0 left-[max(1rem,calc(50%-36rem-1.5rem))] w-px bg-highlight/80 [mask-image:linear-gradient(to_bottom,black_0%,black_50%,transparent_80%)]" />
      <motion.span style={reduce ? undefined : { y: fast }} className={`${ball} top-28 right-[6%] h-24 w-24 bg-highlight sm:h-36 sm:w-36`} />
      <motion.span style={reduce ? undefined : { y: slow, rotate: spin }} className={`${ball} top-[19rem] right-[18%] hidden h-12 w-12 bg-brand-700 sm:block`} />
      <motion.span style={reduce ? undefined : { y: sink }} className={`${ball} top-[30rem] right-[4%] hidden h-16 w-16 border-[6px] border-brand-700 lg:block`} />
      <motion.span style={reduce ? undefined : { y: slow }} className={`${ball} top-[34rem] -left-6 h-20 w-20 bg-brand-700 sm:left-[3%] sm:h-14 sm:w-14`} />
      <motion.span style={reduce ? undefined : { y: fast }} className={`${ball} top-[46rem] right-[10%] hidden h-6 w-6 bg-highlight lg:block`} />
    </div>
  );
}

/* ---------- How it works: the steps scroll by while their product view stays pinned ---------- */

function Vignette({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-panel border border-line bg-paper-raised p-4 text-sm shadow-float sm:p-5 ${className}`}>{children}</div>;
}

function SyllabusVignette() {
  const rows = [
    { item: 'Midterm', due: 'Oct 21', weight: '25%' },
    { item: 'Case write-up', due: 'Nov 18', weight: '15%' },
  ];
  return (
    <Vignette>
      <p className="flex flex-wrap items-center gap-2">
        <span className="rounded-md bg-course-coral px-2 py-0.5 text-xs font-semibold text-course-coral-fg">FNCE 341</span>
        <span className="text-ink-muted">Read from your syllabus</span>
      </p>
      <ul className="mt-3 space-y-1.5">
        {rows.map((r) => (
          <li key={r.item} className="flex items-center gap-2.5 rounded-md bg-paper px-3 py-2.5">
            <Icon name="check-circle" size={16} className="shrink-0 text-ok" />
            <span className="min-w-0 flex-1 truncate font-medium text-ink">{r.item}</span>
            <span className="meta text-ink-soft">{r.due}</span>
            <span className="nums w-10 text-right font-semibold text-ink">{r.weight}</span>
          </li>
        ))}
        <li className="flex items-center gap-2.5 rounded-md border-l-4 border-l-tight bg-tight-bg px-3 py-2.5">
          <Icon name="alert" size={16} className="shrink-0 text-tight" />
          <span className="font-semibold text-tight">Check</span>
          <span className="min-w-0 flex-1 truncate text-ink">Final exam, date TBA</span>
          <span className="nums w-10 text-right font-semibold text-ink">60%</span>
        </li>
      </ul>
      <p className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
        <span className="rounded-md bg-course-lilac px-2 py-0.5 text-xs font-semibold text-course-lilac-fg">Café shift</span>
        <span className="meta text-ink">Thu 4 – 9 pm</span>
        <EstTag />
      </p>
    </Vignette>
  );
}

function CrunchVignette() {
  return (
    <Vignette>
      <WeekLine w={SAMPLE_WEEKS[2]} />
      <p className="mt-2 flex items-center gap-1.5 text-ink">
        <Icon name="bolt" size={16} className="shrink-0 text-ink-soft" />
        <span>
          <span className="sr-only">Same-day deadlines: </span>2 things due Thu Oct 29
        </span>
      </p>
      <p className="mt-3 flex items-start gap-2 rounded-control bg-brand-700 px-3 py-2.5 text-white">
        <Icon name="refresh" size={16} className="mt-0.5 shrink-0" />
        <span>
          <span className="font-semibold">Fix:</span> Start FNCE 341 midterm prep in week 7 instead
        </span>
      </p>
    </Vignette>
  );
}

function ReplanVignette() {
  return (
    <Vignette>
      <p className="inline-flex items-center gap-1.5 rounded-md bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-800">
        <Icon name="refresh" size={13} />
        Your plan changed
      </p>
      <div className="mt-3 rounded-md border-l-4 border-l-course-coral-fg bg-course-coral/60 px-3 py-3">
        <p className="font-semibold text-ink">FNCE 341 midterm prep</p>
        <p className="meta mt-1 flex flex-wrap items-center gap-x-2 text-ink">
          <span className="text-ink-muted line-through decoration-ink-muted/70">Thu 2 pm</span>
          <Icon name="arrow-right" size={15} className="text-ink-soft" />
          <span className="sr-only">moved to</span>
          <span className="rounded bg-paper-raised px-1.5 font-semibold text-brand-800 shadow-card">Sat 9 am</span>
        </p>
      </div>
      <p className="mt-3 text-ink-soft">You added an interview on Thursday, so your prep moved to Saturday morning.</p>
      <p className="mt-3 flex gap-2" aria-hidden="true">
        <span className="inline-flex min-h-8 items-center rounded-md bg-brand-700 px-3 text-xs font-semibold text-white">Accept</span>
        <span className="inline-flex min-h-8 items-center gap-1 rounded-md border border-line-strong px-3 text-xs font-semibold text-ink">
          <Icon name="arrow-left" size={13} />
          Undo
        </span>
      </p>
      <p className="sr-only">You can accept the change or undo it.</p>
    </Vignette>
  );
}

const STEPS: { title: string; text: string; vignette: ReactNode }[] = [
  {
    title: 'Add your syllabi and shifts',
    text: "Upload a syllabus PDF and your usual week of shifts. Juggle reads them, and you check every row before it's saved.",
    vignette: <SyllabusVignette />,
  },
  {
    title: 'See crunch weeks early',
    text: 'The Crunch Radar compares the hours each week needs with the hours you have free, at least 14 days ahead, and suggests what to start sooner.',
    vignette: <CrunchVignette />,
  },
  {
    title: 'Replan when life happens',
    text: 'Add an interview or an extra shift and Juggle replans the next 3 weeks. It shows exactly what moved and why, and you can undo it.',
    vignette: <ReplanVignette />,
  },
];

/** One step's text block. Reports when it sits in the middle of the screen. */
function StepText({ i, onActive, active }: { i: number; onActive: (i: number) => void; active: boolean }) {
  const ref = useRef<HTMLLIElement>(null);
  // Active while the block crosses the middle band of the screen.
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && onActive(i), {
      rootMargin: '-45% 0px -45% 0px',
    });
    io.observe(el);
    return () => io.disconnect();
  }, [i, onActive]);
  const s = STEPS[i];
  return (
    <li ref={ref} className="lg:flex lg:min-h-[70vh] lg:items-center">
      <Reveal className={`transition-opacity duration-500 lg:max-w-md ${active ? 'lg:opacity-100' : 'lg:opacity-35'}`}>
        <p className="meta inline-flex rounded-md bg-highlight px-2 py-0.5 text-ink">Step {String(i + 1).padStart(2, '0')}</p>
        <h3 className="mt-3 font-display text-[30px] leading-[1.05] font-extrabold tracking-[-0.025em] text-ink sm:text-[40px]">{s.title}</h3>
        <p className="mt-4 text-lg leading-relaxed text-ink-soft">{s.text}</p>
        {/* Phones and tablets: the product view sits under its step. */}
        <div className="planner-rule-blue mt-6 rounded-[24px] bg-brand-700 p-4 lg:hidden">{s.vignette}</div>
      </Reveal>
    </li>
  );
}

function HowItWorks() {
  const [active, setActive] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotionSafe();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 0.5', 'end 0.5'] });
  const fill = useTransform(scrollYProgress, [0, 1], [0, 1]);
  return (
    <section aria-labelledby="how-title" className="scroll-mt-20">
      <div className="max-w-3xl">
        <p className="meta text-brand-700">How it works</p>
        <h2 id="how-title" className="mt-3 font-display text-[38px] leading-[1.02] font-extrabold tracking-[-0.03em] text-ink sm:text-[60px]">
          <SplitText>Three steps, then Juggle keeps watch</SplitText>
        </h2>
        <Reveal as="p" delay={120} className="mt-5 max-w-2xl text-lg leading-relaxed text-ink-soft">
          Set up once with what you already have. After that, the radar looks ahead for you every week.
        </Reveal>
      </div>
      <div ref={ref} className="relative mt-12 grid gap-14 lg:mt-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-16">
        {/* The progress rail beside the steps fills as you scroll through them. */}
        <div aria-hidden="true" className="absolute top-[15vh] bottom-[15vh] -left-6 hidden w-[3px] rounded-full bg-line xl:block">
          <motion.div className="h-full w-full origin-top rounded-full bg-highlight" style={reduce ? undefined : { scaleY: fill }} />
        </div>
        <ol className="space-y-16 lg:space-y-0">
          {STEPS.map((_, i) => (
            <StepText key={i} i={i} active={active === i} onActive={setActive} />
          ))}
        </ol>
        <div aria-hidden="true" className="hidden lg:block">
          <div className="sticky top-[calc(50vh-14rem)]">
            <div className="planner-rule-blue relative rounded-[28px] bg-brand-700 p-6 pb-8 shadow-float">
              <p className="meta mb-5 flex items-center gap-2.5 text-brand-100">
                {STEPS.map((_, n) => (
                  <span key={n} className={`h-2 w-10 rounded-full transition-colors duration-500 ${n <= active ? 'bg-highlight' : 'bg-white/20'}`} />
                ))}
                <span className="ml-1.5">Step {active + 1} of 3</span>
              </p>
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.div
                  key={active}
                  className="relative"
                  initial={reduce ? { opacity: 0 } : { opacity: 0, y: 40, rotate: 1.5, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, rotate: 0, scale: 1 }}
                  exit={reduce ? { opacity: 0 } : { opacity: 0, y: -30, rotate: -1, scale: 0.97 }}
                  transition={{ type: 'spring', duration: 0.6, bounce: 0.1 }}
                >
                  {STEPS[active].vignette}
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ---------- Everything else in the plan ---------- */

const FEATURES: { icon: IconName; title: string; text: string }[] = [
  { icon: 'check-circle', title: 'Daily check-in', text: 'Tell Juggle what got done today. Anything unfinished is replanned for you, without the guilt.' },
  { icon: 'briefcase', title: 'Application pipeline', text: 'Every internship application on one board, with follow-up drafts. Sent work stops taking time in your plan.' },
  { icon: 'chart', title: 'Grade tracker', text: 'Add marks as you get them and see what the rest of a course needs for your target.' },
  { icon: 'compare', title: 'What-if', text: 'Try a change first, like an extra shift, and compare the plan before you save anything.' },
  { icon: 'calendar', title: 'Calendar sync', text: 'Subscribe to your plan from any calendar app, or sync it with Google Calendar.' },
  { icon: 'lock', title: 'Private by default', text: 'Only what the plan needs is stored, and it is never sold. Export or delete everything from Settings.' },
];

/* ---------- Built for students who work ---------- */

const FACTS: { value: number; format: (n: number) => string; text: string }[] = [
  { value: 63, format: (n) => `${Math.round(n)}%`, text: 'of 2024 Canadian graduating students worked during their studies' },
  { value: 19.5, format: (n) => `${n.toFixed(1)} h`, text: 'a week, on average, for the students who worked' },
  { value: 41, format: (n) => `${Math.round(n)}%`, text: 'of working students said their job hurts their grades' },
];

const PROMISES = [
  'Never plans over a shift or a class',
  'Never uses your sleep or protected time',
  "Never hides hours that don't fit. It shows them with options",
  'Asks you to confirm anything AI read before it is saved',
];

/* ---------- Page ---------- */

/** Sends the "Sign in" link to the panel below and puts focus where the visitor can act. */
function goToSignIn(e: MouseEvent<HTMLAnchorElement>) {
  const panel = document.getElementById('sign-in');
  if (!panel) return;
  e.preventDefault();
  const field = panel.querySelector<HTMLInputElement>('input[type="email"]');
  scrollToTarget(panel);
  if (field) field.focus({ preventScroll: true });
  else panel.focus({ preventScroll: true });
}

/** Landing page: what Juggle does, "Try the demo", and sign-in. Also the "signed in, no plan yet" home. */
export function Landing() {
  const { mode, user, startDemo, demoStatus, signOut } = useApp();
  const navigate = useNavigate();
  const signedIn = mode === 'signedIn';
  // Which "Try the demo" was pressed, so its message shows next to it.
  const [demoFrom, setDemoFrom] = useState<'hero' | 'closing'>('hero');

  async function onDemo(from: 'hero' | 'closing') {
    setDemoFrom(from);
    if (await startDemo()) navigate('/');
  }

  function demoButton(from: 'hero' | 'closing', onBlue = false) {
    return (
      <Button
        variant={signedIn && !onBlue ? 'secondary' : 'primary'}
        className={onBlue ? 'bg-white! text-brand-800! hover:bg-brand-50! active:bg-brand-100! focus-visible:outline-highlight' : 'h-12 px-6 text-base'}
        onClick={() => void onDemo(from)}
        loading={demoStatus === 'loading' && demoFrom === from}
        disabled={demoStatus === 'loading'}
        loadingText="Loading demo…"
        icon={signedIn ? undefined : <Icon name="arrow-right" size={18} />}
      >
        Try the demo
      </Button>
    );
  }

  function demoMessage(from: 'hero' | 'closing') {
    if (demoFrom !== from) return null;
    if (demoStatus === 'unavailable') {
      return (
        <Banner tone="info" title="Demo coming soon" className="mt-6 text-left">
          Priya&apos;s sample semester isn&apos;t in this build yet. Check back shortly, or sign in to build your own plan.
        </Banner>
      );
    }
    if (demoStatus === 'error') {
      return (
        <Banner tone="error" title="The demo didn't load" className="mt-6 text-left">
          Something went wrong loading the sample semester. Try again in a moment.
        </Banner>
      );
    }
    return null;
  }

  return (
    <div>
      {/* ---------- Hero ---------- */}
      <section aria-labelledby="hero-title" className="relative isolate pt-12 sm:pt-20 lg:pt-24">
        <HeroBackdrop />
        <p className="meta animate-rise inline-flex rounded-md bg-brand-700 px-2.5 py-1 text-white">A semester planner for students who work</p>
        <h1
          id="hero-title"
          className="mt-5 max-w-[15ch] font-display text-[46px] leading-[0.98] font-black tracking-[-0.045em] text-ink sm:text-[76px] lg:text-[92px]"
        >
          <SplitText stagger={55}>
            See overloaded weeks <Highlight delay={700}>14 days</Highlight> before they arrive
          </SplitText>
        </h1>
        <div className="mt-8 max-w-[36rem]">
          <p className="animate-rise text-lg leading-relaxed text-ink-soft sm:text-xl" style={{ animationDelay: '380ms' }}>
            Juggle reads your syllabi and shift rosters, warns you about weeks with more work than free time, and replans when
            something changes. Every change is explained, and you can undo it.
          </p>
          <div className="animate-rise mt-8" style={{ animationDelay: '480ms' }}>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-3">
              {signedIn ? (
                <>
                  <ButtonLink to="/start" className="h-12 px-6 text-base" icon={<Icon name="arrow-right" size={18} />}>
                    Build my plan
                  </ButtonLink>
                  {demoButton('hero')}
                </>
              ) : (
                <>
                  {demoButton('hero')}
                  <a
                    href="#sign-in"
                    onClick={goToSignIn}
                    className="inline-flex h-12 items-center rounded-control px-4 font-semibold text-ink underline decoration-line-strong decoration-2 underline-offset-[6px] transition-colors hover:decoration-ink"
                  >
                    Sign in
                  </a>
                </>
              )}
            </div>
            {signedIn ? (
              <p className="mt-3 flex flex-wrap items-center gap-x-1 text-sm text-ink-soft">
                <span>
                  Signed in{user?.email ? <> as <span className="break-all text-ink">{user.email}</span></> : null}.
                </span>
                <button
                  type="button"
                  onClick={() => void signOut()}
                  className="inline-flex min-h-11 items-center rounded-control px-1 font-semibold text-ink underline decoration-line-strong underline-offset-4 transition-colors hover:decoration-ink"
                >
                  Sign out
                </button>
              </p>
            ) : (
              <p className="mt-3 text-sm text-ink-muted">The demo is Priya&apos;s semester. No account needed, nothing saved.</p>
            )}
            {demoMessage('hero')}
          </div>
        </div>

        <div className="animate-rise mt-12 sm:mt-14" style={{ animationDelay: '560ms' }}>
          <RadarPreview />
        </div>
      </section>

      {/* ---------- The juggle: school, work, internships and deadlines, caught in one plan ---------- */}
      <div className="mt-16 sm:mt-24">
        <JuggleScene />
      </div>

      {/* ---------- How it works ---------- */}
      <div className="mt-20 sm:mt-28">
        <HowItWorks />
      </div>

      {/* ---------- Built for students who work (dark band) ---------- */}
      <section
        aria-labelledby="who-title"
        className="planner-rule-blue relative mt-24 -mx-4 overflow-hidden bg-brand-950 px-5 py-20 text-white sm:mx-0 sm:mt-32 sm:rounded-[28px] sm:px-10 sm:py-24 lg:px-16"
      >
        <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-16">
          <div>
            <p className="meta text-highlight">Who it&apos;s for</p>
            <h2 id="who-title" className="mt-3 font-display text-[38px] leading-[1.02] font-extrabold tracking-[-0.03em] sm:text-[56px]">
              <SplitText>Built for students who work</SplitText>
            </h2>
            <Reveal as="p" delay={100} className="mt-5 max-w-xl text-lg leading-relaxed text-white/70">
              Deadlines live in syllabus PDFs, shifts in a roster that changes every week, and applications in a spreadsheet.
              Nothing connects them, so crunch weeks show up too late. Juggle puts them in one plan.
            </Reveal>
            <Reveal as="ul" delay={180} className="mt-8 space-y-3">
              {PROMISES.map((p) => (
                <li key={p} className="flex items-start gap-3 text-white/90">
                  <Icon name="check" size={20} className="mt-0.5 shrink-0 text-highlight" />
                  <span>{p}</span>
                </li>
              ))}
            </Reveal>
          </div>
          <div>
            <ul className="divide-y divide-white/15 border-y border-white/15">
              {FACTS.map((f, i) => (
                <Reveal as="li" key={f.text} delay={i * 120} className="grid gap-2 py-6 sm:grid-cols-[minmax(0,auto)_minmax(0,1fr)] sm:items-center sm:gap-6 lg:grid-cols-1 xl:grid-cols-[14.5rem_minmax(0,1fr)]">
                  <p className="font-display text-[60px] leading-none font-black tracking-[-0.05em] whitespace-nowrap text-highlight sm:text-[68px]">
                    <CountUp value={f.value} format={f.format} />
                  </p>
                  <p className="text-white/75">{f.text}</p>
                </Reveal>
              ))}
            </ul>
            <p className="mt-4 text-sm text-white/50">Source: Canadian University Survey Consortium, 2024 graduating student survey.</p>
          </div>
        </div>
      </section>

      {/* ---------- Features ---------- */}
      <section aria-labelledby="features-title" className="mt-24 sm:mt-32">
        <div className="max-w-3xl">
          <p className="meta text-brand-700">Also in Juggle</p>
          <h2 id="features-title" className="mt-3 font-display text-[38px] leading-[1.02] font-extrabold tracking-[-0.03em] text-ink sm:text-[56px]">
            <SplitText>The rest of your term, in the same plan</SplitText>
          </h2>
          <Reveal as="p" delay={100} className="mt-5 max-w-2xl text-lg leading-relaxed text-ink-soft">
            Everything else that competes for your week lives next to your courses and shifts, so the radar counts it too.
          </Reveal>
        </div>
        <ul className="mt-12 grid gap-x-10 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f, i) => (
            <Reveal as="li" key={f.title} delay={(i % 3) * 90} className="border-t-[3px] border-brand-700 py-6">
              <div className="flex items-center gap-2.5">
                <span aria-hidden="true" className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-highlight text-ink">
                  <Icon name={f.icon} size={17} />
                </span>
                <h3 className="font-display text-xl font-bold tracking-[-0.02em] text-ink">{f.title}</h3>
              </div>
              <p className="mt-2.5 text-ink-soft">{f.text}</p>
            </Reveal>
          ))}
        </ul>
      </section>

      {/* ---------- Closing call to action (and sign-in) ---------- */}
      <section
        aria-labelledby="closing-title"
        className="on-brand relative mt-24 -mx-4 overflow-hidden bg-brand-700 px-5 py-16 text-white sm:mx-0 sm:mt-32 sm:rounded-[28px] sm:px-10 sm:py-20 lg:px-16"
      >
        <div className={`relative grid items-center gap-12 ${signedIn ? '' : 'lg:grid-cols-[minmax(0,1fr)_minmax(0,25rem)] lg:gap-16'}`}>
          <div className={signedIn ? 'mx-auto max-w-2xl text-center' : ''}>
            <LogoMark size={52} tone="onBrand" animated className={signedIn ? 'mx-auto' : ''} />
            <h2 id="closing-title" className="mt-6 font-display text-[40px] leading-[1] font-black tracking-[-0.04em] text-white sm:text-[64px]">
              <SplitText>{signedIn ? 'Ready when you are' : "Try it on Priya's semester"}</SplitText>
            </h2>
            <Reveal as="p" delay={120} className="mt-5 max-w-[34rem] text-lg leading-relaxed text-brand-100">
              {signedIn
                ? 'Setup takes about 10 minutes: your goals, courses, shifts and the time you want kept free.'
                : 'Priya is a third-year Finance student with about 15 hours of café shifts a week, aiming for a summer analyst internship. See her term the way Juggle sees it. No account needed.'}
            </Reveal>
            <div className={`mt-8 flex flex-wrap gap-3 ${signedIn ? 'justify-center' : ''}`}>
              {signedIn ? (
                <ButtonLink to="/start" variant="secondary" icon={<Icon name="arrow-right" size={18} />}>
                  Build my plan
                </ButtonLink>
              ) : null}
              {demoButton('closing', true)}
            </div>
            {demoMessage('closing')}
          </div>

          {signedIn ? null : (
            <Reveal delay={120} effect="pop" id="sign-in" tabIndex={-1} className="scroll-mt-24 text-ink focus:outline-none">
              <SignInPanel />
            </Reveal>
          )}
        </div>
      </section>
    </div>
  );
}
