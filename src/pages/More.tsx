import { Link } from 'react-router-dom';
import { Icon, PageHeader, type IconName } from '../components/ui';

const GROUPS: { title: string; items: { to: string; label: string; text: string; icon: IconName }[] }[] = [
  {
    title: 'Plan',
    items: [
      { to: '/import', label: 'Add to your plan', text: 'Read a roster photo, a job posting or your D2L calendar.', icon: 'camera' },
      { to: '/what-if', label: 'What if', text: 'Try a change and compare weeks. Nothing is saved.', icon: 'compare' },
      { to: '/review', label: 'Weekly review', text: "Tick off the week so next week's estimates fit you better.", icon: 'check-circle' },
      { to: '/retro', label: 'Semester look-back', text: 'Planned and done hours, and how your goals went.', icon: 'star' },
    ],
  },
  {
    title: 'Recruiting and work',
    items: [
      { to: '/interview', label: 'Mock interview', text: 'Practise answers and get feedback on a simple rubric.', icon: 'mic' },
      { to: '/message', label: 'Message your manager', text: 'Draft a shift-change message to copy and send yourself.', icon: 'message' },
    ],
  },
  {
    title: 'Juggle',
    items: [
      { to: '/settings', label: 'Settings', text: 'Account, emails, calendar links, sharing and your data.', icon: 'settings' },
      { to: '/pricing', label: 'Pricing', text: "What's free and what Pro adds.", icon: 'info' },
      { to: '/privacy', label: 'Privacy', text: 'What Juggle stores and why.', icon: 'lock' },
    ],
  },
];

/** `/more`: every screen that isn't in the main navigation. */
export function More() {
  return (
    <div className="space-y-8">
      <PageHeader title="More" />
      {GROUPS.map((g, n) => (
        <section key={g.title} aria-labelledby={`more-group-${n}`}>
          <h2 id={`more-group-${n}`} className="mb-2 text-sm font-medium text-ink-soft">
            {g.title}
          </h2>
          <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-paper-raised shadow-card">
            {g.items.map((i) => (
              <li key={i.to}>
                <Link to={i.to} className="pressable flex min-h-16 items-center gap-4 px-4 py-3 hover:bg-paper-sunk active:bg-paper-sunk">
                  <Icon name={i.icon} size={20} className="shrink-0 text-ink-muted" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium text-ink">{i.label}</span>
                    <span className="block text-sm text-ink-soft">{i.text}</span>
                  </span>
                  <Icon name="arrow-right" size={18} className="shrink-0 text-ink-muted" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
