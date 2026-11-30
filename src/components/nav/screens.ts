import { DESTINATIONS, TAB_DESTINATIONS } from '../../lib/nav';
import { preloadable, whenIdle, type Preloadable } from './preloadable';
import type { ScreenSegment } from './screenFiles';

type Screen = Preloadable<object>;

/**
 * Every screen except Home and Settings, each loaded on demand so the first screen stays fast on a phone. The
 * main ones are fetched as soon as the browser is idle, and any screen as soon as a link to it is
 * pointed at, focused or touched, so moving between screens feels instant.
 */
export const SCREENS = {
  start: preloadable(() => import('../../pages/Start').then((m) => m.Start)),
  today: preloadable(() => import('../../pages/Today').then((m) => m.Today)),
  week: preloadable(() => import('../../pages/Week').then((m) => m.Week)),
  radar: preloadable(() => import('../../pages/Radar').then((m) => m.Radar)),
  exams: preloadable(() => import('../../pages/Exams').then((m) => m.Exams)),
  progress: preloadable(() => import('../../pages/Progress').then((m) => m.Progress)),
  study: preloadable(() => import('../../pages/Study').then((m) => m.Study)),
  lessons: preloadable(() => import('../../pages/Lessons').then((m) => m.Lessons)),
  connect: preloadable(() => import('../../pages/Connect').then((m) => m.Connect)),
  import: preloadable(() => import('../../pages/ImportHub').then((m) => m.ImportHub)),
  'what-if': preloadable(() => import('../../pages/WhatIf').then((m) => m.WhatIf)),
  review: preloadable(() => import('../../pages/Review').then((m) => m.Review)),
  retro: preloadable(() => import('../../pages/Retro').then((m) => m.Retro)),
  pipeline: preloadable(() => import('../../pages/Pipeline').then((m) => m.Pipeline)),
  meet: preloadable(() => import('../../pages/Meet').then((m) => m.Meet)),
  rescue: preloadable(() => import('../../pages/Rescue').then((m) => m.Rescue)),
  deadlines: preloadable(() => import('../../pages/Deadlines').then((m) => m.Deadlines)),
  courses: preloadable(() => import('../../pages/Courses').then((m) => m.Courses)),
  pricing: preloadable(() => import('../../pages/Pricing').then((m) => m.Pricing)),
  cohort: preloadable(() => import('../../pages/Cohort').then((m) => m.Cohort)),
  buddy: preloadable(() => import('../../pages/Buddy').then((m) => m.Buddy)),
  more: preloadable(() => import('../../pages/More').then((m) => m.More)),
  privacy: preloadable(() => import('../../pages/Privacy').then((m) => m.Privacy)),
} satisfies Record<ScreenSegment, Screen>;

const segmentOf = (path: string) => path.split(/[?#]/)[0].split('/')[1] ?? '';

function screenFor(pathname: string): Screen | null {
  const segment = segmentOf(pathname);
  return Object.hasOwn(SCREENS, segment) ? SCREENS[segment as ScreenSegment] : null;
}

/** Fetches the code for the screen at `pathname` (nothing for Home or an unknown path). Never rejects. */
export function preloadScreen(pathname: string): Promise<void> {
  return screenFor(pathname)?.preload().catch(() => {}) ?? Promise.resolve();
}

/**
 * First the screens that used to ship with the app's own code (setup, Today, the calendar) and the
 * phone's tab bar, then the rest of the menu. The service worker has usually downloaded them all
 * already, so this only readies them.
 */
const PREFETCH_ORDER = [...new Set(['/today', '/week', '/start', ...TAB_DESTINATIONS.map((d) => d.to), ...DESTINATIONS.map((d) => d.to)])];

/**
 * After the first screen has drawn: fetch the screens one at a time while the browser is idle, and
 * any screen the moment a link to it is hovered, focused or touched.
 */
export function prefetchScreens(): void {
  const queue = [...PREFETCH_ORDER];
  const next = () => {
    const path = queue.shift();
    if (path === undefined) return;
    void preloadScreen(path).then(() => whenIdle(next));
  };
  whenIdle(next);

  const onIntent = (e: Event) => {
    const link = (e.target as Element | null)?.closest?.('a[href]');
    if (!(link instanceof HTMLAnchorElement) || link.origin !== location.origin) return;
    void preloadScreen(link.pathname);
  };
  document.addEventListener('pointerover', onIntent, { passive: true });
  document.addEventListener('focusin', onIntent, { passive: true });
  document.addEventListener('touchstart', onIntent, { passive: true });
}
