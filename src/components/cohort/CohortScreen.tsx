import { useEffect, useState } from 'react';
import { getCohortStats, isApiError } from '../../lib/api';
import { ButtonLink, Card, EmptyState, ErrorState, LoadingState, PageHeader, StatusBadge } from '../ui';
import { MIN_MEMBERS, readCohortStats, type CohortShown } from './readCohortStats';

type Result =
  | { kind: 'ok'; stats: CohortShown }
  | { kind: 'signin' }
  | { kind: 'forbidden' }
  | { kind: 'not_found' }
  | { kind: 'error'; message: string };

function failure(err: unknown): Result {
  if (isApiError(err)) {
    if (err.code === 'unauthorized') return { kind: 'signin' };
    if (err.code === 'forbidden') return { kind: 'forbidden' };
    if (err.code === 'not_found') return { kind: 'not_found' };
    return { kind: 'error', message: err.message };
  }
  return { kind: 'error', message: 'Something went wrong. Try again in a minute.' };
}

/** Career-centre dashboard (FR-16) for the advisor who created the group. Totals only. */
export function CohortScreen({ id }: { id: string }) {
  const [result, setResult] = useState<Result | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    getCohortStats(id, { signal: controller.signal })
      .then((body): Result => {
        const stats = readCohortStats(body);
        return stats ? { kind: 'ok', stats } : { kind: 'error', message: "The group's numbers can't be shown right now." };
      })
      .catch(failure)
      .then((next) => {
        if (!controller.signal.aborted) setResult(next);
      });
    return () => controller.abort();
  }, [id, attempt]);

  if (!result) return <LoadingState label="Loading group…" rows={3} />;
  const settings = (
    <ButtonLink to="/settings" variant="secondary">
      Go to Settings
    </ButtonLink>
  );
  switch (result.kind) {
    case 'signin':
      return (
        <EmptyState
          icon="lock"
          title="Please sign in again"
          description="Your session has ended, so this group can't be shown."
          action={<ButtonLink to="/">Sign in</ButtonLink>}
        />
      );
    case 'forbidden':
      return (
        <EmptyState
          icon="lock"
          title="This group isn't yours"
          description="Only the advisor who created a group can see its dashboard."
          action={settings}
        />
      );
    case 'not_found':
      return (
        <EmptyState
          icon="users"
          title="Group not found"
          description="The link may be wrong, or the group was removed."
          action={settings}
        />
      );
    case 'error':
      return (
        <ErrorState
          title="The group didn't load"
          message={result.message}
          onRetry={() => {
            setResult(null);
            setAttempt((n) => n + 1);
          }}
        />
      );
    case 'ok':
      return <Dashboard stats={result.stats} />;
  }
}

function Dashboard({ stats }: { stats: CohortShown }) {
  return (
    <div className="space-y-4">
      <PageHeader title="Career centre" icon="users" lead="Group totals for students who chose to join. No student is ever shown on their own." />
      {!stats.enough ? (
        <EmptyState
          icon="users"
          title={`Not enough students yet (need ${MIN_MEMBERS})`}
          description="Totals appear once enough students have joined with your code, so nobody can be singled out."
          action={
            <ButtonLink to="/settings" variant="secondary">
              Find my join code
            </ButtonLink>
          }
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <Card title="Students" className="border-t-4 border-t-course-sky-fg">
              <p className="nums font-display text-[44px] leading-none font-bold tracking-[-0.03em] text-ink">{stats.members}</p>
              <p className="mt-2 text-sm text-ink-soft">joined this group</p>
            </Card>
            <Card title="On track this week" className="border-t-4 border-t-course-teal-fg">
              <p className="nums font-display text-[44px] leading-none font-bold tracking-[-0.03em] text-ink">{stats.onTrackPct}%</p>
              <p className="mt-2 text-sm text-ink-soft">did at least 65% of last week&apos;s blocks and missed no deadline</p>
            </Card>
          </div>
          <Card title="Crunch weeks" description="Weeks that are overloaded across the group.">
            {stats.weeks.length > 0 ? (
              <ul className="divide-y divide-line">
                {stats.weeks.map((w) => (
                  <li key={w} className="flex min-h-11 flex-wrap items-center justify-between gap-2 py-2">
                    <span className="nums font-medium text-ink">{w}</span>
                    <StatusBadge status="red" size="sm" />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-ink-soft">No crunch weeks for this group right now.</p>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
