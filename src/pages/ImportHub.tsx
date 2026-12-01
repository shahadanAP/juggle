import type { ReactNode } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { D2lImport, EmailImport, LessonsImport, OutlineImport, PostingImport, RosterImport } from '../components/imports';
import { Reveal } from '../components/motion';
import { ButtonLink, EmptyState, ErrorState, Icon, LoadingState, PageHeader, type IconName } from '../components/ui';
import { AiPlanNote } from '../components/plan/PaidOnly';
import { useApp } from '../lib/appState';

/** Each import is a card: what it reads, what you do, and a Start cue. */
const CHOICES: { to: string; title: string; text: string; icon: IconName; focal?: boolean }[] = [
  {
    to: '/import/syllabus',
    title: 'Course outline',
    text: 'Upload a syllabus PDF and confirm the deadlines Juggle finds.',
    icon: 'upload',
    focal: true,
  },
  {
    to: '/import/roster',
    title: 'Roster photo',
    text: 'Crop to your row and confirm your shifts for a week.',
    icon: 'camera',
  },
  {
    to: '/import/posting',
    title: 'Job posting',
    text: 'Paste a posting or its link and plan time to apply.',
    icon: 'briefcase',
  },
  {
    to: '/import/d2l',
    title: 'D2L calendar',
    text: 'Bring due dates from D2L into your courses.',
    icon: 'calendar',
  },
  {
    to: '/import/lessons',
    title: 'Lessons from D2L',
    text: 'Juggle reads your lecture PDFs, rates how hard each is, and plans the time to learn it.',
    icon: 'book',
  },
  {
    to: '/import/email',
    title: 'Email',
    text: 'Paste an email from your manager or a professor and Juggle picks out what changes.',
    icon: 'mail',
  },
];
const TITLE = 'Add to your plan';

/** The imports AI reads say so on a free account; adding by hand still works. */
function AiScreen({ children }: { children: ReactNode }) {
  return (
    <>
      <AiPlanNote className="mb-4" />
      {children}
    </>
  );
}

/** `/import` (choices) and `/import/:kind` (syllabus, roster, posting, d2l, email). The screens live in src/components/imports/. */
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
  if (kind === 'syllabus') return <AiScreen><OutlineImport key={key} state={state} /></AiScreen>;
  if (kind === 'roster') return <AiScreen><RosterImport key={`${key}:${week ?? ''}`} state={state} week={week} /></AiScreen>;
  if (kind === 'posting') return <AiScreen><PostingImport key={key} state={state} /></AiScreen>;
  if (kind === 'd2l') return <D2lImport key={key} state={state} />;
  if (kind === 'email') return <AiScreen><EmailImport key={key} state={state} /></AiScreen>;
  if (kind === 'lessons') return <AiScreen><LessonsImport key={key} state={state} /></AiScreen>;

  if (kind) {
    return (
      <div>
        <PageHeader title={TITLE} icon="plus" />
        <EmptyState
          title="That import doesn't exist"
          description="Juggle can read course outlines, roster photos, job postings, your D2L calendar and lessons, and emails you paste."
          action={<ButtonLink to="/import">See what you can add</ButtonLink>}
        />
      </div>
    );
  }

  return (
    <div>
      <PageHeader kicker={TITLE} title="What do you want to add?" lead="Juggle reads it, you check it. Nothing changes until you confirm, and you can undo it." />
      <ul className="grid gap-4 sm:grid-cols-2">
        {CHOICES.map((c, i) => (
          <Reveal as="li" key={c.to} delay={i * 60} effect="pop" className={c.focal ? 'sm:col-span-2' : undefined}>
            <Link to={c.to} className={`group pressable lift flex h-full flex-col rounded-card border p-4 shadow-card sm:p-6 ${c.focal ? 'border-brand-300 bg-brand-50' : 'border-line bg-paper-raised'}`}>
              <span className="flex items-center gap-3">
                <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-700">
                  <Icon name={c.icon} size={20} />
                </span>
                <span className="block font-display text-xl font-bold tracking-[-0.02em] text-ink sm:text-2xl">{c.title}</span>
              </span>
              <span className="mt-2 block flex-1 text-ink-soft">{c.text}</span>
              <span aria-hidden="true" className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-800">
                Start
                <Icon name="arrow-right" size={16} className="transition-transform duration-150 ease-out group-hover:translate-x-0.5" />
              </span>
            </Link>
          </Reveal>
        ))}
      </ul>
      <p className="mt-6 flex items-start gap-2 text-sm text-ink-soft">
        <Icon name="lock" size={16} className="mt-0.5 shrink-0 text-ink-muted" />
        <span>
          Roster photos are cropped to your own row before Juggle reads them. Juggle reads only the email you paste. Nothing else from your inbox.
        </span>
      </p>
    </div>
  );
}
