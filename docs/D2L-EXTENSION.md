# D2L live sync: Chrome extension now, official API later

Written Nov 28, 2026. Build plan for a new session. It is roadmap item 6 (see ROADMAP.md).

**Status (Nov 28):** Session 1 is built (`extension/`, `src/lib/d2l/`, "Read from D2L" in the D2L
screens and onboarding). It was written against Valence's documented shapes before the probe ran, and
handles missing routes, both list shapes and a non-standard course type. Run the probe anyway and fix any
field names it shows are different. Install steps: `extension/README.md`.

**Lessons (Nov 28, extension 0.2.0):** the read also lists each course's PDFs (`content/toc`, ActivityType 1,
`.pdf` URL), and `juggle:file` downloads one through the D2L tab (`content/topics/{id}/file`). Juggle reads
the text with pdf.js in the browser; `src/lib/lessons/estimate.ts` sets level, hours and study steps;
`/api/ai/lessons` names topics from a 2,500-character excerpt (signed in only). Lesson hours replace a
course's weekly coursework when larger (`weeklyStudyHours` in `src/logic/demand.ts`).

**How to use this file:** each session below has a prompt to paste after `/clear`. Do the sessions in
order. Work on main, run the tests and typecheck, then push.

## The story

Priya installs the Juggle extension once. Every time she opens D2L, it quietly reads her courses,
due dates and (if she turns it on) her marks. When she opens Juggle, a "Sync from D2L" button shows
what's new in the usual check table; she ticks what to keep and saves. No calendar-feed link to copy,
no typing marks in by hand.

Later, when UCalgary registers Juggle as an official app, the same data comes from Juggle's server
every night, without the extension. Only the part that *fetches* changes.

## Rules (same as everything else in Juggle)

