import type { ReactNode, Ref } from 'react';

/**
 * Setup's one header, made like Home's banner: indigo, the yellow corner, the step's name in big
 * type, and (inside it) the progress. Everything below it is the question being asked.
 */
export function SetupHero({
  title,
  titleId,
  titleRef,
  line,
  children,
}: {
  title: string;
  titleId?: string;
  titleRef?: Ref<HTMLHeadingElement>;
  /** One short line under the title. */
  line?: ReactNode;
  /** The progress, or nothing. */
  children?: ReactNode;
}) {
  return (
    <header className="on-brand planner-rule-blue relative overflow-hidden rounded-[28px] bg-brand-700 px-6 py-6 text-white shadow-[0_24px_48px_-28px_var(--color-brand-700)] sm:px-8 sm:py-7">
      <span aria-hidden="true" className="pointer-events-none absolute -top-16 -right-12 size-28 rounded-full bg-highlight sm:-top-20 sm:-right-14 sm:size-36" />
      <h1 className="sr-only">Build your plan</h1>
      <div className="relative">
        <h2
          id={titleId}
          ref={titleRef}
          tabIndex={-1}
          className="pr-20 font-display text-[28px] leading-[1.1] font-extrabold tracking-tight text-balance focus:outline-none sm:pr-32 sm:text-[36px]"
        >
          {title}
        </h2>
        {line ? <p className="mt-1.5 max-w-[52ch] pr-16 text-[16px] leading-snug text-brand-100 sm:pr-28">{line}</p> : null}
        {children ? <div className="mt-5">{children}</div> : null}
      </div>
    </header>
  );
}
