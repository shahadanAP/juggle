import { describe, expect, it, vi } from 'vitest';
import { D2lReadError, latestSubmission, pdfTopics, readD2l, sameTitleKey, type D2lResponse } from '../valence';

// Shapes follow D2L's Valence docs; every value is made up.
const NOW = new Date('2026-11-28T18:00:00.000Z');
const LP = '1.47';
const LE = '1.82';

const versions = [
  { ProductCode: 'lp', LatestVersion: LP, SupportedVersions: ['1.46', LP] },
  { ProductCode: 'le', LatestVersion: LE, SupportedVersions: ['1.81', LE] },
];

function enrol(id: number, name: string, extra: { lastAccessed?: string | null; active?: boolean; type?: string } = {}) {
  return {
    OrgUnit: { Id: id, Type: { Id: 3, Code: extra.type ?? 'Course Offering', Name: 'Course Offering' }, Name: name, Code: `X${id}` },
    Access: { IsActive: extra.active ?? true, CanAccess: true, StartDate: null, EndDate: null, LastAccessed: extra.lastAccessed ?? '2026-11-20T10:00:00.000Z' },
  };
}

type Routes = Record<string, D2lResponse | D2lResponse[]>;

/** A fake D2L: answers by path (query string included); a list answers in turn. Records every call. */
function fakeD2l(routes: Routes) {
  const calls: string[] = [];
  const seen = new Map<string, number>();
  const get = vi.fn(async (path: string): Promise<D2lResponse> => {
    calls.push(path);
    const key = Object.keys(routes).find((k) => (k.endsWith('*') ? path.startsWith(k.slice(0, -1)) : path === k));
    if (!key) return { status: 404, body: null };
    const r = routes[key];
    if (!Array.isArray(r)) return r;
    const n = seen.get(key) ?? 0;
    seen.set(key, n + 1);
    return r[Math.min(n, r.length - 1)];
  });
  return { get, calls };
}

const ok = (body: unknown): D2lResponse => ({ status: 200, body });
const page = (items: unknown[], bookmark: string | null = null) => ok({ PagingInfo: { Bookmark: bookmark ?? '', HasMoreItems: !!bookmark }, Items: items });
const base = (ou: number) => `/d2l/api/le/${LE}/${ou}`;

/** One course with an assignment, a quiz and a calendar event that repeats the assignment. */
function oneCourse(extra: Routes = {}): Routes {
  return {
    '/d2l/api/versions/': ok(versions),
    [`/d2l/api/lp/${LP}/enrollments/myenrollments/?orgUnitTypeId=3`]: page([enrol(101, 'ABCD 511 L01 - (Fall 2026) - Example')]),
    [`${base(101)}/dropbox/folders/`]: ok([
      { Id: 7, Name: 'Assignment 1', DueDate: '2026-12-04T06:59:00.000Z', IsHidden: false },
      { Id: 8, Name: 'Hidden draft', DueDate: '2026-12-05T06:59:00.000Z', IsHidden: true },
      { Id: 9, Name: 'Reflection', DueDate: null },
    ]),
    [`${base(101)}/quizzes/`]: ok({ Objects: [{ QuizId: 3, Name: 'Quiz 2', DueDate: null, EndDate: '2026-12-02T23:00:00.000Z', IsActive: true }], Next: null }),
    [`${base(101)}/calendar/events/myEvents/*`]: ok({
      Objects: [
        { CalendarEventId: 50, Title: 'Assignment 1 - Due', StartDateTime: '2026-12-04T06:59:00.000Z', EndDateTime: '2026-12-04T06:59:00.000Z', IsAssociatedWithEntity: false },
        { CalendarEventId: 51, Title: 'Quiz 2 - Availability Ends', EndDateTime: '2026-12-02T23:00:00.000Z', IsAssociatedWithEntity: true, AssociatedEntity: { AssociatedEntityType: 'D2L.LE.Quizzing.Quiz' } },
        { CalendarEventId: 52, Title: 'Final exam', StartDateTime: '2026-12-15T16:00:00.000Z', EndDateTime: '2026-12-15T18:00:00.000Z', IsAssociatedWithEntity: false },
      ],
      Next: null,
    }),
    [`${base(101)}/content/toc`]: ok(TOC),
    [`${base(101)}/dropbox/folders/7/submissions/mysubmissions/`]: ok([
      { Entity: { EntityId: 5, EntityType: 'User' }, Status: 'Submitted', Submissions: [{ Id: 1, SubmissionDate: '2026-11-26T20:00:00.000Z' }, { Id: 2, SubmissionDate: '2026-11-27T21:30:00.000Z' }] },
    ]),
    ...extra,
  };
}

