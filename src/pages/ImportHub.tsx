import { Link, useParams, useSearchParams } from 'react-router-dom';
import { D2lImport, PostingImport, RosterImport } from '../components/imports';
import { ButtonLink, EmptyState, ErrorState, Icon, LoadingState, PageHeader, type IconName } from '../components/ui';
import { useApp } from '../lib/appState';

const CHOICES: { to: string; title: string; text: string; icon: IconName }[] = [
  { to: '/import/roster', title: 'Roster photo', text: 'Crop to your row and confirm your shifts for a week.', icon: 'camera' },
  { to: '/import/posting', title: 'Job posting', text: 'Paste a posting or its link and plan time to apply.', icon: 'briefcase' },
  { to: '/import/d2l', title: 'D2L calendar', text: 'Bring due dates from D2L into your courses.', icon: 'calendar' },
];
const TITLE = 'Add to your plan';

/** `/import` (choices) and `/import/:kind` (roster, posting, d2l). The screens live in src/components/imports/. */
export function ImportHub() {
  const { kind } = useParams();
  const [params] = useSearchParams();
  const { ready, stateLoading, loadError, reloadState, state, mode, user } = useApp();
  if (!ready || stateLoading) return <LoadingState label="Loading your plan…" />;
  if (loadError) return <ErrorState title="Your plan didn't load" message={loadError} onRetry={() => void reloadState()} />;

  if (!state) {
    return (
      <div>
        <PageHeader title={TITLE} />
        <EmptyState
          title="No plan yet"
          description="Set up your semester, or try the demo, then add rosters, postings and due dates to it here."
          action={
            <>
              <ButtonLink to="/start">Build my plan</ButtonLink>
              <ButtonLink to="/" variant="secondary">
                Try the demo
              </ButtonLink>
            </>
          }
        />
      </div>
    );
  }

  // A different plan (demo or account) or week starts a fresh screen, so nothing carries over between them.
  const key = `${mode}:${user?.id ?? ''}`;
  const week = params.get('week');
  if (kind === 'roster') return <RosterImport key={`${key}:${week ?? ''}`} state={state} week={week} />;
  if (kind === 'posting') return <PostingImport key={key} state={state} />;
  if (kind === 'd2l') return <D2lImport key={key} state={state} />;

  if (kind) {
    return (
      <div>
        <PageHeader title={TITLE} />
        <EmptyState
          title="That import doesn't exist"
          description="Juggle can read roster photos, job postings and your D2L calendar."
          action={<ButtonLink to="/import">See what you can add</ButtonLink>}
        />
      </div>
    );
  }

  return (
    <div>
      <PageHeader title={TITLE} lead="Juggle reads it, you check it. Nothing changes until you confirm, and you can undo it." />
      <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-paper-raised shadow-card">
        {CHOICES.map((c) => (
          <li key={c.to}>
            <Link to={c.to} className="group pressable flex min-h-16 items-center gap-4 px-4 py-3 hover:bg-paper active:bg-paper-sunk">
              <Icon name={c.icon} className="shrink-0 text-ink-soft" />
              <span className="min-w-0 flex-1">
                <span className="block font-medium text-ink">{c.title}</span>
                <span className="mt-0.5 block text-sm text-ink-soft">{c.text}</span>
              </span>
              <Icon name="arrow-right" size={18} className="shrink-0 text-ink-muted transition-[transform,color] duration-150 ease-out group-hover:translate-x-0.5 group-hover:text-ink" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
