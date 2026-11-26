import { useEffect, useRef, useState } from 'react';
import { COURSE_CLASSES, COURSE_COLORS } from '../../lib/courseColor';
import { applyPack, recruitingPacks } from '../../lib/engine';
import { DEFAULT_TIMEZONE, formatDate, nowIso } from '../../lib/format';
import type { PlannerInput, RecruitingPack } from '../../types';
import { hostLabel, safeHttpUrl } from '../imports/links';
import { Banner, Button, Card, Icon, LoadingState } from '../ui';
import { isInPlan } from './packModel';

export interface PackPickerProps {
  input: PlannerInput;
  /** Called with the new input after the student adds a pack. */
  onApply(next: PlannerInput): void;
}

function load(): RecruitingPack[] | 'unavailable' {
  try {
    return recruitingPacks();
  } catch {
    return 'unavailable';
  }
}

/** Recruiting packs (FR-17): lists `recruitingPacks()` with source links; "Add" uses `applyPack`. */
export function PackPicker({ input, onApply }: PackPickerProps) {
  const [packs, setPacks] = useState<RecruitingPack[] | 'loading' | 'unavailable'>('loading');
  const [failed, setFailed] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const status = useRef<HTMLDivElement>(null);
  const tz = input.profile.timezone || DEFAULT_TIMEZONE;
  const now = Date.parse(nowIso());

  // Loaded after mount, not while rendering: in dev the first call can switch on the "Preview data" badge.
  useEffect(() => {
    const t = setTimeout(() => setPacks(load()), 0);
    return () => clearTimeout(t);
  }, []);

  if (packs === 'loading') return <LoadingState label="Loading recruiting packs…" rows={1} />;

  if (packs === 'unavailable') {
    return (
      <Banner
        tone="info"
        title="Recruiting packs aren't available right now"
        action={
          <Button size="sm" variant="secondary" onClick={() => setPacks(load())}>
            Load packs again
          </Button>
        }
      >
        You can add applications yourself in the meantime.
      </Banner>
    );
  }

  if (packs.length === 0) {
    return (
      <p className="rounded-card border border-dashed border-line-strong px-4 py-6 text-center text-sm text-ink-soft">
        No recruiting packs yet. You can add applications yourself.
      </p>
    );
  }

  function add(pack: RecruitingPack) {
    setFailed(null);
    try {
      const next = applyPack(input, pack.id);
      const count = next.applications.length - input.applications.length;
      onApply(next);
      setMessage(
        count > 0 ? `Added ${count} ${count === 1 ? 'application' : 'applications'} from "${pack.title}".` : `Everything in "${pack.title}" is already in your plan.`,
      );
      // The Add button may be gone now: keep keyboard focus here.
      setTimeout(() => status.current?.focus(), 0);
    } catch {
      setMessage(null);
      setFailed(pack.id);
    }
  }

  return (
    <div className="space-y-3">
      <div ref={status} tabIndex={-1} className="focus:outline-none" aria-live="polite">
        {message ? (
          <Banner tone="success" onDismiss={() => setMessage(null)}>
            {message}
          </Banner>
        ) : null}
      </div>
      <ul className="space-y-3">
        {packs.map((pack, n) => {
          const missing = pack.items.filter((i) => !isInPlan(input, i)).length;
          const someAdded = missing < pack.items.length;
          // A sticky-note colour per pack, in list order, for the header strip.
          const color = COURSE_CLASSES[COURSE_COLORS[n % COURSE_COLORS.length]];
          return (
            <Card as="li" key={pack.id} className="overflow-hidden p-3! sm:p-4!">
              <div className={`-mx-3 -mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-3 py-3 sm:-mx-4 sm:-mt-4 sm:px-4 ${color.fill}`}>
                <div className="flex min-w-0 items-center gap-3">
                  <span aria-hidden="true" className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-paper-raised shadow-card ${color.text}`}>
                    <Icon name="briefcase" size={20} />
                  </span>
                  <div className="min-w-0">
                    <h3 className="font-display font-semibold break-words text-ink">{pack.title}</h3>
                    <p className="nums text-sm text-ink-soft">
                      {pack.items.length} {pack.items.length === 1 ? 'deadline' : 'deadlines'}
                      {someAdded && missing > 0 ? ` · ${pack.items.length - missing} already in your plan` : ''}
                    </p>
                  </div>
                </div>
                {pack.items.length === 0 ? null : missing === 0 ? (
                  <p className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-ok">
                    <Icon name="check-circle" size={18} />
                    Added
                  </p>
                ) : (
                  <Button size="sm" variant="secondary" icon={<Icon name="plus" size={16} />} onClick={() => add(pack)} aria-label={`Add pack: ${pack.title}`}>
                    {someAdded ? `Add the other ${missing}` : 'Add pack'}
                  </Button>
                )}
              </div>
              {failed === pack.id ? (
                <p role="alert" className="mt-2 flex items-start gap-1.5 text-sm text-ink-soft">
                  <Icon name="alert" size={16} className="mt-0.5 shrink-0 text-tight" />
                  <span>This pack couldn&apos;t be added. Your applications haven&apos;t changed. Try again.</span>
                </p>
              ) : null}
              {pack.items.length === 0 ? (
                <p className="mt-3 text-sm text-ink-muted">Nothing in this pack yet.</p>
              ) : (
                <ul className="mt-1 divide-y divide-line">
                  {pack.items.map((item, i) => {
                    const href = safeHttpUrl(item.sourceUrl);
                    return (
                      <li key={`${item.company}|${item.role}|${i}`} className="flex flex-wrap items-center justify-between gap-x-4 py-2 text-sm">
                        <div className="min-w-0">
                          <p className="break-words text-ink">
                            <span className="font-medium">{item.company}</span>, {item.role}
                          </p>
                          <p className="text-ink-soft">
                            Due {formatDate(item.deadline, tz, { year: true })}
                            {Date.parse(item.deadline) < now ? ' · This date has passed' : ''}
                            {isInPlan(input, item) ? (
                              <span className="font-medium text-ok">
                                {' · '}
                                <Icon name="check" size={14} className="inline" /> In your plan
                              </span>
                            ) : null}
                          </p>
                        </div>
                        {href ? (
                          <a
                            href={href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-11 max-w-full items-center gap-1.5 font-medium text-brand-800 underline decoration-brand-200 underline-offset-4 transition-colors hover:decoration-brand-800"
                          >
                            <Icon name="link" size={16} className="shrink-0" />
                            <span className="min-w-0 break-all">
                              Source: {hostLabel(href)}
                              <span className="sr-only">
                                {' '}
                                for {item.company}, {item.role} (opens in a new tab)
                              </span>
                            </span>
                          </a>
                        ) : (
                          <span className="inline-flex min-h-11 items-center text-ink-muted">No source link</span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
          );
        })}
      </ul>
      <p className="text-sm text-ink-muted">Dates can change. Check the source before you rely on one.</p>
    </div>
  );
}