const topic = (id: number, title: string, url: string, extra: Record<string, unknown> = {}) => ({ TopicId: id, Identifier: String(id), TypeIdentifier: 'File', Title: title, Url: url, ActivityType: 1, IsHidden: false, IsBroken: false, StartDateTime: null, LastModifiedDate: '2026-10-01T12:00:00.000Z', ...extra });
const TOC = {
  Modules: [
    {
      ModuleId: 1,
      Title: 'Week 7: Options',
      StartDateTime: '2026-10-19T06:00:00.000Z',
      IsHidden: false,
      Topics: [
        topic(201, 'Lecture 7 slides', '/content/enforced/101-ABCD511/Lecture7.pdf'),
        topic(202, 'Course site', 'https://example.com', { ActivityType: 2, TypeIdentifier: 'Link' }),
        topic(203, 'Lecture 7 recording notes', '/content/enforced/101-ABCD511/notes.docx'),
        topic(204, 'Old draft', '/content/enforced/101-ABCD511/old.PDF', { IsHidden: true }),
      ],
      Modules: [{ ModuleId: 2, Title: 'Readings', IsHidden: false, Topics: [topic(205, 'Chapter 12', '/content/enforced/101-ABCD511/ch12.PDF?ou=101', { StartDateTime: '2026-10-21T06:00:00.000Z' })], Modules: [] }],
    },
    { ModuleId: 3, Title: 'Hidden module', IsHidden: true, Topics: [topic(206, 'Secret', '/x.pdf')], Modules: [] },
    { ModuleId: 4, Title: 'Week 8', IsHidden: false, Topics: [topic(207, 'Broken', '/y.pdf', { IsBroken: true })], Modules: [] },
  ],
};

