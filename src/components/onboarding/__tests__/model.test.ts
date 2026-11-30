import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../lib/supabase', () => ({ supabase: null }));
vi.mock('../../../lib/engine', async () => {
  const m = await import('../../../lib/__preview__/mocks');
  return { defaultProfile: m.defaultProfile, emptyPlannerInput: m.emptyPlannerInput, goalTemplates: m.goalTemplates };
});

import { ApiError } from '../../../lib/api';
import { courseIssuesForEditor, issueStep, placeIssues } from '../issues';
import {
  DRAFT_KEY,
  blankCourse,
  closeEditing,
  courseDraftErrors,
  courseFromDraft,
  createDraft,
  defaultGoalEndDate,
  defaultTerm,
  draftFromCourse,
  draftFromExtraction,
  draftToInput,
  goalTextForTerm,
  knownTermLabel,
  loadDraft,
  localIssues,
  queueCourseDraft,
  suggestedTerm,
  termHint,
  weightsTotal,
} from '../model';
import { outlineProgress, pdfProblem, syllabusFailure, worthRetrying, type OutlineJob } from '../outlineQueue';
import type { ExtractedSyllabus, PlannerInput } from '../../../types';
import { cutoffsFor, hasGoal } from '../../../logic/gradePlan';

const TZ = 'America/Edmonton';

const EXTRACTED: ExtractedSyllabus = {
  course_code: 'FNCE 341',
  course_name: 'Corporate Finance',
  credits: 3,
  class_meetings: [{ day: 'TUE', start: '10:00', end: '11:15', recurrence: 'weekly' }],
  deliverables: [
    { title: 'Midterm', type: 'midterm', due: '2026-10-21T18:00:00Z', weight_pct: 30, confidence: 0.95 },
    { title: 'Final exam', type: 'final', due: null, status: 'TBA', weight_pct: 45, confidence: 0.6 },
    { title: 'Group project', type: 'project', due: '2026-11-27T06:59:00Z', weight_pct: 25, confidence: 0.9 },
  ],
  weights_sum_pct: 100,
  warnings: ['Final exam date is set by the Registrar.'],
};

// Setup fills in the coming term from today's date; most tests here are written for early Fall 2026.
vi.useFakeTimers({ toFake: ['Date'] });
vi.setSystemTime(new Date('2026-09-10T16:00:00Z'));

afterEach(() => localStorage.clear());

describe('the term filled in at setup', () => {
  it('suggests Fall 2026 until it has under three weeks left, then Winter 2027', () => {
    expect(suggestedTerm('2026-08-15').label).toBe('Fall 2026');
    expect(suggestedTerm('2026-11-20').label).toBe('Fall 2026');
    expect(suggestedTerm('2026-11-28').label).toBe('Winter 2027');
    expect(defaultTerm('2026-11-28')).toEqual({ start: '2027-01-11', end: '2027-04-27', breakWeeks: ['2027-02-15'] });
    expect(suggestedTerm('2027-09-01').label).toBe('Winter 2027'); // past every known term: the last one
  });

  it('names a known term only when every date matches', () => {
    expect(knownTermLabel(defaultTerm('2026-11-28'))).toBe('Winter 2027');
    expect(knownTermLabel({ ...defaultTerm('2026-11-28'), end: '2027-04-30' })).toBeNull();
  });

  it('keeps a "by Nov 30" goal inside a Winter term and says the real date', () => {
    const winter = defaultTerm('2026-11-28');
    const title = '10 internship applications by Nov 30';
    expect(defaultGoalEndDate(title, winter)).toBe('2027-04-27');
    expect(goalTextForTerm(title, title, winter)).toBe('10 internship applications by Apr 27');
    expect(goalTextForTerm('Slots spread out before Nov 30.', title, winter)).toBe('Slots spread out before Apr 27.');
    const fall = defaultTerm('2026-09-10');
    expect(goalTextForTerm(title, title, fall, '2026-09-01')).toBe(title);
    // Joining on the day itself: the goal runs to the end of the term instead.
    expect(goalTextForTerm(title, title, fall, '2026-11-30')).toBe('10 internship applications by Dec 18');
    expect(goalTextForTerm('3.7+ GPA this term', '3.7+ GPA this term', winter)).toBe('3.7+ GPA this term');
  });
});

