import { motion } from 'motion/react';
import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { DESTINATIONS, GROUP_LABEL, GROUP_ORDER, MORE_GROUPS, isActivePath, type Destination, type NavGroup } from '../../lib/nav';
import { Icon } from '../ui';

const MORE_KEY = 'juggle:nav-more';

/**
 * The sidebar: the five main places, then "More" folded shut until it's wanted (it opens by itself
 * on one of its own screens). The phone menu and the More page list the groups in full, with a
 * one-line hint per row. The current screen is marked with a pen-blue tick that slides between rows.
 */
export function NavLinks({
  variant,
  onNavigate,
  groups = GROUP_ORDER,
  skipTabs = false,
  indicatorId = 'nav-indicator',
}: {
  variant: 'sidebar' | 'menu';
  onNavigate?: () => void;
  groups?: NavGroup[];
  /** Leave out what the phone's tab bar already shows. */
  skipTabs?: boolean;
  /** One sliding indicator per list (layoutId must be unique per list on the page). */
  indicatorId?: string;
}) {
  const { pathname } = useLocation();
  if (variant === 'sidebar') return <SidebarLinks pathname={pathname} indicatorId={indicatorId} />;
  return (
    <div className="space-y-7">
      {groups.map((g) => {
        const items = DESTINATIONS.filter((d) => d.group === g && !(skipTabs && d.tab));
        if (items.length === 0) return null;
        const headingId = `${indicatorId}-${g}`;
        return (
          <section key={g} aria-labelledby={headingId}>
            <h2 id={headingId} className="mb-2 text-sm font-semibold text-ink-muted">
              {GROUP_LABEL[g]}
            </h2>
            <ul className="overflow-hidden rounded-card border border-line bg-paper-raised">
              {items.map((d) => (
                <li key={d.to} className="border-b border-line last:border-b-0">
                  <NavRow d={d} variant="menu" active={isActivePath(d.to, pathname)} onNavigate={onNavigate} indicatorId={indicatorId} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function SidebarLinks({ pathname, indicatorId }: { pathname: string; indicatorId: string }) {
  const main = DESTINATIONS.filter((d) => d.group === 'main');
  const more = DESTINATIONS.filter((d) => MORE_GROUPS.includes(d.group));
  const inMore = more.some((d) => isActivePath(d.to, pathname));
  const [open, setOpen] = useState<boolean>(() => {
    try {
      return inMore || localStorage.getItem(MORE_KEY) === 'open';
    } catch {
      return inMore;
    }
  });
  // Arriving on one of its screens (from search or a link) opens it, so the current row shows.
  const [wasIn, setWasIn] = useState(inMore);
  if (inMore !== wasIn) {
    setWasIn(inMore);
    if (inMore) setOpen(true);
  }
  const toggle = () => {
    const next = !open;
    setOpen(next);
    try {
      localStorage.setItem(MORE_KEY, next ? 'open' : 'shut');
    } catch {
      // Private mode: the choice lasts for this visit only.
    }
  };
  const row = (d: Destination) => (
    <li key={d.to}>
      <NavRow d={d} variant="sidebar" active={isActivePath(d.to, pathname)} indicatorId={indicatorId} />
    </li>
  );
  return (
    <div className="space-y-4">
      <ul aria-label="Main" className="space-y-0.5">
        {main.map(row)}
      </ul>
      <div className="border-t border-line pt-3">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={`${indicatorId}-more`}
          title="More"
          onClick={toggle}
          className="flex h-9 w-full items-center gap-2.5 rounded-control px-3 text-[14.5px] text-ink-soft transition-colors duration-150 hover:bg-paper-sunk/70 hover:text-ink max-xl:justify-center"
        >
          <Icon name="more" size={18} className="shrink-0 text-ink-muted" />
          <span className="flex-1 text-left max-xl:sr-only">More</span>
          <Icon name="chevron-down" size={16} className={`shrink-0 text-ink-muted transition-transform duration-200 max-xl:hidden ${open ? 'rotate-180' : ''}`} />
        </button>
        {open ? (
          <div id={`${indicatorId}-more`} className="mt-1 space-y-3">
            {MORE_GROUPS.map((g) => (
              <section key={g} aria-label={GROUP_LABEL[g]}>
                <p aria-hidden="true" className="mb-0.5 px-3 pt-1 text-xs font-semibold text-ink-muted max-xl:hidden">
                  {GROUP_LABEL[g]}
                </p>
                <ul className="space-y-0.5">{more.filter((d) => d.group === g).map(row)}</ul>
              </section>
            ))}
          </div>
        ) : null}
      </div>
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
