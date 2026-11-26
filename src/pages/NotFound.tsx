import { LogoMark } from '../components/brand/Logo';
import { ButtonLink } from '../components/ui';

/** Any unknown route. Kind and short: the juggler lost one ball, nothing of yours is lost. */
export function NotFound() {
  return (
    <div className="flex flex-col items-center rounded-panel border border-line bg-paper-raised px-6 py-14 text-center shadow-card">
      <span className="mb-5 inline-flex h-24 w-24 items-center justify-center rounded-full bg-highlight-soft">
        <LogoMark size={56} animated />
      </span>
      <p className="text-sm font-semibold text-brand-700">Page not found</p>
      <h1 className="mt-1 font-display text-[32px] leading-[1.05] font-bold tracking-[-0.02em] text-ink sm:text-[40px]">
        This page dropped the ball
      </h1>
      <p className="mt-3 max-w-sm text-ink-soft">That link doesn&apos;t go anywhere in Juggle. Your plan is right where you left it.</p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <ButtonLink to="/">Back to the start</ButtonLink>
        <ButtonLink to="/more" variant="secondary">
          See everything in Juggle
        </ButtonLink>
      </div>
    </div>
  );
}
