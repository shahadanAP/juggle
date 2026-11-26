import { Link, useParams, useSearchParams } from 'react-router-dom';
import { D2lImport, PostingImport, RosterImport } from '../components/imports';
import { Reveal } from '../components/motion';
import { ButtonLink, EmptyState, ErrorState, Icon, LoadingState, PageHeader, type IconName } from '../components/ui';
import { useApp } from '../lib/appState';

/** Each import is a big sticky-note tile: a soft wash, a solid icon tile in the same colour, and a Start cue. */
const CHOICES: { to: string; title: string; text: string; icon: IconName; tile: string; wash: string }[] = [
  {
    to: '/import/roster',
    title: 'Roster photo',
    text: 'Crop to your row and confirm your shifts for a week.',
    icon: 'camera',
    tile: 'bg-course-sky-fg text-white',
    wash: 'bg-course-sky',
  },
  {
    to: '/import/posting',
    title: 'Job posting',
    text: 'Paste a posting or its link and plan time to apply.',
    icon: 'briefcase',
    tile: 'bg-course-coral-fg text-white',
    wash: 'bg-course-coral',
  },
  {
    to: '/import/d2l',
    title: 'D2L calendar',
    text: 'Bring due dates from D2L into your courses.',
    icon: 'calendar',
    tile: 'bg-course-teal-fg text-white',
    wash: 'bg-course-teal',
  },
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
        <PageHeader title={TITLE} icon="plus" />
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
        <PageHeader title={TITLE} icon="plus" />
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
      <PageHeader title={TITLE} icon="plus" lead="Juggle reads it, you check it. Nothing changes until you confirm, and you can undo it." />
      <ul className="grid gap-4 sm:grid-cols-3">
        {CHOICES.map((c, i) => (
          <Reveal as="li" key={c.to} delay={i * 60} effect="pop">
            <Link to={c.to} className={`group pressable lift flex h-full flex-col rounded-card border border-line p-5 shadow-card ${c.wash}`}>
              <span aria-hidden="true" className={`inline-flex h-14 w-14 items-center justify-center rounded-card shadow-card ${c.tile}`}>
                <Icon name={c.icon} size={28} />
              </span>
              <span className="mt-5 block font-display text-xl font-semibold text-ink">{c.title}</span>
              <span className="mt-1 block flex-1 text-ink-soft">{c.text}</span>
              <span aria-hidden="true" className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-800">
                Start
                <Icon name="arrow-right" size={16} className="transition-transform duration-150 ease-out group-hover:translate-x-0.5" />
              </span>
            </Link>
          </Reveal>
        ))}
      </ul>
      <p className="mt-6 flex items-start gap-2 text-sm text-ink-soft">
        <Icon name="lock" size={16} className="mt-0.5 shrink-0 text-ink-muted" />
        <span>Roster photos are cropped to your own row before Juggle reads them.</span>
      </p>
    </div>
  );
}
