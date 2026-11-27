// PREVIEW ONLY: the students and moments the dashboard preview can show. Never imported by the app.
import priya from '../../../../seed/priya.json';
import reference from '../../../../seed/reference.json';
import sam from '../../../../seed/sam.json';
import type { PlannerInput } from '../../../types';

const seed = (file: unknown) => file as PlannerInput;

/** William's three demo students, plus two made-up edge cases built from Priya. */
export const STUDENTS: { id: string; name: string; about: string; input: () => PlannerInput }[] = [
  { id: 'priya', name: 'Priya', about: '3rd-year Finance · 15 h café shifts · 8 applications', input: () => seed(priya) },
  { id: 'sam', name: 'Sam', about: '4th-year international · near the 24 h work limit', input: () => seed(sam) },
  { id: 'reference', name: 'Reference', about: '5 courses · 15 h retail · 10 applications', input: () => seed(reference) },
  { id: 'nojob', name: 'No job (sample)', about: 'Priya’s courses without any shifts', input: () => ({ ...seed(priya), shifts: [], shiftPatterns: [] }) },
  {
    id: 'new',
    name: 'Brand new (sample)',
    about: 'Nothing added yet',
    input: () => ({ ...seed(priya), courses: [], shifts: [], shiftPatterns: [], applications: [], oneOffEvents: [], checkins: [], weeklyReviews: [], grades: [] }),
  },
];

/** Moments worth looking at, as Calgary wall time. An empty value means right now. */
export const MOMENTS: { label: string; at: string }[] = [
  { label: 'Right now', at: '' },
  { label: 'Over 24 h work week · Wed Oct 21, 3 pm', at: '2026-10-21T15:00' },
  { label: 'Midterm crunch · Thu Oct 29, 9 am', at: '2026-10-29T09:00' },
  { label: 'Two due today · Fri Oct 30, 9 am', at: '2026-10-30T09:00' },
  { label: 'Reading break · Tue Nov 10, 11 am', at: '2026-11-10T11:00' },
  { label: 'Busy Friday · Nov 27, 3 pm', at: '2026-11-27T15:00' },
  { label: 'Finals week · Mon Dec 14, 8 am', at: '2026-12-14T08:00' },
];
