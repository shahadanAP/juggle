import { Link } from 'react-router-dom';
import { Reveal } from '../components/motion';
import { Icon, PageHeader, type IconName } from '../components/ui';

type Tone = 'sky' | 'coral' | 'lilac' | 'teal' | 'rose' | 'brand' | 'highlight';

/** Each tile: a soft card in its colour, with a solid icon tile (written out so Tailwind finds them). */
const TONE: Record<Tone, { card: string; tile: string }> = {
  sky: { card: 'bg-course-sky', tile: 'bg-course-sky-fg text-white' },
  coral: { card: 'bg-course-coral', tile: 'bg-course-coral-fg text-white' },
  lilac: { card: 'bg-course-lilac', tile: 'bg-course-lilac-fg text-white' },
  teal: { card: 'bg-course-teal', tile: 'bg-course-teal-fg text-white' },
  rose: { card: 'bg-course-rose', tile: 'bg-course-rose-fg text-white' },
  brand: { card: 'bg-brand-50', tile: 'bg-brand-700 text-white' },
  highlight: { card: 'bg-highlight-soft', tile: 'bg-highlight text-ink' },
};

const GROUPS: { title: string; items: { to: string; label: string; text: string; icon: IconName; tone: Tone }[] }[] = [
  {
    title: 'Plan',
    items: [
      { to: '/import', label: 'Add to your plan', text: 'Read a roster photo, a job posting or your D2L calendar.', icon: 'camera', tone: 'sky' },
      { to: '/what-if', label: 'What if', text: 'Try a change and compare weeks. Nothing is saved.', icon: 'compare', tone: 'lilac' },
      { to: '/review', label: 'Weekly review', text: "Tick off the week so next week's estimates fit you better.", icon: 'check-circle', tone: 'teal' },
      { to: '/retro', label: 'Semester look-back', text: 'Planned and done hours, and how your goals went.', icon: 'star', tone: 'highlight' },
    ],
  },
  {
    title: 'Recruiting and work',
    items: [
      { to: '/interview', label: 'Mock interview', text: 'Practise answers and get feedback on a simple rubric.', icon: 'mic', tone: 'coral' },
      { to: '/message', label: 'Message your manager', text: 'Draft a shift-change message to copy and send yourself.', icon: 'message', tone: 'rose' },
    ],
  },
  {
    title: 'Juggle',
    items: [
      { to: '/settings', label: 'Settings', text: 'Account, emails, calendar links, sharing and your data.', icon: 'settings', tone: 'brand' },
      { to: '/pricing', label: 'Pricing', text: "What's free and what Pro adds.", icon: 'info', tone: 'sky' },
      { to: '/privacy', label: 'Privacy', text: 'What Juggle stores and why.', icon: 'lock', tone: 'teal' },
    ],
  },
];

/** `/more`: every screen that isn't in the main navigation. */
export function More() {
  return (
    <div className="space-y-8">
      <PageHeader title="More" icon="more" lead="Everything else Juggle can do, from what-ifs to a practice interview." />
      {GROUPS.map((g, n) => (
        <Reveal as="section" key={g.title} aria-labelledby={`more-group-${n}`} delay={Math.min(n, 2) * 60}>
          <h2 id={`more-group-${n}`} className="mb-3 font-display text-lg font-semibold text-ink">
            {g.title}
          </h2>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {g.items.map((i) => (
              <li key={i.to} className="min-w-0">
                <Link
                  to={i.to}
                  className={`lift flex h-full min-h-36 flex-col rounded-card p-4 ${TONE[i.tone].card}`}
                >
                  <span aria-hidden="true" className={`inline-flex h-12 w-12 items-center justify-center rounded-[14px] shadow-card ${TONE[i.tone].tile}`}>
                    <Icon name={i.icon} size={24} />
                  </span>
                  <span className="mt-4 flex items-center gap-1 font-display text-[17px] leading-snug font-semibold text-ink">
                    {i.label}
                    <Icon name="arrow-right" size={16} className="shrink-0 text-ink-soft" />
                  </span>
                  <span className="mt-1 block text-sm text-ink-soft">{i.text}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Reveal>
      ))}
    </div>
  );
}
