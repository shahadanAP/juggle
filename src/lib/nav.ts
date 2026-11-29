import type { IconName } from '../components/ui/Icon';

/**
 * Every place in Juggle, in one list. The sidebar, the phone menu, the More page and search
 * (Ctrl K) all read from here, so a screen can't be reachable from one and missing from another.
 */
/**
 * Five main places are always in view; the tools sit one tap away under "More", the account behind
 * its own menu, and Today is reached from Home and search. Fewer choices on screen, quicker to pick.
 */
export type NavGroup = 'main' | 'tools' | 'term' | 'account' | 'hidden';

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
  main: 'Your plan',
  tools: 'Tools',
  term: 'Your term',
  account: 'Account',
  hidden: 'Your plan',
};

/** The groups listed in menus, in order. Account has its own menu; hidden ones are search-only. */
export const GROUP_ORDER: NavGroup[] = ['main', 'tools', 'term'];
/** The groups folded under "More" in the sidebar. */
export const MORE_GROUPS: NavGroup[] = ['tools', 'term'];

export const DESTINATIONS: Destination[] = [
  {
    to: '/',
    label: 'Home',
    hint: "What's due, and how the weeks ahead look",
    icon: 'home',
    group: 'main',
    keywords: ['overview', 'check in', 'dashboard', 'today'],
    tab: true,
  },
  {
    to: '/week',
    label: 'This week',
    hint: 'Classes, shifts and study, day by day',
    icon: 'calendar',
    group: 'main',
    keywords: ['schedule', 'calendar', 'days', 'something came up', 'replan', 'rebalance'],
    tab: true,
    tabLabel: 'Week',
  },
  {
    to: '/radar',
    label: 'Crunch Radar',
    hint: 'Which weeks of the term are overloaded',
    icon: 'radar',
    group: 'main',
    keywords: ['overloaded', 'forecast', 'weeks', 'fixes', 'semester'],
    tab: true,
    tabLabel: 'Radar',
  },
  {
    to: '/pipeline',
    label: 'Applications',
    hint: 'Every internship application on one board',
    icon: 'briefcase',
    group: 'main',
    keywords: ['pipeline', 'internship', 'jobs', 'apply', 'follow up', 'recruiting'],
    tab: true,
    tabLabel: 'Jobs',
  },
  {
    to: '/grades',
    label: 'Grades',
    hint: 'Your marks, and what each course still needs',
    icon: 'chart',
    group: 'main',
    keywords: ['marks', 'gpa', 'target', 'courses', 'final'],
  },
  {
    to: '/import',
    label: 'Add to your plan',
    hint: 'An outline, a roster photo, a posting or D2L',
    icon: 'plus',
    group: 'tools',
    keywords: ['import', 'syllabus', 'outline', 'course', 'roster', 'shift', 'photo', 'posting', 'job', 'd2l', 'upload'],
  },
  {
    to: '/shift-check',
    label: 'Shift check',
    hint: 'Asked to work? See if it fits first',
    icon: 'briefcase',
    group: 'tools',
    keywords: ['extra shift', 'manager', 'work', 'can i work', 'cover', 'pick up', 'text'],
  },
  {
    to: '/what-if',
    label: 'What if',
    hint: 'Try a change without saving it',
    icon: 'compare',
    group: 'tools',
    keywords: ['compare', 'scenario', 'extra shift', 'try', 'drop a course'],
  },
  {
    to: '/review',
    label: 'Weekly review',
    hint: 'Tick off the week so estimates fit you',
    icon: 'check-circle',
    group: 'tools',
    keywords: ['sunday', 'pace', 'done', 'estimates'],
  },
  {
    to: '/lessons',
    label: 'Lessons',
    hint: 'How hard each lecture is, and how to learn it',
    icon: 'book',
    group: 'tools',
    keywords: ['lecture', 'slides', 'reading', 'pdf', 'notes', 'difficulty', 'study plan', 'd2l content'],
  },
  {
    to: '/study',
    label: 'Study style',
    hint: 'Pick a study method for your plan',
    icon: 'sparkle',
    group: 'tools',
    keywords: ['method', 'pomodoro', 'spaced', 'practice', 'interleave', 'routine', 'focus'],
  },
  {
    to: '/progress',
    label: 'Progress',
    hint: 'How your weeks are going',
    icon: 'trend',
    group: 'term',
    keywords: ['how am i doing', 'insights', 'check ins', 'pace', 'calendar'],
  },
  {
    to: '/retro',
    label: 'Semester look-back',
    hint: 'Planned and done hours, and your goals',
    icon: 'flag',
    group: 'term',
    keywords: ['retro', 'retrospective', 'summary', 'goals'],
  },
  {
    to: '/today',
    label: 'Today',
    hint: "Today's deadlines and study, in full",
    icon: 'bell',
    group: 'hidden',
    keywords: ['due', 'deadlines', 'tonight', 'submit'],
  },
  {
    to: '/settings',
    label: 'Settings',
    hint: 'Emails, calendar links, sharing and your data',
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
