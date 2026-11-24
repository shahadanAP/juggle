import { Markdown } from '../components/privacy/Markdown';
import { splitTitle } from '../components/privacy/markdownText';
import { PrivacySummary } from '../components/privacy/PrivacySummary';
import { PageHeader } from '../components/ui';

// Bryan's docs/privacy.md. The glob is empty until the file exists, so the build works without it.
const docs = import.meta.glob<string>('../../docs/privacy.md', { query: '?raw', import: 'default', eager: true });

/** `/privacy`: the team's privacy page, or a short summary until it's written. */
export function Privacy() {
  const source = (Object.values(docs)[0] ?? '').trim();
  if (!source) {
    return (
      <div className="animate-rise">
        <PageHeader title="Privacy" lead="A short summary of what Juggle stores, why, and how to remove it." />
        <PrivacySummary />
      </div>
    );
  }
  const { title, body } = splitTitle(source);
  return (
    <div className="animate-rise">
      <PageHeader title={title ?? 'Privacy'} />
      <Markdown source={body} />
    </div>
  );
}
