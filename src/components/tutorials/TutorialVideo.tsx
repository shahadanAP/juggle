import type { Tutorial } from './tutorials';

/**
 * A short how-to video (made with Remotion, see video/README.md), with the same steps as text so
 * nobody has to watch to follow along.
 */
export function TutorialVideo({ tutorial, className = '' }: { tutorial: Tutorial; className?: string }) {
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
      <figcaption className="mt-3">
        <p className="text-sm font-semibold text-ink">{tutorial.title}</p>
        <ol className="mt-1.5 list-decimal space-y-1 pl-5 text-sm text-ink-soft">
          {tutorial.steps.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
      </figcaption>
    </figure>
  );
}
