import { useEffect, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { SignInPanel } from '../components/auth/SignInPanel';
import { LogoMark } from '../components/brand/Logo';
import { CountUp, Reveal, prefersReducedMotion } from '../components/motion';
import { LoadBar } from '../components/radar/LoadBar';
import { Banner, Button, ButtonLink, Icon, StatusBadge, type IconName } from '../components/ui';
import { useApp } from '../lib/appState';
import type { LoadStatus } from '../types';

/* ---------- Buttons on the pen-blue bands ---------- */

/** The UI kit's white secondary button, re-inked for a blue band. Focus ring turns highlighter yellow. */
const WHITE_ON_BLUE =
  'border-white! bg-white! text-brand-800! shadow-[0_10px_24px_-12px_rgb(8_20_60/0.7)]! hover:bg-brand-50! active:bg-brand-100! focus-visible:outline-highlight';
/** An outlined button for the second action on a blue band. */
const OUTLINE_ON_BLUE =
  'border! border-white/55! text-white! hover:border-white! hover:bg-white/10! active:bg-white/15! focus-visible:outline-highlight';
const OUTLINE_LINK =
  'inline-flex min-h-11 select-none items-center justify-center gap-2 rounded-control border border-white/55 px-5 text-[15px] font-semibold text-white ' +
  'transition-[background-color,border-color,transform] duration-150 ease-out hover:border-white hover:bg-white/10 active:scale-[0.97] focus-visible:outline-highlight';

/* ---------- Hero: the radar, drawn with the app's real pieces ---------- */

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

/** Priya's fall weeks as the radar shows them: hours needed against hours free. */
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

/** The hero's load sequence (ms): headline, subhead, buttons, then the radar rows fill in. */
const SEQ = { sub: 90, actions: 180, frame: 240, rows: 380, rowGap: 70, ink: 650 };

function rise(delay: number): CSSProperties {
  return { animationDelay: `${delay}ms` };
}

function EstTag() {
  return (
    <span className="inline-flex items-center rounded-md border border-dashed border-line-strong px-1.5 text-xs font-medium text-ink-muted">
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
        <p className="flex flex-wrap items-center gap-x-2 text-sm">
          <span className="nums font-semibold text-ink">Week {w.week}</span>
          <span className="nums text-ink-muted">{w.dates}</span>
          {w.current ? <span className="font-medium text-brand-800">This week</span> : null}
          {w.est ? <EstTag /> : null}
        </p>
        <StatusBadge status={w.status} size="sm" />
      </div>
      <div className="fill-on-reveal mt-3 mr-2">
        <LoadBar load={load} status={w.status} />
      </div>
      <p className="nums mt-2 flex flex-wrap items-baseline gap-x-2 text-sm text-ink-soft">
        <span className="font-semibold text-ink">{Math.round(load * 100)}%</span>
        <span>
          {w.needed} h needed / {w.free} h free
        </span>
      </p>
    </>
  );
}

/** Juggle's own Crunch Radar inside an app frame, floating on the blue band. */
function RadarPreview() {
  return (
    <figure aria-label="A sample Crunch Radar: week 8 is overloaded, two weeks ahead" className="relative">
      {/* A sticky note on the frame, the way you'd flag a week in a paper planner. */}
      <span className="absolute -top-4 right-4 z-10 rotate-3 rounded-md bg-highlight px-3 py-1.5 text-sm font-semibold text-ink shadow-card sm:-right-3">
        Spotted 2 weeks ahead
      </span>
      <div className="overflow-hidden rounded-panel border border-white/40 bg-paper-raised text-ink shadow-float">
        <div className="flex items-center justify-between gap-3 border-b border-line bg-paper px-4 py-3">
          <span className="flex items-center gap-2 text-sm font-semibold text-ink">
            <LogoMark size={20} />
            Crunch Radar
          </span>
          <span className="text-sm text-ink-muted">Priya · Fall 2026</span>
        </div>
        <ol className="divide-y divide-line">
          {SAMPLE_WEEKS.map((w, i) => (
            <Reveal
              as="li"
              key={w.week}
              delay={SEQ.rows + i * SEQ.rowGap}
              className={`px-4 py-4 sm:px-5 ${w.status === 'red' ? 'bg-over-bg/40' : ''} ${w.wide ? 'hidden sm:block' : ''}`}
            >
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
                <p className="mt-3 flex items-start gap-2 rounded-control bg-brand-50 px-3 py-2 text-sm text-ink">
                  <Icon name="refresh" size={16} className="mt-0.5 shrink-0 text-brand-700" />
                  <span>
                    <span className="font-semibold text-brand-800">Fix:</span> {w.fix}
                  </span>
                </p>
              ) : null}
            </Reveal>
          ))}
        </ol>
      </div>
    </figure>
  );
}

