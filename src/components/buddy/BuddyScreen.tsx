import { useEffect, useState } from 'react';
import { getBuddyView, isApiError } from '../../lib/api';
import { Card, EmptyState, ErrorState, LoadingState, PageHeader } from '../ui';
import { readBuddyView, type BuddyShown } from './readBuddyView';

type Result = { kind: 'ok'; view: BuddyShown } | { kind: 'gone' } | { kind: 'error'; message: string };

/** Public buddy page (FR-19): a name, the week and one percentage. No account needed. */
export function BuddyScreen({ token }: { token: string }) {
  const [result, setResult] = useState<Result | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    getBuddyView(token, { signal: controller.signal })
      .then((body): Result => {
        const view = readBuddyView(body);
        return view ? { kind: 'ok', view } : { kind: 'error', message: "This page can't be shown right now. Try again in a minute." };
      })
      .catch((err: unknown): Result => {
        if (isApiError(err) && (err.code === 'not_found' || err.code === 'forbidden' || err.code === 'unauthorized' || err.status === 410)) {
          return { kind: 'gone' };
        }
        return { kind: 'error', message: isApiError(err) ? err.message : 'Something went wrong. Try again in a minute.' };
      })
      .then((next) => {
        if (!controller.signal.aborted) setResult(next);
      });
    return () => controller.abort();
  }, [token, attempt]);

  if (!result) return <LoadingState label="Loading weekly progress…" rows={1} />;
  if (result.kind === 'gone') {
    return (
      <EmptyState
        icon="link"
        title="This link isn't active"
        description="It may have been turned off or mistyped. Ask the person who shared it for a new one."
      />
    );
  }
  if (result.kind === 'error') {
    return (
      <ErrorState
        title="Weekly progress didn't load"
        message={result.message}
        onRetry={() => {
          setResult(null);
          setAttempt((n) => n + 1);
        }}
      />
    );
  }
  const { name, week, pct } = result.view;
  return (
    <div className="animate-rise">
      <PageHeader title={<span className="break-words">{name}</span>} kicker="Weekly progress" lead={`Week of ${week}`} />
      <Card>
        <p className="text-ink">
          <span className="nums font-display text-5xl font-semibold">{pct}%</span>{' '}
          <span className="text-ink-soft">of planned blocks done</span>
        </p>
        <div
          role="progressbar"
          aria-label="Planned blocks done"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          className="mt-4 h-3 overflow-hidden rounded-full bg-paper-sunk"
        >
          <div className="h-full rounded-full bg-brand-700" style={{ width: `${pct}%` }} />
        </div>
      </Card>
    </div>
  );
}
