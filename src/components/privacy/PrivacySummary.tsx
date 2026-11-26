import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Reveal } from '../motion';
import { Icon, type IconName } from '../ui';

const LINK = 'font-medium text-brand-800 underline underline-offset-2';

const SECTIONS: { title: string; icon: IconName; tile: string; items: ReactNode[] }[] = [
  {
    title: 'What Juggle stores',
    icon: 'download',
    tile: 'bg-course-sky text-course-sky-fg',
    items: [
      'Your email address, for signing in.',
      'Your plan: goals, courses, deadlines, shifts, protected time, applications, check-ins, reviews and any marks you enter, with your planned blocks.',
      'Usage records: which features you used and simple counts (for example, how many blocks moved). Not the text of your plan.',
      'Records that make a feature work, only if you use it: private links and tokens, Google Calendar access, emails sent, plan type and Stripe test details, and career-centre membership.',
      'On this device: your sign-in, and small extras such as links you created and practice history.',
    ],
  },
  {
    title: 'Who can read it',
    icon: 'lock',
    tile: 'bg-course-teal text-course-teal-fg',
    items: [
      'Your plan is stored in Supabase with row-level security: each account can read and change only its own plan.',
      "Juggle's own server reads a plan when a feature needs it, such as your calendar feed, emails or a Google Calendar sync.",
      'Anyone you give a private link or token to can see what that link shows, until that link is turned off or replaced.',
      "Juggle doesn't sell your data and shows no ads.",
    ],
  },
  {
    title: 'What the AI sees',
    icon: 'message',
    tile: 'bg-course-lilac text-course-lilac-fg',
    items: [
      'Reading a syllabus, roster photo or job posting, explaining a change, drafting a message and scoring a practice answer send that content to Google Gemini through Juggle’s server.',
      'Nothing the AI reads is added to your plan until you confirm it. Juggle keeps the rows you confirm, not the file.',
      'Scheduling and workload maths run in plain code, without AI.',
      'During the class project, please use demo data with the AI features: the project uses a free Gemini key.',
    ],
  },
  {
    title: 'Other services',
    icon: 'link',
    tile: 'bg-course-coral text-course-coral-fg',
    items: [
      'Vercel hosts the app, Google Fonts serves its typefaces, Resend sends emails you turn on, Google Calendar is used only if you connect it, and Stripe runs in test mode only.',
      'The demo stays in your browser’s memory and is never saved to an account.',
    ],
  },
  {
    title: 'Career-centre groups and buddies',
    icon: 'users',
    tile: 'bg-course-rose text-course-rose-fg',
    items: [
      'Groups are opt-in. An advisor sees totals only, and only when 10 or more students have joined. Never a name, course, grade or plan.',
      'A buddy link shows the name you choose, the week and one percentage.',
    ],
  },
  {
    title: 'Your choices',
    icon: 'settings',
    tile: 'bg-brand-700 text-white',
    items: [
      <>
        Export your plan and this device&apos;s data any time in <Link to="/settings" className={LINK}>Settings</Link>. Private
        links and tokens are left out of the file.
      </>,
      'Delete removes your saved plan and what Juggle keeps for you on that device. It does not remove your sign-in, usage records, email history, subscription record, groups you created, or links and connections you left on. Turn off what you can in Settings first, and ask the team to clear the rest.',
    ],
  },
];

/** Shown until docs/privacy.md is in the repo. Written from the app's code and database schema. */
export function PrivacySummary() {
  return (
    <div className="max-w-3xl space-y-4">
      {SECTIONS.map((s) => (
        <Reveal as="section" key={s.title} className="rounded-card border border-line bg-paper-raised p-4 shadow-card sm:p-5">
          <h2 className="flex items-center gap-3 font-display text-lg font-semibold text-ink">
            <span aria-hidden="true" className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-control ${s.tile}`}>
              <Icon name={s.icon} size={20} />
            </span>
            {s.title}
          </h2>
          <ul className="mt-3 max-w-prose list-disc space-y-1.5 pl-5 text-ink-soft marker:text-ink-muted">
            {s.items.map((item, n) => (
              <li key={n}>{item}</li>
            ))}
          </ul>
        </Reveal>
      ))}
    </div>
  );
}