/** "14 days", drawn over with a highlighter a beat after the headline lands. */
function InkedDays() {
  const [inked, setInked] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setInked(true));
    return () => cancelAnimationFrame(id);
  }, []);
  return (
    <span
      className="rounded-[4px] px-[0.12em] text-ink [box-decoration-break:clone]"
      style={{
        backgroundImage: 'linear-gradient(var(--color-highlight), var(--color-highlight))',
        backgroundRepeat: 'no-repeat',
        backgroundPosition: '0 60%',
        backgroundSize: inked ? '100% 84%' : '0% 84%',
        transition: `background-size 520ms var(--ease-out) ${SEQ.ink}ms`,
      }}
    >
      14 days
    </span>
  );
}

/* ---------- How it works: three steps, each with a small piece of the product ---------- */

function Vignette({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-card border border-line bg-paper-raised p-3 text-sm shadow-card ${className}`}>{children}</div>;
}

/** Step 1: a syllabus being checked row by row, plus the usual shift. */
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
      <ul className="mt-2.5 space-y-1.5">
        {rows.map((r) => (
          <li key={r.item} className="nums flex items-center gap-2 rounded-md bg-paper px-2.5 py-2">
            <Icon name="check-circle" size={16} className="shrink-0 text-ok" />
            <span className="min-w-0 flex-1 truncate font-medium text-ink">{r.item}</span>
            <span className="text-ink-soft">{r.due}</span>
            <span className="w-9 text-right font-semibold text-ink">{r.weight}</span>
          </li>
        ))}
        <li className="nums flex items-center gap-2 rounded-md border-l-4 border-l-tight bg-tight-bg px-2.5 py-2">
          <Icon name="alert" size={16} className="shrink-0 text-tight" />
          <span className="font-semibold text-tight">Check</span>
          <span className="min-w-0 flex-1 truncate text-ink">Final exam, date TBA</span>
          <span className="w-9 text-right font-semibold text-ink">60%</span>
        </li>
      </ul>
      <p className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-line pt-2.5">
        <span className="rounded-md bg-course-lilac px-2 py-0.5 text-xs font-semibold text-course-lilac-fg">Café shift</span>
        <span className="nums text-ink">Thu 4 – 9 pm</span>
        <EstTag />
      </p>
    </Vignette>
  );
}

/** Step 2: the overloaded week, two weeks out. */
function CrunchVignette() {
  return (
    <Vignette className="bg-over-bg/30!">
      <WeekLine w={SAMPLE_WEEKS[2]} />
      <p className="mt-2 flex items-center gap-1.5 text-ink">
        <Icon name="bolt" size={16} className="shrink-0 text-ink-soft" />
        <span>
          <span className="sr-only">Same-day deadlines: </span>2 things due Thu Oct 29
        </span>
      </p>
    </Vignette>
  );
}

/** Step 3: one block moved by a replan, with its reason and Undo. */
function ReplanVignette() {
  return (
    <Vignette>
      <p className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1 rounded-md bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-800">
          <Icon name="refresh" size={13} />
          Your plan changed
        </span>
      </p>
      <div className="mt-2.5 rounded-md border-l-4 border-l-course-coral-fg bg-course-coral/60 px-3 py-2.5">
        <p className="font-semibold text-ink">FNCE 341 midterm prep</p>
        <p className="nums mt-1 flex flex-wrap items-center gap-x-2 text-ink">
          <span className="text-ink-muted line-through decoration-ink-muted/70">Thu 2 pm</span>
          <Icon name="arrow-right" size={15} className="text-ink-soft" />
          <span className="sr-only">moved to</span>
          <span className="rounded bg-paper-raised px-1.5 font-semibold text-brand-800 shadow-card">Sat 9 am</span>
        </p>
      </div>
      <p className="mt-2.5 text-ink-soft">You added an interview on Thursday, so your prep moved to Saturday morning.</p>
      <p className="mt-2.5 flex gap-2" aria-hidden="true">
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

/* ---------- Feature tiles ---------- */

const FEATURES: { icon: IconName; title: string; text: string; tile: string }[] = [
  {
    icon: 'check-circle',
    title: 'Daily check-in',
    text: 'Tell Juggle what got done today. Anything unfinished is replanned for you, without the guilt.',
    tile: 'bg-course-sky-fg text-white',
  },
  {
    icon: 'briefcase',
    title: 'Application pipeline',
    text: "Every internship application in one board, with follow-up drafts. Sent work stops taking time in your plan.",
    tile: 'bg-course-coral-fg text-white',
  },
  {
    icon: 'chart',
    title: 'Grade tracker',
    text: 'Add marks as you get them and see what the rest of a course needs for your target.',
    tile: 'bg-course-lilac-fg text-white',
  },
  {
    icon: 'mic',
    title: 'Mock interviews',
    text: 'Practise answers out loud or in writing and get feedback on a simple rubric.',
    tile: 'bg-course-teal-fg text-white',
  },
  {
    icon: 'calendar',
    title: 'Calendar sync',
    text: 'Subscribe to your plan from any calendar app, or sync it with Google Calendar.',
    tile: 'bg-course-rose-fg text-white',
  },
  {
    icon: 'lock',
    title: 'Private by default',
    text: 'Only what the plan needs is stored, and it is never sold. Export or delete everything from Settings.',
    tile: 'bg-brand-700 text-white',
  },
];

/* ---------- Built for students who work ---------- */

const FACTS: { value: number; format: (n: number) => string; text: string; note: string }[] = [
  {
    value: 63,
    format: (n) => `${Math.round(n)}%`,
    text: 'of 2024 Canadian graduating students worked during their studies',
    note: 'bg-course-sky text-course-sky-fg -rotate-1',
  },
  {
    value: 19.5,
    format: (n) => `${n.toFixed(1)} h`,
    text: 'a week, on average, for the students who worked',
    note: 'bg-course-coral text-course-coral-fg rotate-1',
  },
  {
    value: 41,
    format: (n) => `${Math.round(n)}%`,
    text: 'of working students said their job hurts their grades',
    note: 'bg-course-lilac text-course-lilac-fg -rotate-[0.6deg]',
  },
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
  if (typeof panel.scrollIntoView === 'function') panel.scrollIntoView({ block: 'start', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  if (field) field.focus({ preventScroll: true });
  else panel.focus({ preventScroll: true });
}

function SectionHeading({ id, kicker, title, lead }: { id: string; kicker: string; title: ReactNode; lead?: ReactNode }) {
  return (
    <Reveal className="max-w-2xl">
      <p className="mb-2 inline-flex items-center gap-2 text-sm font-semibold text-brand-700">
        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-highlight ring-2 ring-brand-700/15" />
        {kicker}
      </p>
      <h2 id={id} className="font-display text-[30px] leading-[1.08] font-bold tracking-[-0.02em] text-ink sm:text-[38px]">
        {title}
      </h2>
      {lead ? <p className="mt-3 text-lg leading-relaxed text-ink-soft">{lead}</p> : null}
    </Reveal>
  );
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

  function demoButton(from: 'hero' | 'closing') {
    return (
      <Button
        variant={signedIn ? 'ghost' : 'secondary'}
        className={signedIn ? OUTLINE_ON_BLUE : WHITE_ON_BLUE}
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

  const buildLink = (
    <ButtonLink to="/start" variant="secondary" className={WHITE_ON_BLUE} icon={<Icon name="arrow-right" size={18} />}>
      Build my plan
    </ButtonLink>
  );

  return (
    <div className="space-y-20 sm:space-y-28">
      {/* ---------- Hero ---------- */}
      <section
        aria-labelledby="hero-title"
        className="planner-grid relative -mx-4 -mt-6 overflow-hidden rounded-b-[32px] bg-brand-700 px-5 pt-10 pb-14 text-white sm:mx-0 sm:mt-0 sm:rounded-panel sm:px-10 sm:pt-14 lg:px-12 lg:pb-16"
      >
        <div className="grid items-center gap-12 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:gap-12">
          <div>
            <p className="animate-rise inline-flex items-center gap-2.5 rounded-full bg-white/10 py-1 pr-4 pl-1.5 text-sm font-semibold text-white ring-1 ring-white/20">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-brand-900/50">
                <LogoMark size={26} tone="onBrand" animated />
              </span>
              A semester planner for students who work
            </p>
            <h1
              id="hero-title"
              className="animate-rise mt-6 font-display text-[40px] leading-[1.02] font-extrabold tracking-[-0.03em] text-balance text-white sm:text-[56px] lg:text-[62px]"
              style={rise(40)}
            >
              See overloaded weeks <InkedDays /> before they arrive
            </h1>
            <p className="animate-rise mt-5 max-w-[34rem] text-lg leading-relaxed text-brand-100" style={rise(SEQ.sub)}>
              Juggle reads your syllabi and shift rosters, warns you about weeks with more work than free time, and replans when
              something changes. Every change is explained, and you can undo it.
            </p>

            <div className="animate-rise mt-8 flex flex-wrap items-center gap-3" style={rise(SEQ.actions)}>
              {signedIn ? (
                <>
                  {buildLink}
                  {demoButton('hero')}
                </>
              ) : (
                <>
                  {demoButton('hero')}
                  <a href="#sign-in" onClick={goToSignIn} className={OUTLINE_LINK}>
                    Sign in
                  </a>
                </>
              )}
            </div>
            {signedIn ? (
              <p className="animate-rise mt-3 flex flex-wrap items-center gap-x-1 text-sm text-brand-100" style={rise(SEQ.actions)}>
                <span>
                  Signed in{user?.email ? <> as <span className="break-all text-white">{user.email}</span></> : null}.
                </span>
                <button
                  type="button"
                  onClick={() => void signOut()}
                  className="inline-flex min-h-11 items-center rounded-control px-1 font-semibold text-white underline decoration-white/40 underline-offset-4 transition-colors hover:decoration-white focus-visible:outline-highlight"
                >
                  Sign out
                </button>
              </p>
            ) : (
              <p className="animate-rise mt-3 text-sm text-brand-100" style={rise(SEQ.actions)}>
                The demo is Priya&apos;s semester. No account needed, nothing saved.
              </p>
            )}
            {demoMessage('hero')}
          </div>

          <div className="animate-rise lg:translate-y-2" style={rise(SEQ.frame)}>
            <RadarPreview />
          </div>
        </div>
      </section>

      {/* ---------- How it works ---------- */}
      <section aria-labelledby="how-title">
        <SectionHeading
          id="how-title"
          kicker="How it works"
          title="Three steps, then Juggle keeps watch"
          lead="Set up once with what you already have. After that, the radar looks ahead for you every week."
        />
        <ol className="relative mt-10 grid gap-10 lg:grid-cols-3 lg:gap-8">
          {/* The dashed line that joins the steps on wide screens. */}
          <span aria-hidden="true" className="absolute top-6 right-[16%] left-[16%] hidden border-t-2 border-dashed border-brand-200 lg:block" />
          {STEPS.map((s, i) => (
            <Reveal as="li" key={s.title} delay={i * 110} className="relative flex flex-col">
              <span
                aria-hidden="true"
                className="nums relative mx-0 inline-flex h-12 w-12 items-center justify-center rounded-full bg-brand-700 font-display text-xl font-bold text-white shadow-[0_8px_18px_-8px_rgb(39_70_166/0.7)] ring-4 ring-paper lg:mx-auto"
              >
                {i + 1}
              </span>
              <h3 className="mt-4 font-display text-xl font-semibold text-ink lg:text-center">
                <span className="sr-only">Step {i + 1}: </span>
                {s.title}
              </h3>
              <p className="mt-2 text-ink-soft lg:text-center">{s.text}</p>
              <div className="mt-5 flex-1">{s.vignette}</div>
            </Reveal>
          ))}
        </ol>
      </section>

      {/* ---------- Features ---------- */}
      <section aria-labelledby="features-title">
        <SectionHeading
          id="features-title"
          kicker="Also in Juggle"
          title="The rest of your term, in the same plan"
          lead="Everything else that competes for your week lives next to your courses and shifts, so the radar counts it too."
        />
        <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f, i) => (
            <Reveal as="li" key={f.title} delay={i * 45} effect="pop">
              {/* The lift sits on an inner box so its transition doesn't replace the reveal's. */}
              <div className="lift flex h-full gap-4 rounded-card border border-line bg-paper-raised p-5 shadow-card sm:block">
                <span aria-hidden="true" className={`inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-control shadow-card ${f.tile}`}>
                  <Icon name={f.icon} size={24} />
                </span>
                <div className="min-w-0">
                  <h3 className="font-display text-lg font-semibold text-ink sm:mt-4">{f.title}</h3>
                  <p className="mt-1.5 text-ink-soft">{f.text}</p>
                </div>
              </div>
            </Reveal>
          ))}
        </ul>
      </section>

      {/* ---------- Built for students who work ---------- */}
      <section aria-labelledby="who-title" className="rounded-panel border border-line bg-paper-raised p-6 shadow-card sm:p-10">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-14">
          <div>
            <SectionHeading
              id="who-title"
              kicker="Who it's for"
              title="Built for students who work"
              lead="Deadlines live in syllabus PDFs, shifts in a roster that changes every week, and applications in a spreadsheet. Nothing connects them, so crunch weeks show up too late. Juggle puts them in one plan."
            />
            <Reveal as="ul" delay={80} className="mt-6 space-y-2.5">
              {PROMISES.map((p) => (
                <li key={p} className="flex items-start gap-2.5 text-ink">
                  <span aria-hidden="true" className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-ok-bg text-ok">
                    <Icon name="check" size={15} />
                  </span>
                  <span>{p}</span>
                </li>
              ))}
            </Reveal>
          </div>
          <div className="flex flex-col justify-center">
            <ul className="grid gap-4 sm:grid-cols-3 lg:grid-cols-1">
              {FACTS.map((f, i) => (
                <Reveal as="li" key={f.text} delay={i * 90} effect="pop">
                  <div className={`flex h-full flex-col gap-2 rounded-md p-5 shadow-card lg:flex-row lg:items-center lg:gap-5 ${f.note}`}>
                    <p className="font-display text-[40px] leading-none font-extrabold tracking-[-0.02em] whitespace-nowrap lg:w-[6.5rem] lg:shrink-0">
                      <CountUp value={f.value} format={f.format} />
                    </p>
                    <p className="text-sm leading-snug font-medium text-ink">{f.text}</p>
                  </div>
                </Reveal>
              ))}
            </ul>
            <p className="mt-4 text-sm text-ink-muted">Source: Canadian University Survey Consortium, 2024 graduating student survey.</p>
          </div>
        </div>
      </section>

      {/* ---------- Closing call to action (and sign-in) ---------- */}
      <section
        aria-labelledby="closing-title"
        className="planner-grid overflow-hidden rounded-panel bg-brand-700 px-5 py-12 text-white sm:px-10 sm:py-14 lg:px-12"
      >
        <div className={`grid items-center gap-10 ${signedIn ? '' : 'lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:gap-14'}`}>
          <Reveal className={signedIn ? 'mx-auto max-w-xl text-center' : ''}>
            <span className={`inline-flex h-16 w-16 items-center justify-center rounded-full bg-white/10 ring-1 ring-white/20 ${signedIn ? 'mx-auto' : ''}`}>
              <LogoMark size={42} tone="onBrand" animated />
            </span>
            <h2 id="closing-title" className="mt-5 font-display text-[32px] leading-[1.05] font-bold tracking-[-0.02em] text-white sm:text-[42px]">
              {signedIn ? 'Ready when you are' : "Try it on Priya's semester"}
            </h2>
            <p className="mt-3 max-w-[34rem] text-lg leading-relaxed text-brand-100">
              {signedIn
                ? 'Setup takes about 10 minutes: your goals, courses, shifts and the time you want kept free.'
                : "Priya is a third-year Finance student with about 15 hours of café shifts a week, aiming for a summer analyst internship. See her term the way Juggle sees it. No account needed."}
            </p>
            <div className={`mt-7 flex flex-wrap gap-3 ${signedIn ? 'justify-center' : ''}`}>
              {signedIn ? buildLink : null}
              {demoButton('closing')}
            </div>
            {demoMessage('closing')}
          </Reveal>

          {signedIn ? null : (
            <Reveal delay={90} id="sign-in" tabIndex={-1} className="scroll-mt-24 text-ink focus:outline-none">
              <SignInPanel />
            </Reveal>
          )}
        </div>
      </section>
    </div>
  );
}
