import { Icon } from '../ui';
import type { Tutorial } from './tutorials';

/**
 * A short how-to video (made with Remotion, see video/README.md), with the same steps as text so
 * nobody has to watch to follow along.
 */
export function TutorialVideo({ tutorial, className = '', foldSteps = false }: { tutorial: Tutorial; className?: string; /** Steps as text behind a toggle, for a screen that already says what to do. */ foldSteps?: boolean }) {
  return (
    <figure className={className}>
      <video
        controls
        preload="none"
        playsInline
        poster={tutorial.poster}
        className="aspect-video w-full rounded-card border border-line bg-brand-950 shadow-card"
        aria-label={tutorial.title}
      >
        <source src={tutorial.src} type="video/mp4" />
      </video>
      {foldSteps ? (
        <figcaption className="mt-2">
          <details className="group text-sm">
            <summary className="inline-flex min-h-11 cursor-pointer items-center gap-1 font-medium text-brand-800 marker:content-none">
              <Icon name="chevron-right" size={16} className="transition-transform group-open:rotate-90" />
              The steps as text
            </summary>
            <ol className="mt-1 list-decimal space-y-1 pl-5 text-ink-soft">
              {tutorial.steps.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
          </details>
          <span className="sr-only">{tutorial.title}</span>
        </figcaption>
      ) : (
      <figcaption className="mt-3">
          <p className="text-sm font-semibold text-ink">{tutorial.title}</p>
          <ol className="mt-1.5 list-decimal space-y-1 pl-5 text-sm text-ink-soft">
            {tutorial.steps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
        </figcaption>
      )}
    </figure>
  );
}
