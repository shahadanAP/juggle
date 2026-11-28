import type { IconName } from '../components/ui/Icon';

/**
 * Every place in Juggle, in one list. The sidebar, the phone menu, the More page and search
 * (Ctrl K) all read from here, so a screen can't be reachable from one and missing from another.
 */
export type NavGroup = 'plan' | 'recruiting' | 'progress' | 'account';

export interface Destination {
  to: string;
  label: string;
  /** One line under the label in the menu and in search. */
  hint: string;
  icon: IconName;
  group: NavGroup;
  /** Extra words people might type into search ("shift", "marks", "resume"). */
  keywords: string[];
  /** Shown in the phone's bottom tab bar. */
  tab?: boolean;
  /** A shorter name for the tab bar, where there is little room. */
  tabLabel?: string;
}

export const GROUP_LABEL: Record<NavGroup, string> = {
  plan: 'Plan',
  recruiting: 'Recruiting and work',
  progress: 'Progress',
  account: 'Account',
};

export const GROUP_ORDER: NavGroup[] = ['plan', 'recruiting', 'progress', 'account'];

export const DESTINATIONS: Destination[] = [
  {
    to: '/',
    label: 'Home',
    hint: 'A summary: what is due and the weeks ahead',
    icon: 'home',
    group: 'plan',
    keywords: ['overview', 'check in', 'dashboard'],
    tab: true,
  },
  {
    to: '/today',
    label: 'Today',
    hint: 'What is due today, and what comes next',
    icon: 'bell',
    group: 'plan',
    keywords: ['due', 'deadlines', 'tonight', 'submit'],
    tab: true,
  },
  {
    to: '/week',
    label: 'This week',
    hint: 'Study blocks, classes and shifts, day by day',
    icon: 'calendar',
    group: 'plan',
    keywords: ['schedule', 'calendar', 'days', 'something came up', 'replan', 'rebalance'],
    tab: true,
    tabLabel: 'Week',
  },
  {
    to: '/radar',
    label: 'Crunch Radar',
    hint: 'Every week of the term, and which ones are overloaded',
    icon: 'radar',
    group: 'plan',
    keywords: ['overloaded', 'forecast', 'weeks', 'fixes', 'semester'],
    tab: true,
    tabLabel: 'Radar',
  },
  {
    to: '/study',
    label: 'Study style',
    hint: 'Choose a study method and shape your plan around it',
    icon: 'sparkle',
    group: 'plan',
    keywords: ['method', 'pomodoro', 'spaced', 'practice', 'interleave', 'routine', 'focus'],
  },
  {
    to: '/import',
    label: 'Add to your plan',
    hint: 'A course outline, a roster photo, a job posting or your D2L calendar',
    icon: 'plus',
    group: 'plan',
    keywords: ['import', 'syllabus', 'outline', 'course', 'roster', 'shift', 'photo', 'posting', 'job', 'd2l', 'upload'],
  },
  {
    to: '/shift-check',
    label: 'Shift check',
    hint: 'Asked to work a shift? See if it fits before you answer',
    icon: 'briefcase',
    group: 'recruiting',
    keywords: ['extra shift', 'manager', 'work', 'can i work', 'cover', 'pick up', 'text'],
  },
  {
    to: '/what-if',
    label: 'What if',
    hint: 'Try a change and compare weeks. Nothing is saved',
    icon: 'compare',
    group: 'plan',
    keywords: ['compare', 'scenario', 'extra shift', 'try'],
  },
  {
    to: '/review',
    label: 'Weekly review',
    hint: "Tick off the week so next week's estimates fit you",
    icon: 'check-circle',
    group: 'plan',
    keywords: ['sunday', 'pace', 'done', 'estimates'],
  },
  {
    to: '/progress',
    label: 'Progress',
    hint: 'How your weeks are going, and what is coming up',
    icon: 'trend',
    group: 'progress',
    keywords: ['how am i doing', 'insights', 'check ins', 'pace', 'calendar'],
  },
  {
    to: '/pipeline',
    label: 'Applications',
    hint: 'Every internship application on one board',
    icon: 'briefcase',
    group: 'recruiting',
    keywords: ['pipeline', 'internship', 'jobs', 'apply', 'follow up', 'recruiting'],
    tab: true,
    tabLabel: 'Apps',
  },
  {
    to: '/courses',
    label: 'Courses',
    hint: 'Which course is doing well, which needs the most work, and everything due for it',
    icon: 'chart',
    group: 'progress',
    keywords: ['courses', 'workload', 'deliverables', 'struggling', 'behind'],
  },
  {
    to: '/grades',
    label: 'Grades',
    hint: 'Your marks, and what each course still needs',
    icon: 'chart',
    group: 'progress',
    keywords: ['marks', 'gpa', 'target', 'courses'],
  },
  {
    to: '/retro',
    label: 'Semester look-back',
    hint: 'Planned and done hours, and how your goals went',
    icon: 'flag',
    group: 'progress',
    keywords: ['retro', 'retrospective', 'summary', 'goals'],
  },
  {
    to: '/settings',
    label: 'Settings',
    hint: 'Account, emails, calendar links, sharing and your data',
    icon: 'settings',
    group: 'account',
    keywords: ['account', 'email', 'google', 'calendar', 'export', 'delete', 'buddy', 'notifications'],
  },
  {
    to: '/pricing',
    label: 'Pricing',
    hint: "What's free and what Pro adds",
    icon: 'star',
    group: 'account',
    keywords: ['pro', 'upgrade', 'plan', 'price'],
  },
  {
    to: '/privacy',
    label: 'Privacy',
    hint: 'What Juggle stores and why',
    icon: 'lock',
    group: 'account',
    keywords: ['data', 'policy'],
  },
];