describe('readD2l', () => {
  it('reads courses, assignments, quizzes and calendar events, without repeats', async () => {
    const { get } = fakeD2l(oneCourse());
    const s = await readD2l(get, { now: NOW, host: 'd2l.example.ca' });
    expect(s).toMatchObject({ version: 1, host: 'd2l.example.ca', readAt: NOW.toISOString(), api: { lp: LP, le: LE }, skipped: [] });
    expect(s.courses).toEqual([{ orgUnitId: 101, code: 'X101', name: 'ABCD 511 L01 - (Fall 2026) - Example', start: null, end: null }]);
    expect(s.items.map((i) => [i.id, i.title, i.due])).toEqual([
      ['quiz:3', 'Quiz 2', '2026-12-02T23:00:00.000Z'],
      ['dropbox:7', 'Assignment 1', '2026-12-04T06:59:00.000Z'],
      ['calendar:52', 'Final exam', '2026-12-15T18:00:00.000Z'],
      ['dropbox:9', 'Reflection', null],
    ]);
    expect(s.grades).toBeUndefined();
  });

  it('asks the calendar for a window with milliseconds', async () => {
    const { get, calls } = fakeD2l(oneCourse());
    await readD2l(get, { now: NOW });
    const cal = calls.find((c) => c.includes('/calendar/'))!;
    const q = new URL(cal, 'https://x').searchParams;
    expect(q.get('startDateTime')).toBe('2026-10-29T18:00:00.000Z');
    expect(q.get('endDateTime')).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
  });

  it('follows enrollment bookmarks and quiz Next links', async () => {
    const { get, calls } = fakeD2l(
      oneCourse({
        [`/d2l/api/lp/${LP}/enrollments/myenrollments/?orgUnitTypeId=3`]: page([enrol(101, 'ABCD 511 L01 - (Fall 2026) - Example')], 'bm1'),
        [`/d2l/api/lp/${LP}/enrollments/myenrollments/?orgUnitTypeId=3&bookmark=bm1`]: page([enrol(102, 'EFGH 301 L02 - (Fall 2026) - Other')]),
        [`${base(101)}/quizzes/`]: ok({ Objects: [{ QuizId: 3, Name: 'Quiz 2', DueDate: '2026-12-02T23:00:00Z' }], Next: `https://d2l.example.ca${base(101)}/quizzes/?bookmark=q2` }),
        [`${base(101)}/quizzes/?bookmark=q2`]: ok({ Objects: [{ QuizId: 4, Name: 'Quiz 3', DueDate: '2026-12-09T23:00:00Z' }], Next: null }),
      }),
    );
    const s = await readD2l(get, { now: NOW });
    expect(s.courses.map((c) => c.orgUnitId).sort()).toEqual([101, 102]);
    expect(s.items.filter((i) => i.source === 'quiz').map((i) => i.title)).toEqual(['Quiz 2', 'Quiz 3']);
    expect(calls).toContain(`${base(101)}/quizzes/?bookmark=q2`);
  });

  it('skips a route that says 403 or 404 and lists it', async () => {
    const { get } = fakeD2l(oneCourse({ [`${base(101)}/quizzes/`]: { status: 403, body: null }, [`${base(101)}/calendar/events/myEvents/*`]: { status: 404, body: null } }));
    const s = await readD2l(get, { now: NOW });
    expect(s.skipped).toEqual([
      { route: 'calendar/101', status: 404 },
      { route: 'quizzes/101', status: 403 },
    ]);
    expect(s.items.map((i) => i.id)).toEqual(['dropbox:7', 'dropbox:9']);
  });

  it('waits once as D2L asks on a 429, then skips if it is still busy', async () => {
    const sleep = vi.fn(async () => {});
    const { get } = fakeD2l(
      oneCourse({
        [`${base(101)}/dropbox/folders/`]: [{ status: 429, body: null, retryAfter: 4 }, ok([{ Id: 7, Name: 'Assignment 1', DueDate: '2026-12-04T06:59:00Z' }])],
        [`${base(101)}/quizzes/`]: [{ status: 429, body: null, retryAfter: 999 }, { status: 429, body: null }],
      }),
    );
    const s = await readD2l(get, { now: NOW, sleep });
    expect(sleep.mock.calls).toEqual([[4000], [30000]]); // capped at 30 s
    expect(s.items.some((i) => i.id === 'dropbox:7')).toBe(true);
    expect(s.skipped).toEqual([{ route: 'quizzes/101', status: 429 }]);
  });

  it('makes no grade calls unless marks are on', async () => {
    const { get, calls } = fakeD2l(oneCourse());
    await readD2l(get, { now: NOW });
    expect(calls.some((c) => c.includes('/grades/'))).toBe(false);
    expect(calls.length).toBeLessThanOrEqual(2 + 4 + 1); // versions, enrollments, 4 per course, 1 hand-in check
  });

  it('reads marks and weights when asked', async () => {
    const { get } = fakeD2l(
      oneCourse({
        [`${base(101)}/grades/values/myGradeValues/`]: ok([
          { GradeObjectIdentifier: '11', GradeObjectName: 'Quiz 1', PointsNumerator: 8, PointsDenominator: 10 },
          { GradeObjectIdentifier: '12', GradeObjectName: 'Midterm', PointsNumerator: null, PointsDenominator: 50 },
        ]),
        [`${base(101)}/grades/`]: ok([{ Id: 11, Name: 'Quiz 1', Weight: 5 }]),
      }),
    );
    const s = await readD2l(get, { now: NOW, marks: true });
    expect(s.grades).toEqual([
      { orgUnitId: 101, gradeObjectId: 11, name: 'Quiz 1', pointsNumerator: 8, pointsDenominator: 10, weight: 5 },
      { orgUnitId: 101, gradeObjectId: 12, name: 'Midterm', pointsNumerator: null, pointsDenominator: 50, weight: null },
    ]);
  });

  it('ties marks to assignments, spots totals, and reads marks shown only as a percent', async () => {
    const { get } = fakeD2l(
      oneCourse({
        [`${base(101)}/dropbox/folders/`]: ok([{ Id: 7, Name: 'Assignment 1', DueDate: null, GradeItemId: 21 }]),
        [`${base(101)}/grades/values/myGradeValues/`]: ok([
          { GradeObjectIdentifier: '21', GradeObjectName: 'A1', GradeObjectType: 1, PointsNumerator: null, PointsDenominator: null, DisplayedGrade: '82.5 %' },
          { GradeObjectIdentifier: '22', GradeObjectName: 'Lab', GradeObjectType: 1, PointsNumerator: null, PointsDenominator: null, DisplayedGrade: '9 / 12' },
          { GradeObjectIdentifier: '23', GradeObjectName: 'Essay', GradeObjectType: 3, PointsNumerator: null, PointsDenominator: null, DisplayedGrade: 'B+' },
          { GradeObjectIdentifier: '24', GradeObjectName: 'Quizzes', GradeObjectType: 9, PointsNumerator: 18, PointsDenominator: 20, WeightedDenominator: 15 },
          { GradeObjectIdentifier: '25', GradeObjectName: 'Final Calculated Grade', GradeObjectType: 7, PointsNumerator: 80, PointsDenominator: 100 },
        ]),
        [`${base(101)}/grades/`]: ok([{ Id: 21, Weight: 50, CategoryId: 24 }]),
      }),
    );
    const s = await readD2l(get, { now: NOW, marks: true });
    expect(s.items.find((i) => i.id === 'dropbox:7')?.gradeObjectId).toBe(21);
    expect(s.grades?.map((g) => [g.name, g.pointsNumerator, g.pointsDenominator, g.weight, !!g.rollup])).toEqual([
      ['A1', 82.5, 100, null, false], // 50% of its category, not of the course
      ['Lab', 9, 12, null, false],
      ['Essay', null, null, null, false],
      ['Quizzes', 18, 20, 15, true],
    ]);
  });

  it('keeps this term’s courses and drops old or inactive ones', async () => {
    const { get } = fakeD2l({
      '/d2l/api/versions/': ok(versions),
      [`/d2l/api/lp/${LP}/enrollments/myenrollments/?orgUnitTypeId=3`]: page([
        enrol(1, 'ABCD 511 L01 - (Fall 2026) - Now', { lastAccessed: null }),
        enrol(2, 'ABCD 201 L01 - (Fall 2024) - Old', { lastAccessed: '2026-11-01T00:00:00Z' }),
        enrol(3, 'Untermed sandbox', { lastAccessed: '2025-01-01T00:00:00Z' }),
        enrol(4, 'ABCD 600 - (Winter 2027)', { lastAccessed: null }),
        enrol(5, 'ABCD 777 - (Fall 2026)', { active: false }),
        enrol(6, 'Recently opened, no term', { lastAccessed: '2026-11-25T00:00:00Z' }),
      ]),
    });
    const s = await readD2l(get, { now: NOW });
    expect(s.courses.map((c) => c.orgUnitId).sort()).toEqual([1, 4, 6]);
  });

  it('reads all enrollments when type 3 is not a course offering here', async () => {
    const { get } = fakeD2l({
      '/d2l/api/versions/': ok(versions),
      [`/d2l/api/lp/${LP}/enrollments/myenrollments/?orgUnitTypeId=3`]: page([enrol(9, 'Fall 2026', { type: 'Semester' })]),
      [`/d2l/api/lp/${LP}/enrollments/myenrollments/`]: page([enrol(9, 'Fall 2026', { type: 'Semester' }), enrol(101, 'ABCD 511 - (Fall 2026)')]),
    });
    const s = await readD2l(get, { now: NOW });
    expect(s.courses.map((c) => c.orgUnitId)).toEqual([101]);
  });

  it('says signed out when D2L refuses, and no API when it has none', async () => {
    await expect(readD2l(fakeD2l({ '/d2l/api/versions/': { status: 401, body: null } }).get)).rejects.toMatchObject({ reason: 'signed-out' });
    await expect(
      readD2l(fakeD2l({ '/d2l/api/versions/': ok(versions), [`/d2l/api/lp/${LP}/enrollments/myenrollments/?orgUnitTypeId=3`]: { status: 403, body: null } }).get),
    ).rejects.toBeInstanceOf(D2lReadError);
    await expect(readD2l(fakeD2l({ '/d2l/api/versions/': ok([]) }).get)).rejects.toMatchObject({ reason: 'no-api' });
  });

  it('never has more than 3 course requests in flight, however many courses', async () => {
    const routes: Routes = {
      '/d2l/api/versions/': ok(versions),
      [`/d2l/api/lp/${LP}/enrollments/myenrollments/?orgUnitTypeId=3`]: page([101, 102, 103, 104, 105].map((id) => enrol(id, `C${id} (Fall 2026)`))),
    };
    const { get } = fakeD2l(routes);
    let inFlight = 0;
    let peak = 0;
    const slow = async (path: string) => {
      inFlight++;
      peak = Math.max(peak, inFlight);
      await new Promise((r) => setTimeout(r, 2));
      inFlight--;
      return get(path);
    };
    const s = await readD2l(slow, { now: NOW });
    expect(s.courses).toHaveLength(5);
    expect(peak).toBe(3);
  });

  it('only ever sends GETs to D2L API paths', async () => {
    const { get, calls } = fakeD2l(oneCourse());
    await readD2l(get, { now: NOW, marks: true });
    expect(get.mock.calls.every((c) => c.length === 1)).toBe(true);
    expect(calls.every((c) => c.startsWith('/d2l/api/'))).toBe(true);
  });
});