describe('issue placement', () => {
  const draft = { ...createDraft(), goals: [{ id: 'g', type: 'career' as const, title: 'x', target: '10', priority: 1 as const, endDate: '2026-11-30' }] };

  it('maps field paths to the step that shows them', () => {
    expect(issueStep('semesterStart', draft)).toBe(0);
    expect(issueStep('goals[0].target', draft)).toBe(0);
    expect(issueStep('goals[3].target', draft)).toBeNull(); // no such goal on screen
    expect(issueStep('courses', draft)).toBe(1);
    expect(issueStep('shiftPatterns', draft)).toBe(2);
    expect(issueStep('profile.sleepStart', draft)).toBe(3);
    expect(issueStep('applications[0].deadline', draft)).toBeNull(); // playbook placeholder
    expect(issueStep('somethingElse', draft)).toBeNull();
  });

  it('collects unmatched issues for the summary', () => {
    const placed = placeIssues(
      [
        { field: 'goals[0].target', severity: 'error', message: 'a' },
        { field: 'mystery', severity: 'warning', message: 'b' },
      ],
      draft,
      5,
    );
    expect(placed.byStep[0]).toHaveLength(1);
    expect(placed.unplaced.map((i) => i.message)).toEqual(['b']);
  });

  it('renames course issues to confirm-table fields', () => {
    const renamed = courseIssuesForEditor(
      [
        { field: 'courses[1].deliverables[2].weightPct', severity: 'warning', message: 'w' },
        { field: 'courses[1].deliverables[0].due', severity: 'info', message: 'd' },
        { field: 'courses[1].deliverables', severity: 'warning', message: 'sum' },
        { field: 'courses[0].deliverables', severity: 'warning', message: 'other course' },
      ],
      1,
    );
    expect(renamed.map((i) => i.field)).toEqual(['rows[2].weightPct', 'rows[0].dueDate', 'rows']);
  });
});

describe('confirm table ↔ course', () => {
  it('reads an extraction into editable rows in local time, keeping confidence and TBA', () => {
    const cd = draftFromExtraction(EXTRACTED, TZ);
    expect(cd.rows[0]).toMatchObject({ title: 'Midterm', dueDate: '2026-10-21', dueTime: '12:00', tba: false, confidence: 0.95 });
    expect(cd.rows[1]).toMatchObject({ tba: true, dueDate: '', confidence: 0.6 });
    expect(weightsTotal(cd.rows)).toBe(100);
  });

  it('saves through courseFromExtraction with stable ids, avoiding clashes', () => {
    const cd = draftFromExtraction(EXTRACTED, TZ);
    cd.rows[2].sharePct = '50';
    const first = courseFromDraft(cd, [], TZ);
    expect(first.id).toBe('course:fnce-341');
    expect(first.deliverables[0]).toMatchObject({ due: '2026-10-21T18:00:00Z', status: 'scheduled', weightPct: 30 });
    expect(first.deliverables[1]).toMatchObject({ due: null, status: 'TBA' });
    expect(first.deliverables[2].userSharePct).toBe(50);
    expect(courseFromDraft(cd, [first], TZ).id).toBe('course:fnce-341-2');

    // Editing keeps the id and round-trips the rows.
    const again = draftFromCourse(first, TZ);
    expect(courseFromDraft(again, [first], TZ)).toEqual(first);
  });

  it('blocks saving rows without a title, date or weight', () => {
    const cd = blankCourse();
    const errors = courseDraftErrors(cd);
    expect(Object.keys(errors).sort()).toEqual(['code', 'rows[0].dueDate', 'rows[0].title', 'rows[0].weightPct']);
  });
});

describe('draft', () => {
  it('starts with Fall 2026 and the default profile', () => {
    const d = createDraft();
    expect(d.term).toEqual({ start: '2026-08-31', end: '2026-12-18', breakWeeks: ['2026-11-09'] });
    expect(d.profile.sleepStart).toBe('23:00');
  });

  it('requires a Monday start and at least one goal', () => {
    const d = { ...createDraft(), term: { start: '2026-09-08', end: '2026-12-18', breakWeeks: [] } };
    const fields = localIssues(d).map((i) => i.field);
    expect(fields).toContain('semesterStart');
    expect(fields).toContain('goals');
  });

  it('builds a PlannerInput with priorities from the order and no shifts when not working', () => {
    const d = createDraft();
    d.goals = [
      { id: 'a', type: 'career', title: 'Apps', target: '10 applications', priority: 3, endDate: '2026-11-30' },
      { id: 'b', type: 'academic', title: 'GPA', target: '3.7 GPA', priority: 1, endDate: '2026-12-18' },
    ];
    d.noWork = true;
    d.shifts = [{ key: 'k', jobLabel: 'Cafe', day: 'SAT', start: '10:00', end: '16:00', offCampus: true, onCall: false, onCallPct: 100 }];
    d.applications = [{ id: 'app-1', company: 'ATB', role: 'Analyst', deadline: '2026-10-15', url: '', hours: '2.5' }];
    const input = draftToInput(d);
    expect(input.goals.map((g) => g.priority)).toEqual([1, 2]);
    expect(input.shiftPatterns).toEqual([]);
    expect(input.applications[0]).toMatchObject({ deadline: '2026-10-16T05:59:00Z', hours: 2.5, stage: 'researching', source: 'manual' });
    expect(input.applications[0].url).toBeUndefined();
  });

  it('keeps the grade each course is aiming for, so Grades shows it as the target', () => {
    const d = createDraft();
    d.courses = [{ id: 'enti-333', code: 'ENTI 333', targetBand: 'A' } as PlannerInput['courses'][number]];
    const input = draftToInput(d);
    expect(hasGoal(input, 'enti-333')).toBe(true);
    expect(cutoffsFor(input, 'enti-333')).toEqual({ A: 85, B: 75, C: 65 });
  });

  it('ignores a corrupt saved draft', () => {
    localStorage.setItem(DRAFT_KEY, '{not json');
    expect(loadDraft()).toBeNull();
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ version: 2 }));
    expect(loadDraft()).toBeNull();
  });

  it('reads "by Nov 30" from a goal title and builds a term hint', () => {
    expect(defaultGoalEndDate('10 internship applications by Nov 30', createDraft().term, '2026-09-01')).toBe('2026-11-30');
    expect(defaultGoalEndDate('10 internship applications by Nov 30', createDraft().term, '2026-11-30')).toBe('2026-12-18');
    expect(defaultGoalEndDate('3.7+ GPA this term', createDraft().term)).toBe('2026-12-18');
    expect(termHint(createDraft().term, TZ)).toMatch(/^Fall 2026, starts 2026-08-31/);
    expect(termHint({ start: '2027-08-30', end: '2027-12-17', breakWeeks: [] }, TZ)).toMatch(/^Fall 2027/);
  });
});

