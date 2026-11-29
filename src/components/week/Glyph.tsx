import type { ReactNode, SVGProps } from 'react';

/**
 * Juggle's own symbols for kinds of time, drawn for the timetable. Each one has an outline you can
 * tell apart at 12 px without its colour (a book is not a badge is not a stopwatch), so a glance
 * reads the day by shape as well as by colour. Same 24 grid and round caps as the UI icons, drawn a
 * little heavier because they sit small inside coloured boxes.
 */
export type GlyphName =
  // Kinds of planned time.
  | 'class'
  | 'study'
  | 'work'
  | 'apply'
  | 'exam'
  | 'event'
  | 'protected'
  // Daily life around the plan.
  | 'travel'
  | 'meal'
  | 'rest'
  | 'getting_ready'
  | 'wind_down'
  | 'chores'
  | 'free';

const PATHS: Record<GlyphName, ReactNode> = {
  // An open book: a lecture, a class you sit in.
  class: (
    <>
      <path d="M12 6.6C10 5 7 4.6 3.5 5.1v13.2c3.5-.5 6.5-.1 8.5 1.5 2-1.6 5-2 8.5-1.5V5.1C17 4.6 14 5 12 6.6z" />
      <path d="M12 6.6v13.2" />
    </>
  ),
  // A pencil drawing its line: your own focused work.
  study: (
    <>
      <path d="M14.6 4.4l5 5L9.4 19.6H4.4v-5z" />
      <path d="M12.4 6.6l5 5" />
      <path d="M14 20.2h6" />
    </>
  ),
  // A staff name badge on its clip: a shift at your job.
  work: (
    <>
      <rect x="4.5" y="6.5" width="15" height="14" rx="2.5" />
      <path d="M9.5 6.5V3.5h5v3" />
      <circle cx="12" cy="11.6" r="2.1" />
      <path d="M8.4 17.4c.8-1.5 2-2.2 3.6-2.2s2.8.7 3.6 2.2" />
    </>
  ),
  // A paper plane: an application on its way out.
  apply: (
    <>
      <path d="M21 3.2L3 10.4l7.2 3.2 3.2 7.2z" />
      <path d="M21 3.2L10.2 13.6" />
    </>
  ),
  // A stopwatch: a timed sitting you can't move.
  exam: (
    <>
      <circle cx="12" cy="13.6" r="7.2" />
      <path d="M12 13.6V9.8" />
      <path d="M9.6 2.8h4.8" />
      <path d="M12 2.8v3.6" />
      <path d="M18.4 6.6l1.6-1.6" />
    </>
  ),
  // A map pin: something happening somewhere, like an interview.
  event: (
    <>
      <path d="M12 21.2s-6.6-5.6-6.6-11.1a6.6 6.6 0 0113.2 0c0 5.5-6.6 11.1-6.6 11.1z" />
      <circle cx="12" cy="10.1" r="2.3" />
    </>
  ),
  // A shield around a heart: time you've kept for yourself.
  protected: (
    <>
      <path d="M12 3l7.2 2.8v5.5c0 4.7-3.1 8.3-7.2 9.9-4.1-1.6-7.2-5.2-7.2-9.9V5.8z" />
      <path d="M12 15.6l-2.5-2.4a1.7 1.7 0 012.5-2.3 1.7 1.7 0 012.5 2.3z" />
    </>
  ),
  // A bus, front on.
  travel: (
    <>
      <rect x="5" y="3.5" width="14" height="14" rx="3" />
      <path d="M5 11h14" />
      <path d="M8 17.5v3M16 17.5v3" />
      <path d="M8.5 14.4h.01M15.5 14.4h.01" />
    </>
  ),
  // A fork and a knife.
  meal: (
    <>
      <path d="M7.5 3v5.5a2 2 0 004 0V3" />
      <path d="M9.5 10.5V21" />
      <path d="M17.5 21V3c-1.9 1.6-2.9 4.3-2.9 7.6h2.9" />
    </>
  ),
  // A cup with steam: a pause.
  rest: (
    <>
      <path d="M4.5 10h11v3.8a5 5 0 01-5 5h-1a5 5 0 01-5-5z" />
      <path d="M15.5 11h1.4a2.4 2.4 0 010 4.8h-1.6" />
      <path d="M8.5 3.5c-.9 1 .9 2.1 0 3.1M12 3.5c-.9 1 .9 2.1 0 3.1" />
    </>
  ),
  // A shirt: getting dressed and out the door.
  getting_ready: <path d="M8.5 3.8L12 5.6l3.5-1.8 4.5 3.1-2.4 3.7-1.6-1v10.6H8V9.6l-1.6 1L4 6.9z" />,
  // A crescent moon.
  wind_down: <path d="M19.5 14.6A7.8 7.8 0 019.4 4.5a7.8 7.8 0 1010.1 10.1z" />,
  // A broom.
  chores: (
    <>
      <path d="M15.5 3l-3 7.5" />
      <path d="M8.2 10.5h8.6l1.7 10H6.5z" />
      <path d="M10.2 14.5l-.6 6M14.2 14.5l.4 6" />
    </>
  ),
  // The sun: time that's yours.
  free: (
    <>
      <circle cx="12" cy="12" r="3.6" />
      <path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M18.5 5.5l-1.7 1.7M7.2 16.8l-1.7 1.7" />
    </>
  ),
};

export function Glyph({ name, size = 14, title, ...rest }: { name: GlyphName; size?: number; title?: string } & Omit<SVGProps<SVGSVGElement>, 'name'>) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      // Small sizes get a heavier line, so the shape survives at 11–12 px.
      strokeWidth={size <= 12 ? 2.4 : 2.1}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={title ? undefined : true}
      role={title ? 'img' : undefined}
      focusable="false"
      {...rest}
    >
      {title ? <title>{title}</title> : null}
      {PATHS[name]}
    </svg>
  );
}
