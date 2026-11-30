/**
 * Reads a student's own D2L courses, due dates and (only when asked) marks through D2L's REST API
 * (Valence), as that student. Pure: the caller passes `get`, which makes the request. In the Chrome
 * extension `get` is a same-origin fetch from the signed-in D2L tab; later, on Juggle's server, it
 * will be a fetch with an OAuth token. Only GETs, never a write. See docs/D2L-EXTENSION.md.
 *
 * No imports with runtime code: the extension bundles this file on its own.
 */
import type { D2lSnapshot } from '../../types';

export interface D2lResponse {
  status: number;
  body: unknown;
  /** On a 429: seconds to wait, from D2L's X-Rate-Limit-Reset (or Retry-After) header. */
  retryAfter?: number | null;
}
export type D2lGet = (path: string) => Promise<D2lResponse>;

export interface ReadD2lOptions {
  /** Read marks too. Off by default: marks are opt-in. */
  marks?: boolean;
  now?: Date;
  /** Saved in the snapshot, e.g. 'd2l.ucalgary.ca'. */
  host?: string;
  /** Most courses read in one go (newest first). Default 12. */
  maxCourses?: number;
  /** For tests. */
  sleep?: (ms: number) => Promise<void>;
}

export type D2lReadReason = 'signed-out' | 'no-api' | 'failed';

export class D2lReadError extends Error {
  readonly reason: D2lReadReason;
  readonly status: number;
  constructor(reason: D2lReadReason, status: number) {
    super(`D2L read failed: ${reason} (${status})`);
    this.name = 'D2lReadError';
    this.reason = reason;
    this.status = status;
  }
}

type Course = D2lSnapshot['courses'][number];
type Item = D2lSnapshot['items'][number];
type Grade = NonNullable<D2lSnapshot['grades']>[number];
type PdfFile = NonNullable<D2lSnapshot['files']>[number];
type Raw = Record<string, unknown>;

const DAY = 24 * 60 * 60 * 1000;
/** Calendar window around today. */
const CAL_BACK_DAYS = 30;
const CAL_AHEAD_DAYS = 240;
/** Items due longer ago than this are left out: they belong to an old term. */
const OLD_ITEM_DAYS = 120;
/** Courses opened within this many days count as current. */
const RECENT_COURSE_DAYS = 120;
const MAX_ENROLLMENT_PAGES = 10;
const MAX_QUIZ_PAGES = 2;
/** Course requests in flight at once, across all courses (D2L rate-limits busy clients). */
const PARALLEL_REQUESTS = 3;
const MAX_WAIT_S = 30;
const MAX_FILES_PER_COURSE = 80;
/** Hand-ins are checked for assignments due in this window, a few per course. */
const HANDIN_BACK_DAYS = 30;
const HANDIN_AHEAD_DAYS = 14;
const MAX_HANDIN_CHECKS = 6;
/** Folder submission types D2L records a hand-in for (File, Text, File or Text); not OnPaper or Observed. */
const ONLINE_SUBMISSION = new Set([0, 1, 4]);

/** The latest time the student handed something in, from D2L's own-submissions list; null when none. */
export function latestSubmission(body: unknown): string | null {
  let latest: string | null = null;
  for (const entity of listOf(body).map(obj)) {
    for (const s of listOf(entity?.Submissions).map(obj)) {
      const at = iso(s?.SubmissionDate);
      if (at && (!latest || at > latest)) latest = at;
    }
  }
  return latest;
}
/** D2L content activity type for an uploaded file (CONTENTACTIVITYTYPE_T). */
const ACTIVITY_FILE = 1;