describe('hand-ins', () => {
  it('checks recent online assignments and records the latest hand-in, or none', async () => {
    const { get, calls } = fakeD2l(
      oneCourse({
        [`${base(101)}/dropbox/folders/`]: ok([
          { Id: 7, Name: 'Assignment 1', DueDate: '2026-12-04T06:59:00.000Z', SubmissionType: 0 },
          { Id: 10, Name: 'Essay', DueDate: '2026-11-20T06:59:00.000Z', SubmissionType: 1 },
          { Id: 11, Name: 'Lab report on paper', DueDate: '2026-11-21T06:59:00.000Z', SubmissionType: 2 },
          { Id: 12, Name: 'Old assignment', DueDate: '2026-09-01T06:59:00.000Z', SubmissionType: 0 },
          { Id: 13, Name: 'Final project', DueDate: '2027-01-20T06:59:00.000Z', SubmissionType: 0 },
        ]),
        [`${base(101)}/dropbox/folders/10/submissions/mysubmissions/`]: ok([{ Entity: { EntityId: 5 }, Status: 'Unsubmitted', Submissions: [] }]),
      }),
    );
    const s = await readD2l(get, { now: NOW });
    const by = Object.fromEntries(s.items.map((i) => [i.id, i]));
    expect(by['dropbox:7'].submittedAt).toBe('2026-11-27T21:30:00.000Z');
    expect(by['dropbox:10'].submittedAt).toBeNull();
    expect('submittedAt' in by['dropbox:11']).toBe(false); // on paper: D2L can't know
    expect('submittedAt' in by['dropbox:12']).toBe(false); // long past
    expect('submittedAt' in by['dropbox:13']).toBe(false); // far ahead
    expect(calls.filter((c) => c.includes('mysubmissions'))).toHaveLength(2);
  });

  it('leaves a hand-in unknown when D2L refuses, and reads none from an empty list', async () => {
    const { get } = fakeD2l(oneCourse({ [`${base(101)}/dropbox/folders/7/submissions/mysubmissions/`]: { status: 403, body: null } }));
    const s = await readD2l(get, { now: NOW });
    expect('submittedAt' in s.items.find((i) => i.id === 'dropbox:7')!).toBe(false);
    expect(s.skipped).toContainEqual({ route: 'submissions/101', status: 403 });
    expect(latestSubmission([])).toBeNull();
    expect(latestSubmission(null)).toBeNull();
  });
});

