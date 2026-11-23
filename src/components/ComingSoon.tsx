import { Card, PageHeader } from './ui';

/** Simple placeholder page for routes that aren't built yet. */
export function ComingSoon({ title }: { title: string }) {
  return (
    <div className="animate-rise">
      <PageHeader title={title} />
      <Card tone="quiet">
        <p className="text-ink-soft">Coming soon.</p>
      </Card>
    </div>
  );
}