/** The PDFs in a course's table of contents: visible, not broken, in module order. */
export function pdfTopics(toc: unknown, orgUnitId: number): PdfFile[] {
  const out: PdfFile[] = [];
  const walk = (modules: unknown, path: string[], opens: string | null) => {
    for (const m of listOf(modules).map(obj)) {
      if (!m || m.IsHidden === true) continue;
      const title = str(m.Title)?.trim() ?? '';
      const here = title ? [...path, title] : path;
      const moduleOpens = iso(m.StartDateTime) ?? opens;
      for (const t of listOf(m.Topics).map(obj)) {
        const id = num(t?.TopicId) ?? Number(str(t?.Identifier) ?? NaN);
        const name = str(t?.Title);
        if (!t || !Number.isInteger(id) || id <= 0 || !name || t.IsHidden === true || t.IsBroken === true) continue;
        const url = str(t.Url) ?? '';
        const isFile = t.ActivityType === ACTIVITY_FILE || t.TypeIdentifier === 'File';
        if (!isFile || !/\.pdf($|[?#])/i.test(url)) continue;
        out.push({ orgUnitId, topicId: id, title: name.trim(), module: here.join(' › '), available: iso(t.StartDateTime) ?? moduleOpens, modified: iso(t.LastModifiedDate) });
      }
      walk(m.Modules, here, moduleOpens);
    }
  };
  walk(obj(toc)?.Modules, [], null);
  return out.slice(0, MAX_FILES_PER_COURSE);
}

/** D2L grade item types (GRADEOBJ_T): the ones that total other marks, and the ones that aren't a mark to keep. */
const GRADE_ROLLUP = new Set([5, 6, 9]); // Calculated, Formula, Category
const GRADE_SKIP = new Set([4, 7, 8]); // Text, Final (calculated and adjusted)

/**
 * The points behind a mark. Instructors can hide the points and show only "82 %" or "8 / 10"; that is
 * read instead. Nulls when there is no mark yet, or only a letter.
 */
export function gradePoints(v: Record<string, unknown>): { numerator: number | null; denominator: number | null } {
  const numerator = num(v.PointsNumerator);
  const denominator = num(v.PointsDenominator);
  if (numerator !== null && denominator !== null && denominator > 0) return { numerator, denominator };
  const shown = (str(v.DisplayedGrade) ?? '').trim();
  const percent = /^(\d+(?:[.,]\d+)?)\s*%$/.exec(shown);
  if (percent) return { numerator: Number(percent[1].replace(',', '.')), denominator: 100 };
  const points = /^(\d+(?:[.,]\d+)?)\s*\/\s*(\d+(?:[.,]\d+)?)$/.exec(shown);
  if (points && Number(points[2].replace(',', '.')) > 0) return { numerator: Number(points[1].replace(',', '.')), denominator: Number(points[2].replace(',', '.')) };
  return { numerator, denominator };
}

const obj = (v: unknown): Raw | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Raw) : null);
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v : null);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** A UTC ISO time, or null when D2L sent none or something that isn't a date. */
function iso(v: unknown): string | null {
  const s = str(v);
  if (!s) return null;
  const t = Date.parse(s);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}

/** D2L sends lists bare or wrapped (`Objects` on ObjectListPage, `Items` on PagedResultSet). */
function listOf(body: unknown): unknown[] {
  if (Array.isArray(body)) return body;
  const o = obj(body);
  const inner = o?.Objects ?? o?.Items;
  return Array.isArray(inner) ? inner : [];
}

/** A `Next` link from an ObjectListPage, as a path on the same host. */
function nextPath(body: unknown): string | null {
  const next = str(obj(body)?.Next);
  if (!next) return null;
  try {
    const u = new URL(next, 'https://d2l.invalid');
    return `${u.pathname}${u.search}`;
  } catch {
    return null;
  }
}

/** For spotting the same deadline twice: no case, punctuation or D2L suffixes like "- Due". */
export function sameTitleKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/\b(is )?(due|available|availability (starts|ends)|ends|starts)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const SEASON_MONTH: Record<string, number> = { winter: 0, spring: 4, summer: 6, fall: 8 };

/** A course named for a term near today ("(Fall 2026)", "Winter 2027"): it's current or next. */
function namesNearTerm(text: string, now: Date): boolean {
  const re = /\b(winter|spring|summer|fall)\s*(20\d{2})\b/gi;
  for (const m of text.matchAll(re)) {
    const start = Date.UTC(Number(m[2]), SEASON_MONTH[m[1].toLowerCase()], 1);
    const months = (start - now.getTime()) / (30 * DAY);
    if (months >= -5 && months <= 3) return true;
  }
  return false;
}

/** Any term named at all, so a course named for an old term can be told apart. */
const NAMES_A_TERM = /\b(winter|spring|summer|fall)\s*20\d{2}\b/i;

interface Enrolled {
  course: Course;
  typeCode: string | null;
  typeId: number | null;
  active: boolean;
  lastAccessed: number | null;
}

function enrolled(raw: unknown): Enrolled | null {
  const o = obj(raw);
  const ou = obj(o?.OrgUnit);
  const id = num(ou?.Id);
  if (!o || !ou || id === null) return null;
  const access = obj(o.Access);
  const type = obj(ou.Type);
  const last = iso(access?.LastAccessed);
  return {
    course: { orgUnitId: id, code: str(ou.Code) ?? '', name: str(ou.Name) ?? '', start: iso(access?.StartDate), end: iso(access?.EndDate) },
    typeCode: str(type?.Code),
    typeId: num(type?.Id),
    active: access?.IsActive !== false && access?.CanAccess !== false,
    lastAccessed: last ? Date.parse(last) : null,
  };
}

