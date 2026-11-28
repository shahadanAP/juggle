import { NavLinks } from '../components/nav/NavLinks';
import { GROUP_ORDER } from '../lib/nav';
import { openSearch, shortcutLabel } from '../components/nav/CommandPalette';
import { Icon, PageHeader } from '../components/ui';

/** `/more`: every screen in Juggle, grouped the same way as the sidebar and the phone menu. */
export function More() {
  return (
    <div>
      <PageHeader
        kicker="Menu"
        title="Everything in Juggle"
        lead="Every screen, grouped by what it helps with. Looking for something specific? Search for it."
        actions={
          <button
            type="button"
            onClick={openSearch}
            className="inline-flex min-h-11 items-center gap-2 rounded-control border border-line-strong bg-paper-raised px-4 font-semibold text-ink shadow-card transition-colors hover:border-ink-muted"
          >
            <Icon name="search" size={18} />
            Search
            <span className="kbd ml-1" aria-hidden="true">
              {shortcutLabel()}
            </span>
          </button>
        }
      />
      <div className="max-w-2xl">
        <NavLinks variant="menu" groups={[...GROUP_ORDER, 'account']} indicatorId="more-indicator" />
      </div>
    </div>
  );
}