describe('several syllabi', () => {
  it('opens a read course in the table, or lines it up behind the open one', () => {
    const a = draftFromExtraction(EXTRACTED, TZ);
    const b = draftFromExtraction({ ...EXTRACTED, course_code: 'ACCT 217' }, TZ);
    let d = queueCourseDraft(createDraft(), a);
    expect(d.editing).toBe(a);
    expect(d.pending).toEqual([]);
    d = queueCourseDraft(d, b);
    expect(d.editing).toBe(a);
    expect(d.pending).toEqual([b]);
    // Leaving the step is blocked until both are confirmed or discarded.
    expect(localIssues(d).find((i) => i.field === 'courses.editing')).toMatchObject({ severity: 'error', message: expect.stringMatching(/^Check the 2 courses/) });
    d = closeEditing(d);
    expect(d.editing).toBe(b);
    expect(d.pending).toEqual([]);
    expect(closeEditing(d).editing).toBeNull();
  });

  it('never strands a read course when a saved draft loads, and reads drafts from before the queue', () => {
    const a = draftFromExtraction(EXTRACTED, TZ);
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...createDraft(), editing: null, pending: [a] }));
    expect(loadDraft()).toMatchObject({ editing: { key: a.key, code: 'FNCE 341' }, pending: [] });
    const old: Record<string, unknown> = { ...createDraft() };
    delete old.pending;
    localStorage.setItem(DRAFT_KEY, JSON.stringify(old));
    expect(loadDraft()?.pending).toEqual([]);
  });

  it('checks each file before sending it, with the usual wording', () => {
    expect(pdfProblem({ name: 'notes.docx', type: 'application/msword', size: 10 })).toMatchObject({ title: 'Not a PDF' });
    expect(pdfProblem({ name: 'Outline.PDF', type: '', size: 10 })).toBeNull();
    expect(pdfProblem({ name: 'big.pdf', type: 'application/pdf', size: 3.5 * 1024 * 1024 })?.message).toBe(
      'That PDF is 3.5 MB. Juggle can read files up to 3 MB. Paste the text instead, or add the course by hand.',
    );
    expect(syllabusFailure(new ApiError('x', { code: 'not_found', endpoint: '/api/ai/syllabus' })).title).toBe("Reading syllabi isn't switched on yet");
    const limit = new ApiError("You've reached the limit for now. Try again later.", { code: 'rate_limited', endpoint: '/api/ai/syllabus' });
    expect(syllabusFailure(limit).message).toBe("You've reached the limit for now. Try again later. You can also add the course by hand.");
    expect(worthRetrying(limit)).toBe(true);
    expect(worthRetrying(new ApiError('x', { code: 'too_large', endpoint: '/api/ai/syllabus' }))).toBe(false);
    expect(worthRetrying(new Error('offline'))).toBe(true);
  });

  it('words the progress: which file is being read, then a summary', () => {
    const job = (name: string, status: OutlineJob['status'], sent = true): OutlineJob => ({
      id: name,
      name,
      source: sent ? { kind: 'text', text: name } : null,
      termHint: '',
      status,
      failure: null,
      canRetry: false,
      draftKey: null,
      outcome: null,
    });
    expect(outlineProgress([])).toBeNull();
    // The file that was never sent doesn't count towards "of 3".
    const jobs = [job('ACCT 217.pdf', 'read'), job('Huge.pdf', 'failed', false), job('FNCE 341.pdf', 'reading'), job('MGST 391.pdf', 'waiting')];
    expect(outlineProgress(jobs)).toBe('Reading 2 of 3: FNCE 341.pdf');
    expect(outlineProgress([job('a.pdf', 'reading')])).toBe('Reading a.pdf');
    expect(outlineProgress([job('a.pdf', 'read'), job('b.pdf', 'waiting')])).toBe('1 syllabus waiting to be read');
    expect(outlineProgress([job('a.pdf', 'read'), job('b.pdf', 'failed'), job('c.pdf', 'stopped')])).toBe("1 of 3 syllabi read. 1 couldn't be read. 1 not read (stopped).");
  });
});
