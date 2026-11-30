import { motion } from 'motion/react';
import { Link, useLocation } from 'react-router-dom';
import { DESTINATIONS, GROUP_LABEL, GROUP_ORDER, isActivePath, type Destination, type NavGroup } from '../../lib/nav';
import { Icon } from '../ui';

/**
 * Every screen, grouped, as the sidebar shows it (compact rows) or as the phone menu and the More
 * page show it (taller rows with a one-line hint). The current screen is marked with a pen-blue
 * tick that slides from row to row.
 */
export function NavLinks({
  variant,
  onNavigate,
  groups = GROUP_ORDER,
  skipTabs = false,
  skipAccount = false,
  indicatorId = 'nav-indicator',
}: {
  variant: 'sidebar' | 'menu';
  onNavigate?: () => void;
  groups?: NavGroup[];
  /** Leave out destinations already shown in the phone tab bar. */
  skipTabs?: boolean;
  /** The phone menu has a separate account panel. */
  skipAccount?: boolean;
  /** One sliding indicator per list (layoutId must be unique per list on the page). */
  indicatorId?: string;
}) {
  const { pathname } = useLocation();
  return (
    <div className={variant === 'sidebar' ? 'space-y-3 xl:space-y-5' : 'space-y-8'}>
      {groups.map((g) => {
        const items = DESTINATIONS.filter((d) => d.group === g && !(skipTabs && d.tab) && !(skipAccount && d.group === 'account'));
        if (items.length === 0) return null;
        const headingId = `${indicatorId}-${g}`;
        // The sidebar's group names are labels, not page headings; the menu's are real headings.
        const Label = variant === 'sidebar' ? 'p' : 'h2';
        return (
          <section key={g} aria-labelledby={headingId}>
            <Label
              id={headingId}
              className={variant === 'sidebar' ? 'mb-1 px-3 text-xs font-semibold text-ink-muted max-xl:sr-only' : 'mb-2 font-display text-lg font-bold text-ink'}
            >
              {GROUP_LABEL[g]}
            </Label>
            <ul className={variant === 'sidebar' ? 'space-y-0.5' : 'overflow-hidden rounded-card border border-line bg-paper-raised'}>
              {items.map((d) => (
                <li key={d.to} className={variant === 'menu' ? 'border-b border-line last:border-b-0' : ''}>
                  <NavRow d={d} variant={variant} active={isActivePath(d.to, pathname)} onNavigate={onNavigate} indicatorId={indicatorId} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function NavRow({
  d,
  variant,
  active,
  onNavigate,
  indicatorId,
}: {
  d: Destination;
  variant: 'sidebar' | 'menu';
  active: boolean;
  onNavigate?: () => void;
  indicatorId: string;
}) {
  if (variant === 'menu') {
    return (
      <Link
        to={d.to}
        data-tour={d.to}
        onClick={onNavigate}
        aria-current={active ? 'page' : undefined}
        className="group flex min-h-16 items-center gap-3.5 px-4 py-3 transition-colors duration-150 hover:bg-paper active:bg-paper-sunk"
      >
        <Icon name={d.icon} size={20} className={`shrink-0 ${active ? 'text-brand-700' : 'text-ink-muted'}`} />
        <span className="min-w-0 flex-1">
          <span className={`block font-semibold ${active ? 'text-brand-800' : 'text-ink'}`}>{d.label}</span>
          <span className="block text-sm text-ink-muted">{d.hint}</span>
        </span>
        <Icon
          name="chevron-right"
          size={18}
          className="shrink-0 text-ink-muted transition-transform duration-200 ease-out group-hover:translate-x-0.5"
        />
      </Link>
    );
  }
  return (
    <Link
      to={d.to}
      data-tour={d.to}
      onClick={onNavigate}
      aria-current={active ? 'page' : undefined}
      title={d.label}
      className={`relative flex h-10 items-center gap-2.5 rounded-control px-3 text-[14.5px] transition-colors duration-150 max-xl:justify-center xl:h-9 ${
        active ? 'font-semibold text-ink' : 'text-ink-soft hover:bg-paper-sunk/70 hover:text-ink'
      }`}
    >
      {active ? (
        <motion.span
          layoutId={indicatorId}
          aria-hidden="true"
          className="absolute inset-0 rounded-control border border-line bg-paper-raised shadow-card"
          transition={{ type: 'spring', duration: 0.42, bounce: 0.16 }}
        >
          <span className="absolute top-2 bottom-2 -left-px w-[3px] rounded-full bg-brand-700" />
        </motion.span>
      ) : null}
      <Icon name={d.icon} size={18} className={`relative shrink-0 ${active ? 'text-brand-700' : 'text-ink-muted'}`} />
      {/* Below 1280 px the sidebar is an icon rail: the label stays for screen readers and the tooltip. */}
      <span className="relative truncate max-xl:sr-only">{d.label}</span>
    </Link>
  );
}
