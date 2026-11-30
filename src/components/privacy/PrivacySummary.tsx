import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Reveal } from '../motion';
import { ButtonLink, Icon, OnThisPage, type IconName } from '../ui';

const LINK = 'font-medium text-brand-800 underline decoration-brand-300 underline-offset-2 hover:decoration-brand-700';

/** The four promises people look for first. Each one is spelled out in a section below. */
const GLANCE: { icon: IconName; title: string; text: string }[] = [
  { icon: 'lock', title: 'Only you can read your plan', text: 'Each account can read and change only its own plan.' },
  { icon: 'heart', title: 'Never sold, no ads', text: "Juggle doesn't sell your data and shows no ads." },
  { icon: 'check-circle', title: 'You confirm what AI reads', text: 'Nothing the AI reads joins your plan until you say so.' },
  { icon: 'download', title: 'Export or delete any time', text: 'Both are one tap in Settings.' },
];

const SECTIONS: { id: string; title: string; items: ReactNode[] }[] = [
  {
    id: 'stores',
    title: 'What Juggle stores',
    items: [
      'Your email address, for signing in.',
      'Your plan: goals, courses, deadlines, shifts, protected time, applications, check-ins, reviews and any marks you enter, with your planned blocks.',
      'Usage records: which features you used and simple counts (for example, how many blocks moved). Not the text of your plan.',
      'Records that make a feature work, only if you use it: private links and tokens, Google Calendar access, emails sent, plan type and Stripe test details, and career-centre membership.',
      'From D2L, only if you add the extension: it reads your courses, due dates, hand-ins and lecture PDFs, and your marks only if you turn that on. Marks stay in your browser until you save them in Juggle, and your D2L sign-in never leaves it.',
      'On this device: your sign-in, and small extras such as links you created and practice history.',
    ],
  },
  {
    id: 'who',
    title: 'Who can read it',
    items: [
      'Your plan is stored in Supabase with row-level security: each account can read and change only its own plan.',
      "Juggle's own server reads a plan when a feature needs it, such as your calendar feed, emails or a Google Calendar sync.",
      'Anyone you give a private link or token to can see what that link shows, until that link is turned off or replaced.',
      "Juggle doesn't sell your data and shows no ads.",
    ],
  },
  {
    id: 'ai',
    title: 'What the AI sees',
    items: [
      'Reading a syllabus, roster photo or job posting, explaining a change, drafting a message and scoring a practice answer send that content to Google Gemini through Juggle’s server.',
      'Nothing the AI reads is added to your plan until you confirm it. Juggle keeps the rows you confirm, not the file. What the AI read from a course outline or lecture file is kept for 120 days with nothing that links it to you, so a classmate with the same file gets it at once.',
      'Scheduling and workload maths run in plain code, without AI.',
      'During the class project, please use demo data with the AI features: the project uses a free Gemini key.',
    ],
  },
  {
    id: 'services',
    title: 'Other services',
    items: [
      'Vercel hosts the app, Google Fonts serves its typefaces, Resend sends emails you turn on, Google Calendar is used only if you connect it, and Stripe runs in test mode only.',
      'The demo stays in your browser’s memory and is never saved to an account.',
    ],
  },
  {
    id: 'groups',
    title: 'Career-centre groups and buddies',
    items: [
      'Groups are opt-in. An advisor sees totals only, and only when 10 or more students have joined. Never a name, course, grade or plan.',
      'A buddy link shows the name you choose, the week and one percentage.',
    ],
  },
  {
    id: 'choices',
    title: 'Your choices',
    items: [
      <>
        Export your plan and this device&apos;s data any time in{' '}
        <Link to="/settings" className={LINK}>
          Settings
        </Link>
        . Private links and tokens are left out of the file.
      </>,
      'Delete removes your saved plan and what Juggle keeps for you on that device. It does not remove your sign-in, usage records, email history, subscription record, groups you created, or links and connections you left on. Turn off what you can in Settings first, and ask the team to clear the rest.',
    ],
  },
];

const NAV = SECTIONS.map((s) => ({ id: s.id, label: s.title }));

/** Shown until docs/privacy.md is in the repo. Written from the app's code and database schema. */
export function PrivacySummary() {
  return (
    <div>
      {/* At a glance */}
      <section aria-labelledby="glance-title">
        <h2 id="glance-title" className="sr-only">
          At a glance
        </h2>
        <ul className="grid gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-4">
          {GLANCE.map((g, i) => (
            <Reveal as="li" key={g.title} delay={i * 80} className="border-t-[3px] border-brand-700 pt-4 pb-4">
              <span aria-hidden="true" className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-highlight text-ink">
                <Icon name={g.icon} size={18} />
              </span>
              <p className="mt-3 font-display text-lg leading-tight font-extrabold tracking-[-0.02em] text-ink">{g.title}</p>
              <p className="mt-1.5 text-sm text-ink-soft">{g.text}</p>
            </Reveal>
          ))}
        </ul>
      </section>

      <div className="mt-14 grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-14">
        <OnThisPage sections={NAV} />

        <div className="min-w-0 space-y-4">
          {SECTIONS.map((s, i) => (
            <Reveal as="section" key={s.id} aria-labelledby={`${s.id}-title`} className="scroll-mt-24 rounded-panel border border-line bg-paper-raised p-6 shadow-card sm:p-8" id={s.id}>
              <p className="meta text-brand-700">{String(i + 1).padStart(2, '0')}</p>
              <h2 id={`${s.id}-title`} className="mt-2 font-display text-2xl font-extrabold tracking-[-0.025em] text-ink sm:text-[28px]">
                {s.title}
              </h2>
              <ul className="mt-5 space-y-3.5">
                {s.items.map((item, n) => (
                  <li key={n} className="flex gap-3 leading-relaxed text-ink-soft">
                    <span aria-hidden="true" className="mt-[0.6em] h-1.5 w-1.5 shrink-0 rounded-full bg-brand-700" />
                    <span className="min-w-0">{item}</span>
                  </li>
                ))}
              </ul>
            </Reveal>
          ))}

          <Reveal className="on-brand planner-rule-blue flex flex-col gap-5 rounded-panel bg-brand-700 p-6 text-white sm:flex-row sm:items-center sm:justify-between sm:p-8">
            <div>
              <p className="font-display text-2xl font-extrabold tracking-[-0.025em]">Your data, your call</p>
              <p className="mt-1.5 text-brand-100">Download everything Juggle keeps, or delete your plan, from Settings.</p>
            </div>
            <ButtonLink to="/settings" variant="secondary" className="shrink-0 border-0! bg-highlight! text-ink! hover:bg-highlight-soft!" icon={<Icon name="settings" size={18} />}>
              Open Settings
            </ButtonLink>
          </Reveal>
        </div>
      </div>
    </div>
  );
}