/** Quick actions offered by search, next to the screens. */
export interface QuickAction {
  id: string;
  label: string;
  hint: string;
  icon: IconName;
  to: string;
  keywords: string[];
}

export const QUICK_ACTIONS: QuickAction[] = [
  {
    id: 'shift-check',
    label: 'Asked to work a shift?',
    hint: 'Paste the message and see if it fits before you answer',
    icon: 'briefcase',
    to: '/shift-check',
    keywords: ['extra shift', 'manager', 'can i work', 'cover', 'pick up'],
  },
  {
    id: 'came-up',
    label: 'Something came up',
    hint: 'Add an interview, an extra shift or a sick day and replan',
    icon: 'refresh',
    to: '/week?add=1',
    keywords: ['interview', 'extra shift', 'sick', 'replan', 'rebalance', 'event'],
  },
  {
    id: 'roster',
    label: 'Read a roster photo',
    hint: 'Crop to your row and confirm your shifts',
    icon: 'camera',
    to: '/import/roster',
    keywords: ['shift', 'schedule', 'work', 'photo'],
  },
  {
    id: 'posting',
    label: 'Add a job posting',
    hint: 'Paste a posting or a link and plan time to apply',
    icon: 'briefcase',
    to: '/import/posting',
    keywords: ['job', 'internship', 'link', 'apply'],
  },
  {
    id: 'd2l',
    label: 'Import due dates from D2L',
    hint: 'Bring your D2L calendar into your courses',
    icon: 'calendar',
    to: '/import/d2l',
    keywords: ['d2l', 'brightspace', 'deadlines', 'calendar'],
  },
  {
    id: 'email',
    label: 'Add from an email',
    hint: 'Paste an email from your manager or a professor',
    icon: 'mail',
    to: '/import/email',
    keywords: ['email', 'gmail', 'outlook', 'shift change', 'professor', 'manager', 'quiz moved', 'eml'],
  },
];

export const TAB_DESTINATIONS = DESTINATIONS.filter((d) => d.tab);

/** True when `pathname` belongs to `to` ("/" only matches itself; "/import/roster" belongs to "/import"). */
export function isActivePath(to: string, pathname: string): boolean {
  if (to === '/') return pathname === '/';
  return pathname === to || pathname.startsWith(`${to}/`);
}

/** Simple, forgiving search: every typed word must appear in the label, hint or keywords. */
export function matches(query: string, fields: string[]): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const hay = fields.join(' ').toLowerCase();
  return words.every((w) => hay.includes(w));
}