describe('course PDFs', () => {
  it('lists visible, unbroken PDFs with their module and when they open', async () => {
    const { get } = fakeD2l(oneCourse());
    const s = await readD2l(get, { now: NOW });
    expect(s.files).toEqual([
      { orgUnitId: 101, topicId: 201, title: 'Lecture 7 slides', module: 'Week 7: Options', available: '2026-10-19T06:00:00.000Z', modified: '2026-10-01T12:00:00.000Z' },
      { orgUnitId: 101, topicId: 205, title: 'Chapter 12', module: 'Week 7: Options › Readings', available: '2026-10-21T06:00:00.000Z', modified: '2026-10-01T12:00:00.000Z' },
    ]);
  });

  it('copes with an empty or odd table of contents', () => {
    expect(pdfTopics(null, 1)).toEqual([]);
    expect(pdfTopics({ Modules: [{ Title: 'x', Topics: [{ Title: 'No id', Url: '/a.pdf', ActivityType: 1 }] }] }, 1)).toEqual([]);
  });
});

describe('sameTitleKey', () => {
  it('ignores case, punctuation and D2L suffixes', () => {
    expect(sameTitleKey('Assignment 1 - Due')).toBe(sameTitleKey('assignment 1'));
    expect(sameTitleKey('Quiz 2 - Availability Ends')).toBe('quiz 2');
  });
});
