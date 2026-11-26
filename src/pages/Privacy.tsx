import { Markdown } from '../components/privacy/Markdown';
import { splitTitle } from '../components/privacy/markdownText';
import { PrivacySummary } from '../components/privacy/PrivacySummary';
import { BrandHeader } from '../components/ui';

// Bryan's docs/privacy.md. The glob is empty until the file exists, so the build works without it.
const docs = import.meta.glob<string>('../../docs/privacy.md', { query: '?raw', import: 'default', eager: true });

/** `/privacy`: the team's privacy page, or a short summary until it's written. */
export function Privacy() {
  const source = (Object.values(docs)[0] ?? '').trim();
  if (!source) {
    return (
      <div>
        <BrandHeader
          kicker="Privacy"
          title="What Juggle keeps, and who sees it"
          lead="A plain summary of what Juggle stores, why it needs it, and how to take it back."
        />
        <PrivacySummary />
      </div>
    );
  }
  const { title, body } = splitTitle(source);
  return (
    <div>
      <BrandHeader kicker="Privacy" title={title ?? 'Privacy'} lead="What Juggle stores, why, and how to remove it." />
      <div className="rounded-panel border border-line bg-paper-raised p-6 shadow-card sm:p-10">
        <Markdown source={body} />
      </div>
    </div>
  );
}