- Read-only. The extension never writes to D2L (no POST/PUT/DELETE, so no XSRF token is needed).
- The student confirms everything before it's saved. Nothing changes silently.
- The D2L session (cookies, tokens) never leaves the browser. Only the data does, and only to Juggle.
- Marks are opt-in, off by default. UCalgary says unvetted tools shouldn't hold grades.
- Chrome and Edge only (Firefox can't let a web page message an extension).

## What the research found

| Fact | Source |
|---|---|
| D2L's REST API (Valence) lives under `https://{host}/d2l/api/`, split into `lp` (users, enrollments) and `le` (grades, dropbox, calendar, quizzes). Versions come from `GET /d2l/api/versions/`. | [Valence docs](https://docs.valence.desire2learn.com/http-routingtable.html), [node-valence-url](https://github.com/Brightspace/node-valence-url) |
| A request made from the signed-in D2L tab runs as the student and only sees what the student can see. | [Valence: getting started](https://docs.valence.desire2learn.com/basic/firstlist.html) |
| Content-script fetches run with the page's origin, so a same-origin call from the D2L tab carries the student's session. Fetching from the service worker instead is cross-site, and cookie behaviour there is unreliable. **So: fetch in the D2L tab.** | [Chrome: cross-origin requests](https://developer.chrome.com/docs/extensions/mv3/xhr), [Chromium: content-script fetches](https://chromium.org/Home/chromium-security/extension-content-script-fetches) |
| A web page can message an extension only if the extension lists the page in `externally_connectable.matches`. Not supported in Firefox. | [Chrome docs](https://developer.chrome.com/docs/extensions/reference/manifest/externally-connectable), [MDN](https://developer.mozilla.org/docs/Mozilla/Add-ons/WebExtensions/manifest.json/externally_connectable) |
| Official access = OAuth 2 app registered by a **D2L admin** in Manage Extensibility. Tokens are still limited to the student's own permissions. ID-key auth is legacy. | [Valence: managing extensibility](https://docs.valence.desire2learn.com/admin/manage.html), [Aktiv guide](https://help.aktiv.com/guides/lms/brightspace/brightspace-oauth-app.html), [legacy auth](https://docs.valence.desire2learn.com/basic/legacyauth.html) |
| D2L rate-limits by credits per minute and returns 429 when over. Keep calls few; back off on 429. | [D2L rate-limit FAQ](https://community.d2l.com/brightspace/kb/articles/1191-api-rate-logging-limiting-faq), [Valence: API calls](https://docs.valence.desire2learn.com/basic/apicall.html) |
| UCalgary: integrations are reviewed by IT, Legal and Supply Chain; unvetted tools shouldn't hold grades or student IDs. | [eLearn: other platforms](https://elearn.ucalgary.ca/third-party-platforms/), [eLearn: approved tech](https://elearn.ucalgary.ca/ucalgary-policies-and-institutionally-supported-approved-learning-technologies/) |
| Chrome Web Store: a privacy policy is required, data must be strictly needed for one stated purpose (enforced from Aug 1, 2026). For testing, load unpacked; no store needed. | [Limited Use](https://developer.chrome.com/docs/webstore/program-policies/limited-use/), [2026 updates](https://developer.chrome.com/blog/cws-policy-updates-2026) |
| Prior art doing the same thing: Spark for Brightspace, brightspace-deadlines (Carleton), ilearn-tools (BYU-I), brightspace-mcp-server. | [Spark](https://github.com/CamCatTay/spark-for-brightspace), [brightspace-deadlines](https://github.com/Siddigz/brightspace-deadlines), [ilearn-tools](https://github.com/byuitechops/ilearn-tools), [mcp-server](https://github.com/RohanMuppa/brightspace-mcp-server) |

### Routes we use (all GET, all as the student)

| What | Route | Notes |
|---|---|---|
| API versions | `/d2l/api/versions/` | Pick `LatestVersion` for `lp` and `le`. |
| My courses | `/d2l/api/lp/(v)/enrollments/myenrollments/?orgUnitTypeId=3` | Paged (`PagingInfo.Bookmark`, `HasMoreItems`). Type 3 is usually Course Offering; confirm with the probe. Keep `Access.IsActive` and current-term ones. |
| Assignments | `/d2l/api/le/(v)/(ou)/dropbox/folders/` | Has due dates even when the instructor hid them from the calendar. |
| Quizzes | `/d2l/api/le/(v)/(ou)/quizzes/` | Paged. May 403 for students; treat as optional. |
| Calendar | `/d2l/api/le/(v)/(ou)/calendar/events/myEvents/` (per course) | Exams and hand-made deadlines. Auto-created events duplicate dropbox/quiz items, so dedupe. Timestamps need milliseconds. |
| My marks | `/d2l/api/le/(v)/(ou)/grades/values/myGradeValues/` | Fields include `GradeObjectName`, `PointsNumerator`, `PointsDenominator`, `WeightedNumerator`, `WeightedDenominator`, `DisplayedGrade`. Ungraded = null. |
| Grade items (weights) | `/d2l/api/le/(v)/(ou)/grades/` | May 403 for students. If it works, `Weight` can fill missing weights. |

**Unknowns the probe settles:** UCalgary's host, API versions, which routes a student can reach
(200 vs 403), and the real field names. **Don't guess these; run the probe first.**

## Architecture

```
D2L tab (d2l.ucalgary.ca, signed in)
  └─ extension content script ── uses ──> src/lib/d2l/valence.ts  readD2l(get)  ← shared, pure
        │  get = same-origin fetch with the student's cookies
        ▼
  chrome.storage.local: latest D2lSnapshot (+ readAt)
        ▲
  extension service worker: onMessageExternal 'juggle:snapshot' → reply with the snapshot
        ▲
Juggle page (juggle-delta.vercel.app) ── chrome.runtime.sendMessage(EXT_ID, …)
  └─ src/components/imports/d2lSnapshot.ts  snapshot → D2lRow[] (existing check table) + grade rows
        └─ student confirms → mergeRows / grades → saved like any other import

Later (session 3): api/integrations/_routes/d2l-sync.ts calls the SAME readD2l(get)
  with get = fetch + OAuth bearer token, nightly. Extension becomes optional.
```

The swap point is the `get(path)` function passed to `readD2l`. That's what makes moving to the
official API cheap.

### The data contract (add to `src/types/index.ts`)

```ts
export interface D2lSnapshot {
  version: 1;
  host: string;                       // 'd2l.ucalgary.ca'
  readAt: ISODateTime;
  api: { lp: string; le: string };
  courses: { orgUnitId: number; code: string; name: string; start: ISODateTime | null; end: ISODateTime | null }[];
  items: {
    orgUnitId: number;
    source: 'dropbox' | 'quiz' | 'calendar';
    id: string;                       // `${source}:${d2lId}`; stable, used for dedupe and "already in your plan"
    title: string;
    due: ISODateTime | null;
  }[];
  /** Only when the student turned marks on. */
  grades?: {
    orgUnitId: number;
    gradeObjectId: number;
    name: string;
    pointsNumerator: number | null;
    pointsDenominator: number | null;
    weight: number | null;           // from grade items, when readable
  }[];
  /** Routes that failed (403/404/429), so the UI can say "quizzes couldn't be read". */
  skipped: { route: string; status: number }[];
}
```

## Files

```
extension/                       new, its own folder (not shipped by Vercel)
  manifest.json                  MV3; "key" pins the extension ID; host_permissions d2l.ucalgary.ca;
                                 permissions storage, scripting; externally_connectable juggle-delta.vercel.app + localhost:5199
  src/content.ts                 runs on D2L pages: throttle (once per 6 h unless asked), readD2l(sameOriginGet), save snapshot
  src/background.ts              onMessageExternal: 'juggle:hello' → {ok, version}; 'juggle:snapshot' → snapshot;
                                 'juggle:refresh' → open/focus a D2L tab and run content script now
  src/popup.html, popup.ts       "Last read 2 h ago · 5 courses, 23 due dates" · Read now · Marks on/off · Open Juggle
  vite.config.ts                 builds content/background/popup into extension/dist
  README.md                      load-unpacked steps for testers
  __tests__/                     background message handling with a fake chrome
src/lib/d2l/valence.ts           readD2l(get, opts): versions → courses → per-course routes → D2lSnapshot. Pure. Paging,
                                 dedupe, 429 back-off, ms timestamps, `skipped` list. No chrome, no fetch.
src/lib/d2l/__tests__/valence.test.ts   fixtures from the probe (shapes only, made-up values)
src/lib/d2l/extension.ts         page side: isExtensionThere(), getSnapshot(), askRefresh(); typed `chrome.runtime` guard;
                                 EXT_ID constant; times out after 1.5 s
src/components/imports/d2lSnapshot.ts   snapshot → D2lRow[] via existing course matching (d2lCourses.ts) and findExisting;
                                 grades → rows matched to deliverables by normTitle; scorePct = num/den × 100
src/components/imports/D2lSource.tsx    new source kind 'extension' first when the extension is there
src/components/imports/D2lGrades.tsx    check table for marks (course, item, D2L mark → Juggle item, include)
```

Also: add `extension` to `tsconfig.app.json` `include`, `extension/**/__tests__/**/*.test.ts` to
`vitest.config.ts`, a `build:extension` script to `package.json`, and `extension/dist` to `.gitignore`.

## Session 0: the probe (owner, 5 minutes, before any code)

Sign into D2L in Chrome, open any course page, press F12 → Console. Chrome may ask you to type
`allow pasting` first. Paste this and press Enter. It prints **only field names, types and counts,
no names, marks or dates**, and copies the result to your clipboard:

```js
(async () => {
  const get = async (p) => { try { const r = await fetch(p, { credentials: 'include', headers: { Accept: 'application/json' } }); return { status: r.status, body: r.ok ? await r.json() : null }; } catch (e) { return { status: 'error', body: null }; } };
  const shape = (v, d = 0) => Array.isArray(v) ? { list: v.length, of: v.length ? shape(v[0], d + 1) : null }
    : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, d > 4 ? typeof x : shape(x, d + 1)]))
    : v === null ? 'null' : typeof v;
  const versions = await get('/d2l/api/versions/');
  const ver = (c) => versions.body?.find((p) => p.ProductCode === c)?.LatestVersion;
  const lp = ver('lp'), le = ver('le');
  const enr = await get(`/d2l/api/lp/${lp}/enrollments/myenrollments/?orgUnitTypeId=3`);
  const items = enr.body?.Items ?? [];
  const out = { host: location.host, versionsStatus: versions.status, lp, le,
    enrollments: { status: enr.status, count: items.length, active: items.filter((i) => i.Access?.IsActive).length, shape: shape(enr.body) } };
  const ou = (items.find((i) => i.Access?.IsActive) ?? items[0])?.OrgUnit?.Id;
  if (ou) for (const [k, p] of Object.entries({
    dropbox: `/d2l/api/le/${le}/${ou}/dropbox/folders/`,
    quizzes: `/d2l/api/le/${le}/${ou}/quizzes/`,
    calendar: `/d2l/api/le/${le}/${ou}/calendar/events/myEvents/`,
    myGrades: `/d2l/api/le/${le}/${ou}/grades/values/myGradeValues/`,
    gradeItems: `/d2l/api/le/${le}/${ou}/grades/`,
  })) { const r = await get(p); out[k] = { status: r.status, shape: shape(r.body) }; }
  const text = JSON.stringify(out, null, 1); console.log(text); copy(text); console.log('Copied. Paste it to Claude.');
})();
```

Save the output as `extension/probe.json` (or paste it into session 1). It holds no personal data,
but glance at it before sharing.

## Session 1: extension + due dates into Juggle (1 session)

**Paste after /clear:**
> Read docs/D2L-EXTENSION.md and build Session 1. The probe output is in extension/probe.json
> (or: [paste]). Work on main, run the tests and typecheck, then push.

**Build**
1. `src/lib/d2l/valence.ts`: `readD2l(get, { marks, now })` per the contract. Use the probe for real
   field names and which routes return 200. Paging loop on `Bookmark`/`HasMoreItems`. Dedupe calendar
   events that duplicate a dropbox/quiz item (same course, same title after `normTitle`, due within
   a minute). Skip a route on 403/404 and list it in `skipped`. On 429 wait `X-Rate-Limit-Reset`
   seconds once, then skip. Never more than ~6 calls per course.
2. `extension/`: manifest, content script (fetch in the D2L tab, same origin), background, popup,
   Vite build. Generate a `key` so the ID stays fixed; put the ID in `src/lib/d2l/extension.ts`.
3. Juggle side: `extension.ts` (detect, get snapshot, ask refresh), `d2lSnapshot.ts` (snapshot →
   `D2lRow[]` reusing `d2lCourses.ts` matching and `findExisting`), and an "extension" source in
   `D2lSource.tsx` shown first when the extension answers. States: not installed (link to install
   steps, keep feed/file options), installed but never read ("Open D2L once"), read (show "Read
   2 h ago", Read now, rows in the existing check table). Unmatched D2L courses go in the existing
   "didn't match a course" list.
4. Same source in onboarding (`D2lSetup.tsx`) so new students can set up the term from it.

**Tests**
- `valence.test.ts`: paging, dedupe, 403 skip, 429 back-off, ms timestamps, marks off → no grade calls.
- `d2lSnapshot.test.ts`: course matching, "already in your plan" unticked, TBA (null due).
- A D2lImport test with a mocked `extension.ts`: each of the three states.
- Extension background test with a fake `chrome` (unknown sender ignored, unknown message ignored).

**Owner check:** `npm run build:extension`, then chrome://extensions → Developer mode → Load unpacked
→ `extension/dist`. Open D2L, then Juggle → Add to your plan → D2L → Sync from D2L.

## Session 2: marks, auto-sync, privacy (1 session)

**Paste after /clear:**
> Read docs/D2L-EXTENSION.md and build Session 2. Work on main, run the tests and typecheck, then push.

**Build**
1. Marks opt-in: popup toggle (default off) and the same choice in Juggle's D2L screen. Explain in
   one line: "Marks stay in your browser until you save them in Juggle."
2. `D2lGrades.tsx`: check table matching each D2L grade item to a Juggle deliverable by `normTitle`
   (dropdown to fix), mark as %, include tick. Saving writes `GradeEntry`s; if a deliverable has no
   weight and D2L gives one, offer it. Then Grades and "What do I need on the final?" update.
3. "New from D2L" on Home: when the snapshot has items or marks not in the plan, one quiet
   FollowUp-style row ("3 new due dates from D2L · Review"), never auto-saved.
4. Privacy page and Settings: what the extension reads, that the session never leaves the browser,
   how to remove it. Add `extension/PRIVACY.md` for the store listing later.
5. Copy check: no "sync" jargon on screen; say "Read from D2L".

**Tests:** grade matching and % maths (null, zero denominator, bonus over 100), Home row shows only
for new items, privacy copy present.

## Session 3: official API (later, needs UCalgary)

Not code-first. Owner steps, with lead time:
1. Email UCalgary eLearn / IT: ask to register Juggle as an OAuth 2.0 app in Brightspace Manage
   Extensibility for a pilot, read-only, student's own data. Scopes to ask for (confirm names in the
   [scopes table](https://docs.valence.desire2learn.com/http-scopestable.html)): enrollments (own),
   calendar `calendar:my_events:read`, dropbox folders (read), quizzes (read), own grades (read).
   Expect IT + Legal + Supply Chain review.
2. With a client ID/secret: `api/integrations/_routes/d2l-oauth.ts` (connect + callback, tokens
   stored server-side only, like the Google tokens) and `d2l-sync.ts` calling the same `readD2l`
   with a bearer-token `get`. Nightly job diffs and puts new items in the inbox (roadmap 2b/2d).
   Remember the 12-function Hobby limit: add routes inside `router.ts`, not new functions.
3. Extension stays as a fallback for schools that haven't approved Juggle.

## Gotchas to remember

- Fetch from the D2L tab, not the service worker (cookies are unreliable cross-site).
- The calendar misses due dates instructors hid; dropbox is the main source, the calendar is extra.
- Calendar timestamps need milliseconds; responses are paged objects, not plain lists.
- Students may get 403 on quizzes or grade items. That's normal; list it in `skipped`, don't fail.
- `orgUnitTypeId=3` is usually "Course Offering" but check the probe.
- Unpacked extension IDs change with the folder unless the manifest has a `key`.
- `chrome.runtime` only exists on the Juggle page when an extension lists Juggle; guard for it.
- Never send cookies or the XSRF token to Juggle's server or logs.
- Chrome Web Store needs a privacy policy and a one-time developer fee; not needed for testers.
