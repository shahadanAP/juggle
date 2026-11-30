/**
 * Which page file (in src/pages) draws each screen that loads on demand, by the first part of its
 * path ("/import/roster" is `import`). App.tsx loads each one from here, and the build (vite.config.ts)
 * reads it too, so a deep link to /week fetches the calendar's code alongside the app's own instead
 * of after it. No imports here: the build config runs it in Node.
 */
export const SCREEN_FILES = {
  start: 'Start',
  today: 'Today',
  week: 'Week',
  radar: 'Radar',
  exams: 'Exams',
  progress: 'Progress',
  study: 'Study',
  lessons: 'Lessons',
  connect: 'Connect',
  import: 'ImportHub',
  'what-if': 'WhatIf',
  review: 'Review',
  retro: 'Retro',
  pipeline: 'Pipeline',
  meet: 'Meet',
  rescue: 'Rescue',
  deadlines: 'Deadlines',
  courses: 'Courses',
  pricing: 'Pricing',
  cohort: 'Cohort',
  buddy: 'Buddy',
  more: 'More',
  privacy: 'Privacy',
} as const;

export type ScreenSegment = keyof typeof SCREEN_FILES;
