import type { ReactNode } from 'react';
import { Button, Card, Icon } from '../ui';
import type { OutlineJob, OutlineQueue } from './outlineQueue';

function JobStatus({ job, editingKey, waitingKeys }: { job: OutlineJob; editingKey: string | null; waitingKeys: string[] }) {
  const line = (icon: ReactNode, word: ReactNode, cls = 'text-ink-soft') => (
    <p className={`flex items-center gap-1.5 text-sm ${cls}`}>
      {icon}
      <span>{word}</span>
    </p>
  );
  switch (job.status) {
    case 'waiting':
      return line(<Icon name="more" size={16} className="shrink-0 text-ink-muted" />, 'Waiting', 'text-ink-muted');
    case 'reading':
      return line(<Icon name="refresh" size={16} className="shrink-0 text-brand-700 motion-safe:animate-spin" />, 'Reading…', 'font-medium text-brand-800');
    case 'stopped':
      return line(<Icon name="x" size={16} className="shrink-0 text-ink-muted" />, 'Not read (stopped)', 'text-ink-muted');
    case 'failed':
      return line(<Icon name="alert" size={16} className="shrink-0 text-over" />, <span className="font-semibold text-over">{job.failure?.title ?? "Couldn't read it"}</span>);
    case 'read': {
      if (job.outcome) return line(<Icon name="check-circle" size={16} className="shrink-0 text-ok" />, job.outcome);
      if (job.draftKey && job.draftKey === editingKey) {
        return line(<Icon name="arrow-right" size={16} className="shrink-0 text-brand-700" />, 'Read. Check it below', 'font-medium text-ink');
      }
      if (job.draftKey && waitingKeys.includes(job.draftKey)) {
        return line(<Icon name="check" size={16} className="shrink-0 text-ok" />, 'Read. Opens after the one you are checking');
      }
      return line(<Icon name="check" size={16} className="shrink-0 text-ok" />, 'Read');
    }
  }
}

/**
 * Several syllabi at once: the progress line ("Reading 2 of 4: ACCT 217.pdf"), a bar, and each
 * file's status in words. A file that can't be read shows its own reason and never stops the rest.
 */
export function OutlineList({
  queue,
  editingKey,
  waitingKeys,
}: {
  queue: OutlineQueue;
  /** Key of the course open in the confirm table. */
  editingKey: string | null;
  /** Keys of read courses waiting for the confirm table. */
  waitingKeys: string[];
}) {
  const { jobs } = queue;
  const finished = jobs.filter((j) => j.status !== 'waiting' && j.status !== 'reading').length;
  const unchecked = jobs.some((j) => j.status === 'read' && !j.outcome);
  const share = jobs.length ? finished / jobs.length : 0;

  return (
    <Card
      title={queue.busy ? 'Reading your syllabi' : 'Your syllabi'}
      headingLevel={3}
      actions={
        queue.busy ? (
          <Button size="sm" variant="ghost" onClick={queue.stop}>
            Stop reading
          </Button>
        ) : !unchecked ? (
          <Button size="sm" variant="ghost" onClick={queue.clear}>
            Hide list
          </Button>
        ) : undefined
      }
    >
      <p role="status" className="nums font-semibold break-words text-ink">
        {queue.progress}
      </p>
      <div aria-hidden="true" className="mt-2 h-1.5 overflow-hidden rounded-full bg-paper-sunk">
        <div className="h-full origin-left rounded-full bg-brand-700 transition-transform duration-300 ease-out" style={{ transform: `scaleX(${share})` }} />
      </div>
      <ol className="mt-4 divide-y divide-line">
        {jobs.map((job) => (
          <li key={job.id} className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium break-words text-ink">{job.name}</p>
              <JobStatus job={job} editingKey={editingKey} waitingKeys={waitingKeys} />
              {job.status === 'failed' && job.failure ? <p className="mt-0.5 text-sm text-ink-soft">{job.failure.message}</p> : null}
            </div>
            {job.canRetry && (job.status === 'failed' || job.status === 'stopped') ? (
              <Button size="sm" variant="secondary" onClick={() => queue.retry(job.id)} aria-label={`Try ${job.name} again`}>
                Try again
              </Button>
            ) : null}
          </li>
        ))}
      </ol>
    </Card>
  );
}
