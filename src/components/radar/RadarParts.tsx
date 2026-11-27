import { Banner } from '../ui';
import { splitLinks } from './radarUtils';

/** International-student work-cap warning from `workCapMessages()`, with the IRCC page as a real link. */
export function WorkCapBanner({ messages }: { messages: string[] }) {
  if (messages.length === 0) return null;
  const parts = messages.map(splitLinks);
  const urls = [...new Set(parts.flatMap((p) => p.urls))];
  return (
    <Banner tone="warning" title="Off-campus work over 24 h">
      <ul className="space-y-1">
        {parts.map((p, i) => (
          <li key={i}>{p.text}</li>
        ))}
      </ul>
      {urls.map((url) => (
        <p key={url} className="mt-1.5">
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center font-medium break-all text-brand-800 underline underline-offset-2"
          >
            {url.includes('canada.ca') ? 'IRCC: working off campus as a student' : url}
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </p>
      ))}
    </Banner>
  );
}