/** Keeps the courses of this term (and next): named for it, opened lately, or with access dates around today. */
function currentCourses(list: Enrolled[], now: Date, max: number): Course[] {
  const t = now.getTime();
  const keep = list.filter((e) => {
    if (!e.active) return false;
    if (e.course.end && Date.parse(e.course.end) < t - 30 * DAY) return false;
    const text = `${e.course.name} ${e.course.code}`;
    if (namesNearTerm(text, now)) return true;
    if (NAMES_A_TERM.test(text)) return false;
    if (e.lastAccessed !== null && e.lastAccessed > t - RECENT_COURSE_DAYS * DAY) return true;
    return !!e.course.start && Date.parse(e.course.start) <= t + 60 * DAY && !!e.course.end;
  });
  return keep
    .sort((a, b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0))
    .slice(0, max)
    .map((e) => e.course);
}

const isCourseOffering = (e: Enrolled) => (e.typeCode ? /course\s*offering/i.test(e.typeCode) : e.typeId === 3);

/**
 * Reads everything for one snapshot (and lists each course's PDFs). Throws D2lReadError when D2L can't be read at all (signed out,
 * no API); a single route that fails (403, 404, 429 twice) is skipped and listed in `skipped`.
 */
export async function readD2l(get: D2lGet, opts: ReadD2lOptions = {}): Promise<D2lSnapshot> {
  const now = opts.now ?? new Date();
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const skipped: D2lSnapshot['skipped'] = [];

  // At most PARALLEL_REQUESTS course requests run at once; a finished one hands its slot straight on.
  let active = 0;
  const waiting: (() => void)[] = [];
  async function limited<T>(run: () => Promise<T>): Promise<T> {
    if (active < PARALLEL_REQUESTS) active++;
    else await new Promise<void>((resolve) => waiting.push(resolve));
    try {
      return await run();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else active--;
    }
  }

  /** One GET; on a 429 waits once as D2L asks (keeping its slot), then gives up on the route. */
  function call(path: string, route: string): Promise<D2lResponse> {
    return limited(async () => {
      let r = await get(path);
      if (r.status === 429) {
        const wait = Math.min(Math.max(r.retryAfter ?? 5, 1), MAX_WAIT_S);
        await sleep(wait * 1000);
        r = await get(path);
      }
      if (r.status < 200 || r.status >= 300) skipped.push({ route, status: r.status });
      return r;
    });
  }
  const ok = (r: D2lResponse) => r.status >= 200 && r.status < 300;

  // 1. API versions.
  let versions = await get('/d2l/api/versions/');
  if (versions.status === 429) {
    await sleep(Math.min(Math.max(versions.retryAfter ?? 5, 1), MAX_WAIT_S) * 1000);
    versions = await get('/d2l/api/versions/');
  }
  if (versions.status === 401 || versions.status === 403) throw new D2lReadError('signed-out', versions.status);
  // Busy or broken for now (or offline) is not "can't be read": only a D2L without the API is.
  if (versions.status === 0 || versions.status === 429 || versions.status >= 500) throw new D2lReadError('failed', versions.status);
  if (!ok(versions)) throw new D2lReadError('no-api', versions.status);
  const latest = (code: string) => {
    const p = listOf(versions.body).map(obj).find((v) => v?.ProductCode === code);
    return str(p?.LatestVersion);
  };
  const lp = latest('lp');
  const le = latest('le');
  if (!lp || !le) throw new D2lReadError('no-api', versions.status);

  // 2. My courses, paged by bookmark.
  async function enrollments(query: string): Promise<Enrolled[]> {
    const out: Enrolled[] = [];
    let bookmark: string | null = null;
    for (let page = 0; page < MAX_ENROLLMENT_PAGES; page++) {
      const sep: string = query ? '&' : '?';
      const path: string = `/d2l/api/lp/${lp}/enrollments/myenrollments/${query}${bookmark ? `${sep}bookmark=${encodeURIComponent(bookmark)}` : ''}`;
      const r = await get(path);
      if (r.status === 401 || r.status === 403) throw new D2lReadError('signed-out', r.status);
      if (!ok(r)) throw new D2lReadError('failed', r.status);
      for (const raw of listOf(r.body)) {
        const e = enrolled(raw);
        if (e) out.push(e);
      }
      const paging = obj(obj(r.body)?.PagingInfo);
      bookmark = paging?.HasMoreItems === true ? str(paging.Bookmark) : null;
      if (!bookmark) break;
    }
    return out;
  }
  let offerings = (await enrollments('?orgUnitTypeId=3')).filter(isCourseOffering);
  // Type 3 is usually "Course Offering", but not on every D2L: then read them all and pick by type name.
  if (offerings.length === 0) offerings = (await enrollments('')).filter(isCourseOffering);
  const courses = currentCourses(offerings, now, opts.maxCourses ?? 12);

  // 3. Per course: assignments, quizzes, calendar (and marks when asked).
  const items: Item[] = [];
  const grades: Grade[] = [];
  const files: PdfFile[] = [];
  const from = new Date(now.getTime() - CAL_BACK_DAYS * DAY).toISOString(); // D2L wants the milliseconds
  const to = new Date(now.getTime() + CAL_AHEAD_DAYS * DAY).toISOString();

  /** The linked grade item, kept only when marks are on (nothing else needs it). */
  const gradeItem = (id: unknown): Pick<Item, 'gradeObjectId'> => {
    const n = num(id);
    return opts.marks && n !== null && n > 0 ? { gradeObjectId: n } : {};
  };

  /** Quiz pages follow D2L's Next links, so they are read one after another. */
  async function readQuizzes(ou: number): Promise<Item[]> {
    const out: Item[] = [];
    let quizPath: string | null = `/d2l/api/le/${le}/${ou}/quizzes/`;
    for (let page = 0; quizPath && page < MAX_QUIZ_PAGES; page++) {
      const quizzes = await call(quizPath, `quizzes/${ou}`);
      if (!ok(quizzes)) break;
      for (const q of listOf(quizzes.body).map(obj)) {
        const id = num(q?.QuizId) ?? num(q?.Id);
        const title = str(q?.Name);
        if (!q || id === null || !title || q.IsActive === false) continue;
        out.push({ orgUnitId: ou, source: 'quiz', id: `quiz:${id}`, title: title.trim(), due: iso(q.DueDate) ?? iso(q.EndDate), ...gradeItem(q.GradeItemId) });
      }
      quizPath = nextPath(quizzes.body);
    }
    return out;
  }

  /** Marks with their weights (weights are asked for only once the marks could be read). */
  async function readGrades(ou: number): Promise<Grade[]> {
    const out: Grade[] = [];
    const values = await call(`/d2l/api/le/${le}/${ou}/grades/values/myGradeValues/`, `grades/${ou}`);
    if (!ok(values)) return out;
    const weights = new Map<number, number>();
    const objects = await call(`/d2l/api/le/${le}/${ou}/grades/`, `gradeItems/${ou}`);
    if (ok(objects)) {
      for (const g of listOf(objects.body).map(obj)) {
        const id = num(g?.Id);
        const w = num(g?.Weight);
        // Inside a category the weight is a share of that category, not of the course: not used.
        if (id !== null && w !== null && !num(g?.CategoryId)) weights.set(id, w);
      }
    }
    for (const v of listOf(values.body).map(obj)) {
      const id = Number(v?.GradeObjectIdentifier);
      const name = str(v?.GradeObjectName);
      const type = num(v?.GradeObjectType);
      if (!v || !Number.isFinite(id) || !name || (type !== null && GRADE_SKIP.has(type))) continue;
      const points = gradePoints(v);
      const rollup = type !== null && GRADE_ROLLUP.has(type);
      out.push({
        orgUnitId: ou,
        gradeObjectId: id,
        name: name.trim(),
        pointsNumerator: points.numerator,
        pointsDenominator: points.denominator,
        // A category isn't in the item list; what it counts for shows as its own weight.
        weight: weights.get(id) ?? (type === 9 ? num(v.WeightedDenominator) : null),
        ...(rollup ? { rollup: true } : {}),
      });
    }
    return out;
  }

  /** Assignments (with recent hand-ins), then quizzes, then calendar events that don't repeat them. */
  async function readDue(ou: number): Promise<Item[]> {
    const mine: Item[] = [];
    // These routes don't depend on each other, so they are asked together (the request limit holds).
    const [dropbox, quizItems, cal] = await Promise.all([
      call(`/d2l/api/le/${le}/${ou}/dropbox/folders/`, `dropbox/${ou}`),
      readQuizzes(ou),
      call(
        `/d2l/api/le/${le}/${ou}/calendar/events/myEvents/?startDateTime=${encodeURIComponent(from)}&endDateTime=${encodeURIComponent(to)}`,
        `calendar/${ou}`,
      ),
    ]);

    const handIns: { item: Item; folderId: number }[] = [];
    if (ok(dropbox)) {
      for (const f of listOf(dropbox.body).map(obj)) {
        const id = num(f?.Id);
        const title = str(f?.Name);
        if (!f || id === null || !title || f.IsHidden === true) continue;
        const item: Item = { orgUnitId: ou, source: 'dropbox', id: `dropbox:${id}`, title: title.trim(), due: iso(f.DueDate), ...gradeItem(f.GradeItemId) };
        mine.push(item);
        const online = ONLINE_SUBMISSION.has(num(f.SubmissionType) ?? 0);
        const t = item.due ? Date.parse(item.due) : NaN;
        if (online && t >= now.getTime() - HANDIN_BACK_DAYS * DAY && t <= now.getTime() + HANDIN_AHEAD_DAYS * DAY) handIns.push({ item, folderId: id });
      }
    }
    // Did the student hand these in? The soonest-due first, a few per course.
    handIns.sort((a, b) => (a.item.due ?? '').localeCompare(b.item.due ?? ''));
    const checks = Promise.all(
      handIns.slice(0, MAX_HANDIN_CHECKS).map(async ({ item, folderId }) => {
        const subs = await call(`/d2l/api/le/${le}/${ou}/dropbox/folders/${folderId}/submissions/mysubmissions/`, `submissions/${ou}`);
        if (ok(subs)) item.submittedAt = latestSubmission(subs.body);
      }),
    );

    mine.push(...quizItems);

    if (ok(cal)) {
      for (const e of listOf(cal.body).map(obj)) {
        const id = num(e?.CalendarEventId);
        const title = str(e?.Title);
        if (!e || id === null || !title) continue;
        // Events D2L made itself for an assignment or quiz repeat those items.
        const entity = str(obj(e.AssociatedEntity)?.AssociatedEntityType) ?? '';
        if (e.IsAssociatedWithEntity === true && /dropbox|quiz/i.test(entity)) continue;
        const due = iso(e.EndDateTime) ?? iso(e.StartDateTime);
        const key = sameTitleKey(title);
        const twin = mine.some(
          (m) => sameTitleKey(m.title) === key && (m.due === due || (!!m.due && !!due && Math.abs(Date.parse(m.due) - Date.parse(due)) <= 60_000)),
        );
        if (!twin) mine.push({ orgUnitId: ou, source: 'calendar', id: `calendar:${id}`, title: title.trim(), due });
      }
    }
    await checks;
    return mine;
  }

  async function readCourse(c: Course) {
    const ou = c.orgUnitId;
    const [mine, toc, myGrades] = await Promise.all([
      readDue(ou),
      call(`/d2l/api/le/${le}/${ou}/content/toc`, `content/${ou}`),
      opts.marks ? readGrades(ou) : Promise.resolve<Grade[]>([]),
    ]);
    if (ok(toc)) files.push(...pdfTopics(toc.body, ou));
    grades.push(...myGrades);
    const oldest = now.getTime() - OLD_ITEM_DAYS * DAY;
    items.push(...mine.filter((m) => !m.due || Date.parse(m.due) >= oldest));
  }

  // Every course at once: the request limit keeps D2L seeing only a few requests at a time, and a
  // slow course no longer holds up a whole batch of others.
  await Promise.all(courses.map(readCourse));

  // Same order every time, whatever order the requests finished in.
  const order = new Map(courses.map((c, i) => [c.orgUnitId, i]));
  const byDue = (a: Item, b: Item) => (a.due === b.due ? 0 : a.due === null ? 1 : b.due === null ? -1 : a.due < b.due ? -1 : 1); // undated last
  items.sort((a, b) => (order.get(a.orgUnitId) ?? 0) - (order.get(b.orgUnitId) ?? 0) || byDue(a, b) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  grades.sort((a, b) => (order.get(a.orgUnitId) ?? 0) - (order.get(b.orgUnitId) ?? 0) || a.gradeObjectId - b.gradeObjectId);
  files.sort((a, b) => (order.get(a.orgUnitId) ?? 0) - (order.get(b.orgUnitId) ?? 0));
  skipped.sort((a, b) => a.route.localeCompare(b.route));

  return {
    version: 1,
    host: opts.host ?? '',
    readAt: now.toISOString(),
    api: { lp, le },
    courses,
    items,
    ...(opts.marks ? { grades } : {}),
    files,
    skipped,
  };
}
